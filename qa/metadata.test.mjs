import test from "node:test";
import assert from "node:assert/strict";
import { Metadata, checkPoster } from "../metadata.mjs";
import { confidence, match, daily, provider } from "../providers.mjs";
import { reconcile } from "../inventory.mjs";
const base = {
  id: "ab1234567890",
  title: "O Filme",
  year: "2020",
  genres: [],
  minutes: 95,
  poster: null,
  overview: "Sinopse em processamento.",
};
const rows = [{ movie: base, file: "private_file_56789", revision: "1" }];
const movie = {
  id: 55,
  title: "O Filme",
  release_date: "2020-01-01",
  runtime: 95,
  poster_path: "/movie1.jpg",
  backdrop_path: "/movie2.jpg",
  overview: "História",
  genres: [{ name: "Ação" }],
  credits: { crew: [{ job: "Director", name: "D" }], cast: [{ name: "A" }] },
  release_dates: {
    results: [{ iso_3166_1: "BR", release_dates: [{ certification: "12" }] }],
  },
  images: { posters: [{ file_path: "/poster2.jpg" }] },
  videos: {
    results: ["US", "PT", "BR", "BR"].map((country, i) => ({
      iso_639_1: i ? "pt" : "en",
      iso_3166_1: country,
      site: "YouTube",
      type: "Trailer",
      key: "1234567890" + i,
      official: true,
      name: i === 3 ? "Dublado" : "Trailer",
    })),
  },
};
const env = { TMDB_TOKEN: "fake" };
function jpeg() {
  return new Response(
    new Uint8Array([255, 216, 255, 224, 0, 16, 74, 70, 73, 70, 0, 1]),
    { headers: { "content-type": "image/jpeg" } },
  );
}
function fixture() {
  const db = new Map();
  db.put = db.set;
  const calls = [];
  const fetch = async (url, init) => {
    if (url.host === "www.youtube.com") {
      assert.equal(init.headers, undefined);
      assert.equal(init.redirect, "manual");
      return Response.json({ title: "Trailer" });
    }
    if (url.host === "image.tmdb.org") {
      assert.equal(init.headers, undefined);
      assert.equal(init.redirect, "manual");
      return jpeg();
    }
    assert.equal(url.host, "api.themoviedb.org");
    assert.equal(init.redirect, "manual");
    assert.equal(init.headers.Authorization, "Bearer fake");
    assert.ok(!String(url).includes("private_file"));
    calls.push(url);
    return Response.json(
      url.pathname.endsWith("/55") ? movie : { results: [movie] },
    );
  };
  return { db, calls, fetch, meta: new Metadata(db, env, fetch) };
}
test("Drive até ficha, sem bloquear filme novo e sem revelar dados da pasta", async () => {
  const { meta, db, calls, fetch } = fixture();
  const state = await reconcile([
    {
      id: rows[0].file,
      name: "O.Filme.2020.1080p.BluRay.DUAL.mp4",
      size: "999999999",
      videoMediaMetadata: { durationMillis: 5700000 },
    },
  ]);
  assert.deepEqual(meta.list(state.rows)[0].genres, []);
  await meta.process(state.rows);
  const [m] = meta.list(state.rows);
  assert.equal(m.overview, "História");
  assert.equal(m.extra.director, "D");
  assert.equal(m.extra.certificate, "12");
  assert.ok(m.extra.trailer.endsWith("3"));
  assert.ok(!JSON.stringify(m).includes("private_file"));
  const again = new Metadata(db, env, fetch);
  await again.process(state.rows);
  assert.deepEqual(again.list(state.rows), [m]);
  assert.equal(calls.length, 2);
});
test("Remakes, duração incompatível e falta de evidência não são aprovados", () => {
  assert.equal(
    match({ ...base, year: "" }, [base, { ...base, year: "1999" }]),
    null,
  );
  assert.equal(confidence(base, { ...base, minutes: 120 }), 0);
  assert.equal(confidence({ ...base, year: "", minutes: null }, base), 80);
  assert.equal(confidence({ ...base, year: "" }, base), 95);
});
test("Orçamento persistente e suspensão por 429", async () => {
  const { db, meta, calls } = fixture();
  db.put("daily", { ...meta.api.budget(), count: daily });
  await meta.process(rows);
  assert.equal(calls.length, 0);
  db.put("daily", { ...meta.api.budget(), count: 0 });
  const p = provider(db, env, async () => new Response("", { status: 429 }));
  await assert.rejects(p.search("Ação"));
  await assert.rejects(meta.api.search("Ação"), /limit/);
  assert.equal(calls.length, 0);
});
test("Administração valida prévia, bloqueia e mantém seleção após reinício", async () => {
  const { db, meta, fetch, calls } = fixture();
  const admin = (mode, data = {}) =>
    meta.admin(rows, { id: base.id, mode, ...data });
  assert.ok((await admin("save", { replace: true })).error);
  assert.ok((await admin("save", { link: "javascript:x", title: "A" })).error);
  const { options } = await admin("preview", { choice: "55" });
  const chosen = options.posters[1];
  const { films } = await admin("save", {
    replace: true,
    choice: "55",
    poster: chosen,
    title: "Revisto",
    backdrop: "https://example.org/a",
  });
  assert.equal(films[0].poster, chosen);
  assert.match(films[0].backdrop, /image.tmdb.org/);
  assert.ok((await admin("retry")).error);
  const later = new Metadata(db, env, fetch);
  await later.process(rows);
  assert.equal(later.list(rows)[0].title, "Revisto");
  assert.equal(calls.length, 1);
});
test("Queda da fonte, ficha revisada e reentrada após restauração", async () => {
  const { meta, db } = fixture();
  const offline = new Metadata(db, env, async () => {
    throw Error();
  });
  await offline.process(rows);
  assert.equal(offline.list(rows)[0].title, base.title);
  assert.ok(offline.report(rows).pending.length);
  await meta.process(rows, true);
  assert.equal(meta.list([]).length, 0);
  assert.equal(meta.list(rows)[0].overview, "História");
  const dory = { ...base, id: "92a053b1dd93", minutes: 97 };
  assert.equal(
    meta.list([{ movie: dory }])[0].poster,
    "/art/capas/92a053b1dd93.jpg",
  );
});
test("Sem chave, usa Cinemeta sem credencial", async () => {
  const { db } = fixture();
  const p = provider(db, {}, async (url, opts) => {
    assert.equal(url.host, "v3-cinemeta.strem.io");
    assert.deepEqual(opts.headers, {});
    return Response.json({
      metas: [
        {
          type: "movie",
          id: "tt1234567",
          name: "O Filme",
          releaseInfo: "2020",
        },
      ],
    });
  });
  assert.equal((await p.search("O Filme"))[0].id, "tt1234567");
});

