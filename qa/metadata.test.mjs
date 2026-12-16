import test from "node:test";
import assert from "node:assert/strict";
import { Metadata } from "../metadata.mjs";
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
function fixture() {
  const db = new Map();
  db.put = db.set;
  const calls = [];
  const fetch = async (url, init) => {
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