test("Não envia token a redirecionamentos da fonte", async () => {
  const { db } = fixture();
  let calls = 0;
  const p = provider(db, env, async (url, init) => {
    calls++;
    assert.equal(init.redirect, "manual");
    return Response.redirect("https://example.org/");
  });
  await assert.rejects(p.search("Filme"), /provider/);
  assert.equal(calls, 1);
});

test("Lacunas opcionais não geram pendência nem busca semanal", async () => {
  const { meta, db, calls, fetch } = fixture();
  assert.match(meta.report(rows).pending[0].reason, /capa.*sinopse.*gêneros/);
  await meta.process(rows);
  const entry = db.get("meta:" + base.id);
  delete entry.fields.extra.certificate;
  entry.next = 1;
  const again = new Metadata(db, env, fetch);
  assert.deepEqual(again.report(rows).pending, []);
  await again.process(rows);
  assert.equal(calls.length, 2);
});
test("Remake no mesmo ID usa a duração do Drive e descarta os créditos antigos", async () => {
  const { meta } = fixture();
  const id = "860dd8e1ff6c";
  const file = {
    id: "drivefile_12345678",
    size: 9000000,
    name: "Lilo & Stitch 2025.mp4",
    videoMediaMetadata: { durationMillis: 108 * 60000 },
  };
  const { fingerprint } = await import("../inventory.mjs");
  const state = await reconcile([file], {
    identities: { [await fingerprint(file.id)]: id },
  });
  meta.put(id, {
    fields: { year: "2002", minutes: 85, extra: { director: "Antigo" } },
  });
  const [m] = meta.list(state.rows);
  assert.equal(m.year, "2025");
  assert.equal(m.minutes, 108);
  assert.equal(m.extra.director, undefined);
  assert.equal(m.extra.source, undefined);
  assert.match(meta.report(state.rows).pending[0].reason, /Conferir versão/);
});
test("Sem tradução, mantém sinopse pendente e indica idioma do trailer", async () => {
  const { db } = fixture();
  const item = {
    ...movie,
    overview: "",
    translations: {
      translations: [{ iso_639_1: "en", data: { overview: "English" } }],
    },
    videos: { results: [movie.videos.results[0]] },
  };
  const meta = new Metadata(db, env, async (u) =>
    u.host === "www.youtube.com"
      ? Response.json({ title: "Trailer" })
      : Response.json(u.pathname.endsWith("/55") ? item : { results: [movie] }),
  );
  await meta.process(rows);
  const [m] = meta.list(rows);
  assert.equal(m.overview, "Sinopse em processamento.");
  assert.equal(m.extra.trailerLanguage, "en");
  assert.match(meta.report(rows).pending[0].reason, /Sem sinopse em português/);
});
test("Prévia preserva as duas artes atuais sem seleção explícita", async () => {
  const { meta } = fixture();
  const film = { ...base, poster: "/p.jpg", backdrop: "/b.jpg" };
  const send = (d) =>
    meta.admin([{ movie: film }], { id: film.id, choice: "55", ...d });
  await send({ mode: "preview" });
  const {
    films: [saved],
  } = await send({
    mode: "save",
    replace: true,
    title: film.title,
    poster: "",
    backdrop: "",
  });
  assert.equal(saved.poster, film.poster);
  assert.equal(saved.backdrop, film.backdrop);
});
test("Links curtos, móveis e com tempo viram URLs canônicas, domínios falsos são recusados", async () => {
  const { meta } = fixture();
  const send = (link) =>
    meta.admin(rows, { mode: "save", id: base.id, title: base.title, link });
  for (const host of ["youtu.be.evil.com", "youtube.com@evil.org", "evil.com"])
    assert.ok((await send("https://" + host + "/watch?v=abcdefghijk")).error);
  for (const url of [
    "youtu.be/abcdefghijk?t=32",
    "m.youtube.com/watch?v=abcdefghijk",
    "www.youtube.com/watch?v=abcdefghijk&t=20",
  ]) {
    const r = await send("https://" + url);
    assert.equal(
      r.films[0].extra.trailer,
      "https://www.youtube.com/watch?v=abcdefghijk",
    );
    await meta.admin(rows, { mode: "unlock", id: base.id });
  }
});

test("Ano de estreia local e primeiro filme numerado exigem duração e identidade únicas", async () => {
  for (const [title, year, runtime, accepted] of [
    ["O Filme", "2021", 95, true],
    ["O Filme 1", "2020", 95, true],
    ["O Filme 2", "2020", 95, false],
    ["O Filme", "2021", null, false],
    ["O Filme", "2021", 106, false],
    ["O Filme", "2022", 95, false],
  ]) {
    const { meta, db, fetch } = fixture();
    const input = [
      { ...rows[0], movie: { ...base, title, year, minutes: runtime } },
    ];
    await meta.process(input);
    const loaded = new Metadata(db, env, fetch);
    const [m] = loaded.list(input);
    assert.equal(!!m.poster, accepted, title + " " + year + " " + runtime);
    if (accepted) {
      assert.equal(m.year, "2020");
      assert.equal(m.title, "O Filme");
      assert.deepEqual(loaded.report(input).pending, []);
      const changed = loaded.list([
        {
          ...input[0],
          revision: "2",
          movie: { ...input[0].movie, year: "2025" },
        },
      ]);
      assert.equal(changed[0].poster, null);
    }
  }
});
test("Não troca o ano quando há homônimos e repete uma falha antiga sem esperar sete dias", async () => {
  const { meta, db } = fixture();
  const input = [{ ...rows[0], movie: { ...base, year: "2021" } }];
  meta.api.search = async () => [
    { title: "O Filme", year: "2020", id: "55" },
    { title: "O Filme", year: "2019", id: "99" },
  ];
  await meta.process(input);
  const miss = meta.get(base.id);
  assert.equal(miss.issue, "Confirmar título e ano");
  assert.ok(miss.next <= Date.now() + 900000);
  db.set("meta:" + base.id, {
    ...miss,
    matchVersion: undefined,
    next: Date.now() + 604800000,
  });
  const again = new Metadata(db, env, fixture().fetch);
  await again.process(input);
  assert.ok(again.list(input)[0].poster);
});
test("Sincronização devolve as capas prontas e agenda o restante de um envio grande", async () => {
  const { Directory } = await import("../reader.mjs");
  const { meta, db } = fixture();
  const batch = Array.from({ length: 8 }, (_, i) => ({
    ...rows[0],
    movie: {
      ...base,
      id: String(i).padStart(12, "0"),
      poster: i === 0 ? "/capa.jpg" : null,
    },
  }));
  let alarm, job;
  const dir = new Directory(
    {
      kv: db,
      transactionSync: (f) => f(),
      getAlarm: async () => null,
      setAlarm: async (t) => {
        alarm = t;
      },
    },
    env,
    async () => ({ checked: Date.now(), rows: batch, changes: [] }),
  );
  dir.meta = meta;
  const result = await (
    await dir.respond("sync", null, (p) => {
      job = p;
    })
  ).json();
  await job;
  assert.equal(result.films.filter((m) => m.poster).length, 7);
  assert.equal(meta.get(batch[0].movie.id).fields, undefined);
  assert.ok(alarm <= Date.now() + 30000);
  await meta.process(batch, false, true);
  assert.deepEqual(meta.report(batch).pending, []);
});
test("Duração provisória volta à referência sem manter pendência de versão", async () => {
  const file = {
    id: "video_demo_12345",
    name: "O Filme (2020).mp4",
    size: 123,
  };
  const scan = (minutes, prev) =>
    reconcile(
      [{ ...file, videoMediaMetadata: { durationMillis: minutes * 60000 } }],
      prev,
    );
  const first = await scan(95);
  const longer = await scan(115, first);
  assert.equal(longer.rows[0].movie.reviewCut, true);
  const repeat = await scan(115, longer);
  assert.equal(repeat.rows[0].movie.reviewCut, true);
  const original = await scan(95, repeat);
  assert.ok(!original.rows[0].movie.reviewCut);
});

test("confirmar a ficha preserva a duração do arquivo quando disponível", () => {
  const { meta } = fixture();
  meta.put(base.id, {
    manual: true,
    locked: true,
    fields: { minutes: 120, title: "Título confirmado" },
  });
  const [film] = meta.list(rows);
  assert.equal(film.title, "Título confirmado");
  assert.equal(film.minutes, 95);
  const unknown = [{ ...rows[0], movie: { ...base, minutes: null } }];
  assert.equal(meta.list(unknown)[0].minutes, 120);
});

test("Importação tenta outra arte da mesma ficha e rejeita HTML, URLs externas e redirecionamentos", async () => {
  const { meta } = fixture();
  const seen = [];
  meta.request = async (url) => {
    if (url.host === "www.youtube.com")
      return Response.json({ title: "Trailer" });
    seen.push(url.pathname);
    return seen.length === 1
      ? new Response("<html>erro</html>", {
          headers: { "content-type": "image/jpeg" },
        })
      : jpeg();
  };
  await meta.process(rows, false, true);
  assert.equal(
    meta.list(rows)[0].poster,
    "https://image.tmdb.org/t/p/w500/poster2.jpg",
  );
  assert.equal(seen.length, 2);
  assert.equal(
    await checkPoster("https://example.org/a.jpg", meta.request),
    false,
  );
  assert.equal(seen.length, 2);
  assert.equal(
    await checkPoster(meta.list(rows)[0].poster, async () =>
      Response.redirect("https://example.org"),
    ),
    false,
  );
});
test("Sem arte válida, ficha segue pendente para nova consulta", async () => {
  const { meta } = fixture();
  meta.request = async () => new Response("", { status: 404 });
  await meta.process(rows, false, true);
  assert.ok(!meta.list(rows)[0].poster);
  assert.match(meta.report(rows).pending[0].reason, /capa/);
});
test("Ficha conferida distingue as duas partes e respeita bloqueio, ano e duração", () => {
  const { meta } = fixture();
  const film = {
    ...base,
    id: "44b9a47d4e4e",
    title: "Harry Potter e as Reliquias da Morte Parte 1",
    minutes: null,
    year: "",
  };
  const card = (change = {}) =>
    meta.list([{ movie: { ...film, ...change } }])[0];
  assert.equal(card().year, "2010");
  assert.match(card().poster, /tt0926084/);
  assert.ok(!card({ title: film.title.replace("1", "2") }).poster);
  assert.ok(!card({ year: "2011" }).poster);
  assert.ok(!card({ minutes: 50 }).poster);
  meta.put(film.id, { locked: true });
  assert.ok(!card().poster);
});

test("Filme sem ano ou duração exige concordância das duas buscas e dos detalhes", async () => {
  const title = "O Mistério da Casa Azul";
  const input = [
    { ...rows[0], movie: { ...base, title, year: "", minutes: null } },
  ];
  for (const secondId of ["55", "56"]) {
    const { meta } = fixture();
    const hit = {
      title,
      originalTitle: "The Mystery of the Blue House",
      year: "2020",
      id: "55",
    };
    meta.api.search = async (q) => [
      { ...hit, id: q === title ? "55" : secondId },
    ];
    meta.api.details = async () => ({
      movie: {
        ...hit,
        minutes: 93,
        poster: "https://image.tmdb.org/t/p/w500/movie1.jpg",
      },
      posters: ["https://image.tmdb.org/t/p/w500/movie1.jpg"],
    });
    await meta.process(input, false, true);
    assert.equal(!!meta.list(input)[0].poster, secondId === "55");
  }
});

test("Edição HEVC de Ratatouille entra na fila sem alterar uma substituição", async () => {
  const { fingerprint } = await import("../inventory.mjs");
  const file = {
    name: "Ratatouille.2007.mkv",
    id: "testfile123456",
    size: 4270499186,
    videoMediaMetadata: { height: 1606, width: 3840 },
  };
  const state = {
    identities: { [await fingerprint(file.id)]: "b77947d9679a" },
  };
  const first = await reconcile([file], state);
  assert.equal(first.rows[0].movie.avi, true);
  assert.equal(first.rows[0].format, "video/x-matroska");
  assert.ok(
    !(await reconcile([{ ...file, size: 120 }], first)).rows[0].movie.avi,
  );
});

test("Trailer dublado indisponível usa próxima opção e não substitui seleção manual", async () => {
  const { meta, fetch } = fixture();
  meta.request = async (url, init) =>
    url.host === "www.youtube.com" && url.searchParams.get("url").endsWith("3")
      ? new Response(null, { status: 404 })
      : fetch(url, init);
  await meta.process(rows, false, true);
  assert.ok(meta.list(rows)[0].extra.trailer.endsWith("2"));
  const rat = {
    ...base,
    id: "b77947d9679a",
    year: "2007",
    title: "Ratatouille",
  };
  const film = () => meta.list([{ movie: rat }])[0];
  assert.equal(
    film().extra.trailer,
    "https://www.youtube.com/watch?v=FRYs81phWZo",
  );
  meta.put(rat.id, {
    locked: true,
    manual: true,
    fields: {
      extra: { trailer: "https://www.youtube.com/watch?v=12345678901" },
    },
  });
  assert.ok(film().extra.trailer.endsWith("01"));
});

test("Clipe editorial só completa ficha protegida se a identidade coincide, sem gravar", () => {
  const { meta } = fixture();
  const film = { ...base, title: "Aladdin", year: "1992", id: "9cb299d542d8" };
  const read = () => meta.list([{ movie: film }])[0].extra.trailer;
  meta.put(film.id, {
    manual: true,
    locked: true,
    fields: { extra: { tmdb: "812" } },
  });
  assert.ok(read().endsWith("UMg9ppTeijo"));
  assert.equal(meta.get(film.id).fields.extra.trailer, undefined);
  meta.put(film.id, {
    manual: true,
    locked: true,
    fields: { extra: { tmdb: "999" } },
  });
  assert.equal(read(), undefined);
});

test("Resoluções limitadas à altura decodificada e 4K disponível em UHD", async () => {
  const { displayLevels } = await import("../src/settings.js");
  assert.deepEqual(
    displayLevels(2160),
    [0, 2160, 1440, 1080, 720, 480, 360, 240, 160],
  );
  assert.deepEqual(displayLevels(804), [0, 720, 480, 360, 240, 160]);
  assert.deepEqual(displayLevels(144), [0]);
});
test("Conversão ignora capa anexada e distingue H.264, VP9 e HEVC", async () => {
  const { needsConversion } = await import("../avi.mjs");
  const inspect = (codec_name, pix_fmt = "yuv420p") =>
    needsConversion({
      streams: [
        { codec_type: "video", disposition: { attached_pic: 1 } },
        { codec_type: "video", width: 3840, height: 2160, codec_name, pix_fmt },
      ],
    });
  assert.equal(inspect("vp9"), false);
  assert.equal(inspect("h264"), false);
  assert.equal(inspect("hevc"), true);
  assert.equal(inspect("h264", "yuv420p10le"), true);
  assert.throws(() => needsConversion({ streams: [] }));
});
test("Verificação vale apenas para a revisão atual e respeita a cópia preparada", async () => {
  const { Directory } = await import("../reader.mjs");
  const { db } = fixture();
  const d = new Directory({ kv: db }, env);
  const row = { ...rows[0], movie: { ...base, addedAt: 123 } };
  d.current = { rows: [row] };
  assert.equal(d.playback(row).movie.probeVideo, true);
  const classify = async (addedAt, convert) =>
    (
      await (
        await d.respond("classify", { id: base.id, addedAt, convert })
      ).json()
    ).ok;
  assert.equal(await classify(120, true), false);
  assert.equal(await classify(123, "yes"), false);
  assert.equal(await classify(123, false), true);
  assert.equal(d.playback(row), row);
  assert.equal(await classify(123, true), true);
  assert.equal(d.playback(row).movie.avi, true);
  assert.equal(d.playback({ ...row, revision: "2" }).movie.probeVideo, true);
  assert.ok(!d.playback({ ...row, compat: "mp4" }).movie.avi);
});
test("Som confirmado somente para a mídia e a faixa verificadas", async () => {
  const { Directory } = await import("../reader.mjs");
  const { db } = fixture(),
    d = new Directory({ kv: db }, env);
  const row = { ...rows[0], movie: { ...base, addedAt: 123 } };
  d.current = { rows: [row] };
  const save = async (sound, addedAt = 123, asset = "direct") =>
    (
      await (
        await d.respond("sound", { id: base.id, sound, addedAt, asset })
      ).json()
    ).ok;
  assert.equal(d.audioStatus(row).movie.probeAudio, true);
  assert.equal(await save("pt", 120), false);
  assert.equal(await save("pt", 123, "sidecar"), false);
  assert.equal(await save("invalid"), false);
  for (const outcome of ["missing", "review", "silent", "pt"]) {
    assert.equal(await save(outcome), true);
    assert.equal(d.audioStatus(row).movie.audioCheck, outcome);
  }
  for (const change of [
    { revision: "new" },
    { audio: "other" },
    { compat: "new" },
  ])
    assert.equal(d.audioStatus({ ...row, ...change }).movie.probeAudio, true);
});
