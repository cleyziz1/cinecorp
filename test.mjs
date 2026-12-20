import { nativePortuguese, portugueseTrack } from "./src/audioChoice.js";
test("Prefere português brasileiro e exclui comentários", () => {
  const tracks = [
    { language: "eng", main: true },
    { language: "por", label: "Comentários do diretor" },
    { language: "pt-PT", main: true },
    { language: "pt_BR" },
    { language: "pob", description: true },
  ];
  assert.equal(portugueseTrack(tracks), tracks[3]);
  assert.equal(portugueseTrack(tracks.slice(0, 2)), undefined);
});
test("Aceita abreviações e rótulos de dublagem em arquivos sem idioma", () => {
  for (const t of [
    { language: "pt" },
    { language: "por" },
    { language: "pob" },
    { label: "Português (Brasil)" },
    { label: "Portuguese" },
    { label: "PT-BR 5.1" },
    { label: "Dublado" },
  ])
    assert.equal(portugueseTrack([t]), t);
  assert.equal(
    portugueseTrack([{ language: "eng" }, { label: "original" }]),
    undefined,
  );
});
test("Seleciona a faixa nativa quando disponível e preserva o áudio sem correspondência", () => {
  const a = { language: "eng", enabled: true },
    b = { language: "por", enabled: false };
  assert.equal(nativePortuguese({ audioTracks: [a] }), false);
  assert.equal(a.enabled, true);
  assert.equal(nativePortuguese({ audioTracks: [a, b] }), true);
  assert.equal(a.enabled, false);
  assert.equal(b.enabled, true);
  assert.equal(nativePortuguese({}), false);
});
import { reconcile } from "./inventory.mjs";
import { children, Directory, stream } from "./reader.mjs";
const mediaItem = (id, name, height = 720) => ({
  id,
  name,
  videoMediaMetadata: { height },
  size: "80000",
});
test("Drive escolhe a resolução medida e mantém o ID e a ficha de Gigantes", async () => {
  const low = mediaItem("aaaabbbbcccc", "Gigantes de Aço (2011) 2160p.mp4");
  const high = mediaItem(
    "aaaabbbbdddd",
    "Gigantes.de.Aco.2011.BluRay.mkv",
    1080,
  );
  const first = await reconcile([low]);
  const next = await reconcile([low, high], first);
  assert.equal(next.rows.length, 1);
  assert.equal(next.rows[0].file, high.id);
  assert.equal(next.rows[0].movie.id, "c180e27ad599");
  assert.equal(next.rows[0].movie.poster, first.rows[0].movie.poster);
  assert.equal(next.changes.length, 1);
  assert.equal((await reconcile([low], next)).rows[0].file, low.id);
});
test("Restaurar ou renomear preserva a identidade mesmo após desaparecer da pasta", async () => {
  const f = mediaItem("aaaabbbb1111", "Filme Azul 2022.mp4");
  const initial = await reconcile([f]);
  const trash = await reconcile([{ ...f, trashed: true }], initial);
  assert.equal(trash.rows.length, 0);
  const back = await reconcile([{ ...f, name: "renomeado.mkv" }], trash);
  assert.equal(back.rows[0].movie.id, initial.rows[0].movie.id);
  assert.equal(back.rows[0].movie.title, "Filme Azul");
  const plus = await reconcile(
    [mediaItem("aaaabbbb2222", "Filme Azul 2022 1080p.mp4", 1080)],
    trash,
  );
  assert.equal(plus.rows[0].movie.id, initial.rows[0].movie.id);
});
test("Não funde remakes, títulos incertos ou edições de duração incompatível", async () => {
  const rows = [
    "Exemplo 1990.mp4",
    "Exemplo 2025.mp4",
    "Exemplo.mkv",
    "Exemplo.avi",
    "Exemplo 2025.mkv",
  ].map((name, i) => ({
    ...mediaItem("arquivo_link" + i, name),
    videoMediaMetadata: { durationMillis: i === 4 ? 8000000 : 5000000 },
  }));
  assert.equal((await reconcile(rows)).rows.length, 5);
});
test("Paginação completa, resposta incompleta e pasta inválida", async () => {
  let count = 0;
  const pages = await children({}, "abcdefghijkl", async (_, url) => {
    count++;
    if (count === 2) assert.ok(url.includes("pageToken=mais"));
    return Response.json({
      files: [{ name: "teste" }],
      nextPageToken: count === 1 ? "mais" : null,
    });
  });
  assert.equal(pages.length, 2);
  await assert.rejects(children({}, "../"));
  await assert.rejects(
    children({}, "abcdefghijkl", async () =>
      Response.json({ files: [], incompleteSearch: true }),
    ),
  );
});
test("Índice persistido não expõe arquivos nem desaparece com falha de autorização", async () => {
  const storage = { kv: memoryStore(), transactionSync: (f) => f() };
  const dir = new Directory(storage, {}, () =>
    reconcile([mediaItem("private_file_123", "Filme 2015.mkv")]),
  );
  const [a, b] = await Promise.all([dir.respond("list"), dir.respond("list")]);
  assert.deepEqual(await a.clone().json(), await b.json());
  assert.ok(!(await a.text()).includes("private_file_123"));
  storage.kv.put("attempt", 0);
  const offline = new Directory(storage, {}, async () => {
    throw Error("oauth");
  });
  const { report, films } = await (await offline.respond("sync")).json();
  assert.match(report.error, /Reconecte/);
  assert.equal(films.length, 1);
});
test("Leitor permite apenas recursos vinculados ao filme e respeita Range", async () => {
  const item = { movie: {}, file: "fileoriginal123", format: "video/mp4" };
  assert.equal((await stream({}, item, "../x")).status, 404);
  assert.equal((await stream({}, item, "original")).status, 404);
  assert.equal(
    (await stream({}, item, undefined, "bytes=3-4,6-9")).status,
    416,
  );
  const response = await stream(
    {},
    item,
    undefined,
    "bytes=0-2",
    undefined,
    async (_, url, init) => {
      assert.equal(init.headers.range, "bytes=0-2");
      assert.ok(url.endsWith("fileoriginal123?alt=media"));
      return new Response("abc", {
        status: 206,
        headers: { "content-range": "bytes 0-2/9", "x-secret": "never" },
      });
    },
  );
  assert.equal(response.headers.get("x-secret"), null);
  assert.equal(response.headers.get("content-range"), "bytes 0-2/9");
  assert.equal(await response.text(), "abc");
});
import { traffic, memoryStore } from "./traffic.js";
import { planCache } from "./src/playbackPlan.js";
import { pack, unpack, restore } from "./src/backup.js";
import { activity, observe, audit } from "./src/activity.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "./server.mjs";
import films from "./src/films.json" with { type: "json" };
import { filmSession } from "./film-session.js";
import {
  matches,
  collection,
  state,
  recommend,
  browse,
  shelfKey,
} from "./src/library.js";
import { captions, indexCaptions } from "./src/captions.js";

test("Ranking exige reprodução, ignora repetições e expira no sétimo dia", () => {
  const store = memoryStore(),
    base = Date.UTC(2026, 10, 1, 3),
    movie = films[0].id;
  const at = (ms) => traffic(store, base + ms);
  const play = JSON.stringify({ event: "qualified", movie, ms: 1800 });
  const watch = at(0).receive(
    {},
    JSON.stringify({ watch: true, room: "" }),
  ).next;
  assert.equal(at(30000).receive({}, play).ack, undefined);
  assert.equal(at(20000).receive(watch, play).ack, undefined);
  const first = at(30000).receive(watch, play);
  assert.equal(first.ack, movie);
  assert.equal(at(62000).receive(first.next, play).ack, undefined);
  assert.deepEqual(at(62000).popular(), []);
  at(65000).receive({ ...watch }, play);
  assert.deepEqual(at(65000).popular(), [movie]);
  assert.deepEqual(at(86400000).summary([]).metrics, [
    { movie, today: 0, plays: 2, starts: 2, ms: 3600, problems: {} },
  ]);
  assert.deepEqual(at(7 * 86400000).popular(), []);
});
test("Monitor limita falhas, descarta campos pessoais e rejeita sinal inválido", () => {
  const store = memoryStore(),
    stats = traffic(store, 123456),
    movie = films[1].id;
  const state = { watch: true, room: "" };
  const event = JSON.stringify({ event: "failure", movie, name: "Pessoal" });
  const first = stats.receive(state, event);
  stats.receive(first.next, event);
  stats.receive(
    first.next,
    JSON.stringify({ ...state, issue: { movie, type: "audio" } }),
  );
  stats.receive(
    state,
    JSON.stringify({ event: "failure", movie: "__proto__" }),
  );
  assert.equal(stats.receive(state, "{"), null);
  assert.deepEqual(stats.summary([]).metrics[0].problems, {
    falha: 1,
    audio: 1,
  });
  assert.equal(JSON.stringify(store.get("window")).includes("Pessoal"), false);
  assert.deepEqual(stats.popular(), []);
});
test("Ficha e player compartilham a consulta e renovam planos vencidos", async () => {
  let n = 0,
    time = 0;
  const id = films[0].id,
    read = planCache(
      () => ({ status: "prepared", n: ++n }),
      () => time,
    );
  const a = read(id);
  assert.equal(a, read(id));
  await a;
  assert.equal((await read(id)).n, 1);
  time = 121000;
  assert.equal((await read(id)).n, 2);
});
test("Conversão e falha de consulta não ficam presas no cache", async () => {
  let n = 0;
  const id = films[1].id,
    read = planCache(() => {
      if (++n === 1) throw Error("rede");
      return { status: "native", videoPending: n === 2, n };
    });
  await assert.rejects(read(id));
  await read(id);
  assert.equal((await read(id)).n, 3);
  await assert.rejects(read("../"));
});
test("Biblioteca distingue convidados, progresso, lista e conclusão", () => {
  assert.notEqual(shelfKey(null), shelfKey({ id: 1 }));
  assert.notEqual(shelfKey({ id: 1 }), shelfKey({ id: 2 }));
  assert.equal(shelfKey({ name: "Ana" }), null);
  assert.equal(state({ position: 0, duration: 0, saved: 1 }).started, false);
  assert.equal(state({ position: 54, duration: 100 }).resume, true);
  assert.equal(state({ position: 0, duration: 100 }).done, true);
  assert.equal(state({ position: 96, duration: 100 }).resume, false);
});
test("ra procura início de palavra no título, sem gênero ou ano", () => {
  const films = [
    "Ratatouille",
    "Atlantis: O Reino Perdido",
    "Moana: Um Mar de Aventuras",
    "Aladdin",
    "O Rato",
  ].map((title) => ({ title, genres: ["Aventura"] }));
  assert.deepEqual(
    browse(films, () => ({}), {}, "RA", ""),
    [films[0], films[4]],
  );
  assert.deepEqual(
    browse(films, () => ({}), {}, "ra", "Drama"),
    [],
  );
  assert(!matches(films[1], "ra", true));
});
test("Homer não traz Homem quando há um título correspondente", () => {
  const films = ["Homer Papai Noel", "Homem de Ferro"].map((title) => ({
    title,
    genres: [],
  }));
  const find = (query) => browse(films, () => ({}), {}, query, "");
  assert.deepEqual(find("homer"), [films[0]]);
  assert.deepEqual(find("homerr"), [films[0]]);
});
test("Harry no elenco ou na sinopse só entra na busca ampla", () => {
  const films = [
    { title: "Harry Potter" },
    { title: "Os Simpsons", extra: { cast: ["Harry Shearer"] } },
    { title: "Homem-Aranha", overview: "Harry Osborn" },
  ].map((m) => ({ ...m, genres: [] }));
  const find = (filters) => browse(films, () => ({}), filters, "harry", "");
  assert.deepEqual(find({}), [films[0]]);
  assert.equal(find({ scope: "ampla" }).length, 3);
});
test("1917 é título e não ano na entrada e no catálogo existente", async () => {
  const file = mediaItem(
    "numerico1917",
    "1917.2019.720p.BluRay.6CH.x264.DUBLADO-LAPUMiA.mp4",
  );
  const first = await reconcile([file]);
  const movie = first.rows[0].movie;
  assert.equal(movie.title, "1917");
  assert.equal(movie.year, "2019");
  Object.assign(movie, { year: "1917", title: "1917 2019 720p BluRay" });
  const fixed = (await reconcile([file], first)).rows[0].movie;
  assert.equal(fixed.id, movie.id);
  assert.equal(fixed.year, "2019");
  const { enrich } = await import("./curated.mjs");
  const input = { ...movie, id: "13310885f126", minutes: 119, enriched: true };
  const [card] = enrich([input]);
  assert.equal(card.title, "1917");
  assert.equal(card.year, "2019");
  assert.ok(card.poster);
  assert.equal(enrich([{ ...input, poster: "manual" }])[0].poster, "manual");
});
test("Busca, coleções, recomendações e filtros combinados", () => {
  const a = {
    id: "a",
    title: "Hércules",
    genres: ["Ação"],
    overview: "Semideus",
    year: "1997",
    rating: "8",
    minutes: 90,
  };
  const b = {
    ...a,
    id: "b",
    title: "Velozes & Furiosos 7",
    year: "2015",
    minutes: 140,
  };
  const c = { ...b, id: "c", title: "Outro filme" };
  assert(!matches(a, "hercules acao"));
  assert(!matches(a, "1997"));
  assert(matches(a, "hercules"));
  assert(matches(a, "herculs"));
  assert(!matches(a, "semideus"));
  assert(matches(a, "semideus", true));
  assert.equal(collection(b), "Velozes e Furiosos");
  const status = (m) => (m === c ? { vote: -1 } : {});
  assert.deepEqual(recommend([a, b, c], [a], status), [b]);
  assert.deepEqual(
    browse([a, b, c], status, { limit: 90, year: 1990, stars: 8 }, "", "Ação"),
    [a],
  );
  assert.equal(browse([a, b], status, { until: 1980 }, "", "").length, 0);
});
test("Lê legendas SRT e VTT sem interpretar marcação", () => {
  assert.deepEqual(
    captions("1\r\n00:00:02,100 --> 00:00:04,000\r\n<b>Olá</b>"),
    [{ from: 2.1, to: 4, text: "Olá" }],
  );
  assert.equal(
    captions("WEBVTT\n\n00:02.000 --> 00:04.000 align:center\nTeste")[0].text,
    "Teste",
  );
  assert.deepEqual(captions("00:03.000 --> 00:01.000\nInválida"), []);
});
test("Busca de legendas respeita intervalos, sobreposições e retrocessos", () => {
  const at = indexCaptions(
    captions(
      "00:07.000 --> 00:08.000\nFinal\n\n00:03.000 --> 00:06.000\nSegunda\n\n00:01.000 --> 00:05.000\nPrimeira",
    ),
  );
  assert.equal(at(0), undefined);
  assert.equal(at(4).text, "Primeira");
  assert.equal(at(5).text, "Segunda");
  assert.equal(at(6), undefined);
  assert.equal(at(7).text, "Final");
  assert.equal(at(8), undefined);
  assert.equal(at(1).text, "Primeira");
  assert.equal(indexCaptions([])(0), undefined);
});
test("Votos e fila duram por conexão, apenas anfitrião abre intervalo", () => {
  const peer = () => ({
    send(msg) {
      this.last = JSON.parse(msg);
    },
  });
  const a = peer(),
    b = peer(),
    peers = [a, b];
  const room = filmSession(
    peers,
    (p) => p.state,
    (p, s) => (p.state = s),
  );
  const send = (kind, value, at, p = b) => room.update(p, { kind, value }, at);
  assert(!send("break", 5, 1000));
  assert(!send("vote", "fora", 1000));
  assert(!send("score", 6, 1000));
  assert(!send("play", 1, 1000));
  assert(!send("ready", true, 1000, peer()));
  assert(send("vote", films[0].id, 1000));
  assert(!send("vote", films[1].id, 1050));
  assert(send("vote", films[1].id, 1500));
  assert(send("suggestion", films[2].id, 1800));
  assert(send("break", 5, Date.now(), a));
  assert.deepEqual(a.last.session.votes, [[films[1].id, 1]]);
  assert.deepEqual(a.last.session.queue, [films[2].id]);
  assert(a.last.session.until > Date.now());
  peers.pop();
  assert.equal(room.snapshot().votes.length, 0);
});
const app = await createApp(":memory:", {
  fetch: async () => {
    throw Error("offline");
  },
});
const post = (route, payload, cookie = "", origin = "http://localhost") =>
  app.inject({
    method: "POST",
    url: "/api/" + route,
    headers: { host: "localhost", cookie, origin },
    payload,
  });
const creds = {
  name: "Teste",
  email: "teste@example.test",
  password: crypto.randomUUID(),
  avatar: 1,
};
let cookie;
const movie = films[7].id;
test("Acesso administrativo negado, recuperação de uso único e revogação", async (t) => {
  const a = await createApp(":memory:", {
    fetch: async () => {
      throw Error("offline");
    },
  });
  t.after(() => a.close());
  const send = (route, payload, cookie = "") =>
    a.inject({
      method: "POST",
      url: "/api/" + route,
      headers: { host: "localhost", origin: "http://localhost", cookie },
      payload,
    });
  const first = await send("register", creds);
  const sid = first.headers["set-cookie"].split(";")[0];
  assert.equal((await send("save", { action: "admin" }, sid)).statusCode, 403);
  assert.equal(
    (await send("login", { ...creds, action: "issue" })).statusCode,
    403,
  );
  const { code } = (
    await send("login", { ...creds, action: "issue" }, sid)
  ).json();
  assert.match(code, /^[a-f0-9]{64}$/);
  const reset = {
    email: creds.email,
    password: crypto.randomUUID(),
    action: "recover",
    code,
  };
  assert.equal((await send("login", reset)).statusCode, 200);
  assert.equal((await send("login", reset)).statusCode, 401);
  assert.equal((await send("login", creds)).statusCode, 401);
  assert.equal(
    (await send("save", { movie, saved: true }, sid)).statusCode,
    401,
  );
  const login = await send("login", { ...creds, password: reset.password });
  assert.equal(login.statusCode, 200);
  const newSid = login.headers["set-cookie"].split(";")[0];
  assert.equal(
    (
      await send(
        "login",
        {
          ...creds,
          password: reset.password,
          next: creds.password,
          action: "change",
        },
        newSid,
      )
    ).statusCode,
    200,
  );
  assert.equal((await send("login", creds)).statusCode, 200);
});
test("Painel tem contagem agregada e nunca autoriza publicação com amostra vazia", () => {
  const room = crypto.randomUUID();
  assert.equal(observe("x"), null);
  assert.equal(observe(JSON.stringify({ watch: true, room: "abc" })), null);
  const p = observe(JSON.stringify({ watch: true, room, name: "Ignorado" }));
  assert.deepEqual(p, { watch: true, room });
  const report = activity([p, p, { watch: false }]);
  assert.equal(report.online, 3);
  assert.equal(report.watching, 2);
  assert.equal(report.rooms, 1);
  assert(activity([]).blocked);
  assert(audit([{ id: "1", title: "Teste" }])[0].missing.includes("minutes"));
});
test("Coleções portáveis preservam progresso sem exportar dados privados", () => {
  const row = { vote: 1, bookmark: 14, position: 27, stamp: 13 };
  const shelf = {
    [movie]: row,
    options: { crew: "hover", private: true },
    custom: { lists: [{ name: "Casa", ids: [movie] }] },
    friends: { names: ["Privado"] },
  };
  const data = pack(shelf);
  assert.equal(data.options.private, undefined);
  assert(!JSON.stringify(data).includes("Privado"));
  assert.equal(data.films[movie].position, undefined);
  assert.equal(restore(shelf, data)[movie].position, 27);
  assert.throws(() =>
    unpack({ ...data, lists: [{ name: "Inválida", ids: ["link"] }] }),
  );
  assert.throws(() => unpack({ ...data, admin: true }));
});
test("Cópia manual exige sessão e identificador da mesma conta", async (t) => {
  const a = await createApp(":memory:", {
    fetch: async () => {
      throw Error("offline");
    },
  });
  t.after(() => a.close());
  const send = (route, payload, cookie = "") =>
    a.inject({
      method: "POST",
      url: "/api/" + route,
      headers: { host: "localhost", origin: "http://localhost", cookie },
      payload,
    });
  const first = await send("register", creds);
  const accountId = first.json().user.id;
  const sid = first.headers["set-cookie"].split(";")[0];
  const data = {
    action: "backup",
    accountId,
    backup: pack({ [movie]: { vote: 1 } }),
  };
  assert.equal((await send("save", data)).statusCode, 401);
  assert.equal(
    (await send("save", { ...data, accountId: 999 }, sid)).statusCode,
    409,
  );
  assert.equal(
    (await send("save", { ...data, backup: {} }, sid)).statusCode,
    400,
  );
  assert.equal((await send("save", data, sid)).statusCode, 200);
  assert.deepEqual(
    (await send("save", { action: "restore", accountId }, sid)).json().backup,
    data.backup,
  );
  const second = await send("register", {
    ...creds,
    email: "guest@example.test",
  });
  assert.equal(
    (
      await send(
        "save",
        { action: "restore", accountId: second.json().user.id },
        second.headers["set-cookie"].split(";")[0],
      )
    ).json().backup,
    null,
  );
});
test("Controle, reações e troca de filme validam participantes e fila", () => {
  const peers = [0, 1].map((i) => ({
    state: { memberId: String(i) },
    send(raw) {
      this.last = JSON.parse(raw);
    },
    close(code) {
      this.code = code;
    },
  }));
  const [a, b] = peers;
  let leader;
  const room = filmSession(
    peers,
    (p) => p.state,
    (p, s) => (p.state = s),
    (p) => (leader = p),
  );
  const send = (p, kind, value, t) => room.update(p, { kind, value }, t);
  for (const kind of ["transfer", "remove", "next", "shared", "lock"])
    assert.equal(send(b, kind, "1", 1), false);
  assert(!send(b, "profile", { name: "X", avatar: 22 }, 500));
  assert(send(b, "profile", { name: "X", avatar: 10 }, 700));
  assert(send(b, "profile", { name: "Lua", avatar: 2 }, 1000));
  assert.equal(room.snapshot().members[1].name, "Lua");
  assert(!send(b, "reaction", "texto", 1500));
  assert(send(b, "reaction", "👏", 1800));
  assert(!send(a, "next", movie, 2000));
  assert(send(b, "suggestion", movie, 2300));
  assert(send(a, "next", movie, 3000));
  assert.equal(b.last.next, movie);
  assert(send(a, "lock", true, 4000));
  assert(send(a, "transfer", "1", 5000));
  assert.equal(leader, b);
  assert(b.state.locked);
});
test("origem e avatar inválidos", async () => {
  assert.equal(
    (await post("register", creds, "", "https://example.org")).statusCode,
    403,
  );
  assert.equal(
    (await post("register", { ...creds, avatar: 22 })).statusCode,
    400,
  );
});
test("cadastro, login e senha incorreta", async () => {
  const r = await post("register", creds);
  assert.equal(r.statusCode, 200);
  assert.equal(r.cookies[0].httpOnly, true);
  assert.equal((await post("register", creds)).statusCode, 409);
  assert.equal(
    (await post("login", { ...creds, password: "incorreta" })).statusCode,
    401,
  );
  cookie = (await post("login", creds)).headers["set-cookie"].split(";")[0];
});
test("apelido, avatares e preferências por conta", async () => {
  const preferences = { quality: 720, volume: 37, speed: 1.25 };
  for (let avatar = 0; avatar < 22; avatar++)
    assert.equal(
      (await post("save", { avatar, name: "  Sol ", preferences }, cookie))
        .statusCode,
      200,
    );
  for (const change of [
    { name: " " },
    { avatar: 22 },
    { preferences: { ...preferences, volume: 110 } },
    { preferences: { ...preferences, quality: 900 } },
  ])
    assert.equal(
      (await post("save", { avatar: 21, ...change }, cookie)).statusCode,
      400,
    );
  const { user } = (await post("login", creds)).json();
  assert.equal(user.name, "Sol");
  assert.equal(user.avatar, 21);
  assert.deepEqual(user.preferences, preferences);
});
test("lista, posição, avatar e isolamento", async () => {
  assert.equal((await post("save", { movie, saved: true })).statusCode, 401);
  assert.equal(
    (await post("save", { movie, saved: true }, cookie)).json().user.library[0]
      .saved,
    1,
  );
  assert.equal(
    (await post("save", { movie, duration: 50, position: 60 }, cookie))
      .statusCode,
    400,
  );
  const u = (
    await post("save", { movie, duration: 50, position: 12 }, cookie)
  ).json().user;
  assert.equal(u.library[0].position, 12);
  assert.ok(u.library[0].stamp > 0);
  assert.equal(
    (
      await post(
        "save",
        { movie, accountId: "outra-conta", position: 14, duration: 50 },
        cookie,
      )
    ).statusCode,
    409,
  );
  assert.equal(u.library[0].saved, 1);
  assert.equal(
    (await post("save", { avatar: 3 }, cookie)).json().user.avatar,
    3,
  );
  assert.equal(
    (await post("register", { ...creds, email: "b@test.test" })).json().user
      .library.length,
    0,
  );
  await post("logout", {}, cookie);
  assert.equal(
    (await post("save", { movie, saved: false }, cookie)).statusCode,
    401,
  );
});
test("mídia desconhecida e range inválido", async () => {
  assert.equal((await app.inject("/api/play/foo")).statusCode, 404);
  assert.equal(
    (
      await app.inject({
        url: "/api/play/" + movie,
        headers: { range: "unknown" },
      })
    ).statusCode,
    416,
  );
});
test.after(() => app.close());
import { edge, frontend, allowedOrigin, mediaOrigin } from "./src/settings.js";
test("somente o domínio de produção usa a ponte Vercel", () => {
  assert.equal(mediaOrigin(frontend), edge);
  assert.equal(mediaOrigin("http://localhost:4173"), "http://localhost:4173");
  assert.ok(allowedOrigin(edge, frontend));
  assert.ok(!allowedOrigin(edge, frontend + ".example.org"));
  assert.ok(!allowedOrigin(edge, "https://preview.vercel.app"));
});

import {
  videoId,
  followClock,
  liveKey,
  liveSource,
  playerUrl,
} from "./src/live.js";
test("Lives aceita somente IDs do YouTube em origens conhecidas", () => {
  const id = "M7lc1UVf-VE";
  for (const url of [
    "https://youtu.be/" + id,
    "https://www.youtube.com/live/" + id + "?si=abc",
    "https://youtube.com/watch?v=" + id,
  ])
    assert.equal(videoId(url), id);
  for (const url of [
    "https://youtube.com.evil.test/live/" + id,
    "https://youtu.be/abc",
    "javascript:alert(1)",
    "https://youtu.be/",
  ])
    assert.equal(videoId(url), null);
});
test("Lives filtra oscilações e mensagens antigas, compensa latência e evita saltos repetidos", () => {
  const seeks = [];
  const p = {
    getPlayerState: () => 1,
    getCurrentTime: () => 20,
    seekTo: (t) => seeks.push(t),
  };
  const tick = followClock();
  const send = (time, now, lag = 0) =>
    tick(p, { time, at: now - lag, playing: true }, now);
  send(14, 1000);
  send(20, 2000);
  send(26, 3000);
  send(26, 4000, 3500);
  assert.deepEqual(seeks, []);
  send(26, 5000);
  send(26, 6000, 200);
  send(26, 7000);
  send(26, 8000);
  assert.deepEqual(seeks, [26.2]);
});

test("Links da aba Lives mantêm só o canal ou vídeo e usam os players oficiais", () => {
  assert.equal(
    liveKey("https://youtube.com/shorts/M7lc1UVf-VE"),
    "M7lc1UVf-VE",
  );
  for (const [url, key, embed] of [
    [
      "https://kick.com/Cine-Test/?foo=bar",
      "kick/cine-test",
      "https://player.kick.com/cine-test?autoplay=true&muted=true",
    ],
    [
      "https://www.twitch.tv/Gaules?parent=foo",
      "twitch/gaules",
      "https://player.twitch.tv/?parent=cinecorpomp.vercel.app&autoplay=true&muted=true&channel=gaules",
    ],
    [
      "https://m.twitch.tv/videos/123456",
      "twitch/videos/123456",
      "https://player.twitch.tv/?parent=cinecorpomp.vercel.app&autoplay=true&muted=true&video=v123456",
    ],
  ]) {
    assert.equal(liveKey(url), key);
    assert.equal(playerUrl(liveSource(key), "cinecorpomp.vercel.app"), embed);
  }
});
test("Recusa páginas não suportadas e canais inválidos também no fragmento", () => {
  for (const link of [
    "https://kick.com.evil.test/x",
    "https://www.twitch.tv/directory",
    "http://kick.com/a",
    "https://kick.com/a/videos/1",
    "https://twitch.tv/abc/clip/123",
    "https://user@kick.com/a",
    "https://kick.com:8443/a",
  ])
    assert.equal(liveKey(link), null);
  for (const key of [
    "kick/channel?test",
    "twitch/videos/abc",
    "twitch/abc&parent=other",
    "kick/%2f",
    "twitch//",
  ])
    assert.equal(liveSource(key), null);
});

import { liveRoom, liveGrace } from "./live-room.js";
test("Sala pública: controle exclusivo, entrada explícita, limite e fim da transmissão", () => {
  const sockets = Array.from({ length: 13 }, () => ({
    readyState: 1,
    data: { role: "lobby" },
    inbox: [],
    send(raw) {
      this.inbox.push(JSON.parse(raw));
    },
  }));
  const [host, guest, visitor] = sockets;
  const room = () =>
    liveRoom(
      sockets,
      (p) => p.data,
      (p, data) => (p.data = data),
    );
  const send = (p, m) => room().message(p, JSON.stringify(m));
  const key = "M7lc1UVf-VE",
    queue = ["kick/gaules"];
  for (const bad of [
    [key],
    ["kick/x?url=foo"],
    ["twitch/abc", "twitch/abc"],
    Array.from({ length: 21 }, (_, i) => "kick/x" + i),
  ]) {
    send(host, { type: "open", key, queue: bad });
    assert.equal(host.data.role, "lobby");
  }
  send(host, { type: "open", key, queue });
  assert.equal(visitor.inbox.at(-1).key, key);
  assert.equal(visitor.inbox.at(-1).queue, undefined);
  send(guest, { type: "open", key, queue: [] });
  send(guest, { type: "join", key: "kick/gaules" });
  assert.equal(guest.data.role, "lobby");
  send(guest, { type: "join", key });
  assert.deepEqual(guest.inbox.at(-1).queue, queue);
  send(guest, { type: "update", key: "kick/gaules", queue: [] });
  assert.equal(host.data.key, key);
  const clock = { type: "clock", key, time: 325, playing: true };
  send(guest, clock);
  send(host, { ...clock, time: -10 });
  send(host, { ...clock, key: "kick/gaules" });
  assert.equal(
    guest.inbox.some((m) => m.type === "clock"),
    false,
  );
  send(host, clock);
  assert.deepEqual(guest.inbox.at(-1), clock);
  assert.equal(
    visitor.inbox.some((m) => m.type === "clock"),
    false,
  );
  for (const p of sockets.slice(2)) send(p, { type: "join", key });
  assert.equal(sockets.at(-1).data.role, "lobby");
  assert.equal(sockets.at(-1).inbox.at(-1).type, "error");
  send(host, { type: "leave" });
  assert.ok(sockets.every((p) => p.data.role === "lobby"));
  assert.equal(visitor.inbox.at(-1).key, "");
});

import { createCatalog, playback } from "./catalog-runtime.mjs";
const file = "drive_movie_0123456789",
  base = "/api/videos/" + file + "/";
const newMovie = {
  title: "Chegada ao Drive",
  driveFileId: file,
  streamUrl: base + "stream",
  rating: "8.2",
  genres: ["Aventura"],
  overview: "Uma sinopse.",
  poster: "https://image.tmdb.org/t/p/w500/art.jpg",
  year: 2026,
  addedAt: 420,
};
test("Filme novo, metadados, lista e reprodução parcial sem republicar", async (t) => {
  const source = {
    async fetch(url, init) {
      const path = new URL(url).pathname;
      if (path === "/api/drive/catalog")
        return Response.json({
          movies: [
            { ...newMovie, streamUrl: "https://example.test" },
            newMovie,
            newMovie,
          ],
        });
      if (path === base + "diagnostics")
        return Response.json({
          portugueseStatus: "native",
          hasCompatMp4: true,
          compatComplete: true,
          compatMp4Url: base + "compat.mp4",
        });
      assert.equal(path, base + "compat.mp4");
      assert.equal(init.headers.range, "bytes=0-2");
      return new Response("abc", {
        status: 206,
        headers: {
          "content-type": "video/mp4",
          "content-range": "bytes 0-2/10",
        },
      });
    },
  };
  const server = await createApp(":memory:", source);
  t.after(() => server.close());
  const list = (await server.inject("/api/catalog")).json();
  assert.equal(list.length, 1);
  const [m] = list;
  for (const k of ["title", "poster", "rating", "overview"])
    assert.equal(m[k], newMovie[k]);
  assert.ok(!m.streamUrl && !m.driveFileId);
  const route = "/api/play/" + m.id;
  assert.equal((await server.inject(route + "/plan")).json().compat, true);
  const res = await server.inject({
    url: route + "/compat.mp4",
    headers: { range: "bytes=0-2" },
  });
  assert.equal(res.statusCode, 206);
  assert.equal(res.headers["content-range"], "bytes 0-2/10");
  assert.equal((await server.inject(route + "/private")).statusCode, 404);
  const register = await server.inject({
    method: "POST",
    url: "/api/register",
    payload: creds,
    headers: { origin: "http://localhost", host: "localhost" },
  });
  const saved = await server.inject({
    method: "POST",
    url: "/api/save",
    payload: { movie: m.id, saved: true },
    headers: {
      origin: "http://localhost",
      host: "localhost",
      cookie: register.headers["set-cookie"].split(";")[0],
    },
  });
  assert.equal(saved.json().user.library[0].movie, m.id);
});
test("Atualiza por arquivo, preserva o ID e resiste a uma falha da origem", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 100000 });
  let data = [newMovie];
  const source = { fetch: async () => Response.json({ movies: data }) };
  const c = createCatalog(),
    [first] = await c.list(source);
  data = [{ ...newMovie, rating: 9, streamUrl: "/api/gdrive/stream/" + file }];
  t.mock.timers.tick(61000);
  const [next] = await c.list(source);
  assert.equal(first.id, next.id);
  assert.equal(next.rating, "9");
  data = null;
  t.mock.timers.tick(61000);
  assert.deepEqual(await c.list(source), [next]);
});
test("Áudio completo em português, HLS, ausência e prévia incompleta", async () => {
  const d = {
    requiresSidecarAudio: true,
    portugueseStatus: "prepared",
    sidecarAudioUrl: base + "audio-pt.m4a",
    sidecarAudioComplete: false,
  };
  const plan = () =>
    playback({ fetch: async () => Response.json(d) }, base + "stream");
  assert.equal((await plan()).status, "pending");
  assert.equal((await plan()).audio, null);
  d.sidecarAudioComplete = true;
  assert.equal((await plan()).audio, "audio-pt.m4a");
  d.sidecarAudioUrl = "/media_cache/" + file + "/audio_0/index.m3u8";
  assert.equal((await plan()).audio, "index.m3u8");
  d.portugueseStatus = "absent";
  assert.equal((await plan()).audio, null);
  assert.equal((await plan()).status, "absent");
});

import { converted, upload } from "./drive.mjs";
test("AVI usa a cópia exclusiva do CineCorp e restringe envios", async (t) => {
  const fetch = async () =>
    Response.json({
      movies: [
        {
          ...newMovie,
          fileName: "Teste.AVI",
          title: "Teste (converted by happyscribe.com)",
        },
      ],
    });
  const [movie] = await createCatalog().list({ fetch });
  assert.equal(movie.avi, true);
  assert.equal(movie.title, "Teste");
  assert.equal(
    (await (await converted({}, movie, "plan")).json()).drivePending,
    true,
  );
  const env = { CINECORP_DRIVE: JSON.stringify({ folder: "test" }) };
  assert.equal(
    (await upload(new Request("https://example.com"), env)).status,
    403,
  );
  let count = 0;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    count++;
    if (url.includes("oauth2"))
      return Response.json({ access_token: "fixture" });
    if (url.includes("files?"))
      return Response.json({
        files: [
          { id: "copy", size: "4", appProperties: { bytes: "4", pt: "yes" } },
        ],
      });
    assert.ok(url.endsWith("/copy?alt=media"));
    assert.equal(options.headers.range, "bytes=0-1");
    return new Response("mp", {
      status: 206,
      headers: { "content-range": "bytes 0-1/4" },
    });
  });
  const plan = await (await converted(env, movie, "plan")).json();
  assert.ok(plan.compat && !plan.converting);
  const r = await converted(env, movie, "compat.mp4", "bytes=0-1");
  assert.equal(r.status, 206);
  assert.equal(await r.text(), "mp");
  assert.equal(count, 4);
});

import { cleanTitle, editorial, complete } from "./identification.mjs";
import { serveCatalog } from "./catalog-runtime.mjs";
test("Recupera a ficha mesmo com marca, espaços, extensão ou ID diferentes", async () => {
  const raw = "Barbie_ E as Sapatilhas Magicas @drivefilmesz .avi";
  const m = editorial(cleanTitle(raw));
  assert.equal(m.year, "2013");
  assert.equal(m.title, "Barbie e as Sapatilhas Mágicas");
  assert.match(m.poster, /tt2630134/);
  assert.equal(m.minutes, 75);
  assert.equal(editorial(m.title, 1990), undefined);
  const [item] = await createCatalog().list({
    fetch: async () =>
      Response.json({
        movies: [
          {
            ...newMovie,
            year: "",
            fileName: raw,
            title: raw,
            poster: "/media_cache/" + file + "/poster_fallback.jpg",
          },
        ],
      }),
  });
  assert.equal(item.poster, m.poster);
  assert.equal(item.year, "2013");
  assert.equal(item.avi, true);
});
test("Consulta alternativa exige título sem ambiguidade e preserva dados existentes", async () => {
  const testMovie = {
    title: "Teste do catálogo",
    genres: [],
    minutes: 82,
    rating: "8.3",
  };
  const meta = {
    id: "tt1234567",
    name: testMovie.title,
    releaseInfo: "2011",
    type: "movie",
    imdbRating: "6.3",
  };
  const [a] = await complete([testMovie], async () =>
    Response.json({ metas: [meta], meta }),
  );
  assert.equal(a.year, "2011");
  assert.equal(a.rating, "8.3");
  assert.equal(a.minutes, 82);
  const ambiguous = { ...testMovie, title: "Duplicado" };
  const [b] = await complete([ambiguous], async () =>
    Response.json({
      metas: [1, 2].map(() => ({ ...meta, name: ambiguous.title })),
    }),
  );
  assert.equal(b.poster, undefined);
});
test("Servidor local usa a fonte injetada também para o plano AVI", async (t) => {
  const requests = [];
  const server = await createApp(":memory:", {
    async fetch(url) {
      requests.push(new URL(url).pathname);
      if (requests.length === 1)
        return Response.json({
          movies: [{ ...newMovie, fileName: "teste.avi" }],
        });
      return Response.json({ status: "native", fixture: true });
    },
  });
  t.after(() => server.close());
  const [film] = (await server.inject("/api/catalog")).json();
  const route = "/api/play/" + film.id + "/plan";
  assert.equal((await server.inject(route)).json().fixture, true);
  assert.deepEqual(requests, ["/api/drive/catalog", route]);
});
test("Nome AVI com MP4 completo na origem funciona sem esperar outra conversão", async () => {
  let complete = true;
  const source = {
    fetch: async (url) =>
      url.endsWith("diagnostics")
        ? Response.json({
            hasCompatMp4: true,
            compatComplete: complete,
            compatMp4Url: base + "compat.mp4",
            portugueseStatus: "native",
          })
        : Response.json({ movies: [{ ...newMovie, fileName: "teste.avi" }] }),
  };
  const catalog = createCatalog(),
    [movie] = await catalog.list(source);
  const plan = async () =>
    (
      await serveCatalog(
        catalog,
        source,
        "/api/play/" + movie.id + "/plan",
        null,
        null,
        () => converted({}, movie, "plan"),
      )
    ).json();
  assert.equal((await plan()).compat, true);
  assert.equal((await plan()).status, "native");
  complete = false;
  assert.equal((await plan()).converting, true);
});
test("Lista genérica do diagnóstico não confirma o idioma da faixa", async () => {
  const plan = await playback(
    {
      fetch: async () =>
        Response.json({ languages: [{ code: "pt-BR" }], audioCodecs: ["AAC"] }),
    },
    base + "stream",
  );
  assert.equal(plan.status, "unknown");
});

import { rotation } from "./src/rotation.js";
import { animeSource } from "./src/anime.js";
test("novidades do Drive entram após o destaque, sem repetir nem manter removidos", () => {
  const pinned = films.slice(0, 7).map((m) => m.id);
  const previous = rotation(films, pinned);
  assert.equal(new Set(previous).size, films.length);
  const fresh = { ...films[1], id: "new" };
  const current = previous[10];
  const order = rotation([fresh, ...films.slice(1)], pinned, previous, current);
  assert.equal(order[order.indexOf(current) + 1], "new");
  assert.ok(!order.includes(films[0].id));
  assert.deepEqual(
    rotation([fresh, ...films.slice(1)], pinned, order, "new"),
    order,
  );
});
test("Animes limita links, preserva a busca e incorpora vídeos", () => {
  for (const input of [
    "https://animesonlinecc.to.evil.org/",
    "javascript:alert(1)",
    "//example.com",
    "https://user@animesonlinecc.to",
    "http://animesonlinecc.to/",
    "https://animesonlinecc.to:8080/",
  ])
    assert.equal(animeSource(input), null);
  assert.equal(
    animeSource("animesonlinecc.to/episodio/x/").url,
    "https://animesonlinecc.to/episodio/x/",
  );
  assert.equal(
    animeSource("Naruto & Boruto").url,
    "https://animesonlinecc.to/?s=Naruto+%26+Boruto",
  );
  assert.ok(
    animeSource("https://youtu.be/38HUKzKrA7Q").embed.startsWith(
      "https://www.youtube-nocookie.com/embed/38HUKzKrA7Q?",
    ),
  );
});

import { lookupAnime, parseAnime } from "./anime-catalog.mjs";
test("Animes entrega apenas o iframe de vídeo permitido e os controles de episódio", () => {
  const url =
    "https://animesonlinecc.to/episodio/kusuriya-no-hitorigoto-episodio-1/";
  const html =
    '<title>Kusuriya no Hitorigoto Episodio 1 Online - Animes Online</title><iframe src="https://www.blogger.com.evil.org/video.g?token=x"></iframe><a href="https://animesonlinecc.to/episodio/outro/">Populares</a><a href="https://animesonlinecc.to/episodio/seguinte/"><span>Proximo episodio</span></a>';
  assert.equal(parseAnime(html, url).embed, null);
  const player = "https://www.blogger.com/video.g?token=example";
  const page = parseAnime(html + '<iframe src="' + player + '"></iframe>', url);
  assert.equal(page.embed, player);
  assert.equal(page.title, "Kusuriya no Hitorigoto Episódio 1");
  assert.deepEqual(
    page.items.map((i) => i.title),
    ["Próximo episódio"],
  );
});
test("Animes restringe as páginas, ignora iframes na busca e rejeita redirecionamentos", async () => {
  for (const path of [
    "//example.org",
    "/episodio/../test",
    "/wp-admin",
    "https://animesonlinecc.to/",
    "/?s=..",
  ])
    assert.equal((await lookupAnime(path)).status, 400);
  let target;
  const result = await lookupAnime("/?s=One+Piece", async (url, opts) => {
    target = url;
    assert.equal(opts.redirect, "error");
    return new Response(
      '<iframe src="https://www.blogger.com/video.g?token=a"></iframe><a href="https://animesonlinecc.to/anime/one-piece/">One Piece</a>',
      { headers: { "content-type": "text/html" } },
    );
  });
  assert.equal(target, "https://animesonlinecc.to/search/One+Piece");
  assert.equal(result.body.embed, null);
  assert.equal(result.body.items[0].title, "One Piece");
  assert.equal(
    (await lookupAnime("/", async () => new Response(null, { status: 302 })))
      .status,
    502,
  );
});

import {
  animeRoute,
  canJoin,
  animeAccess,
  animeLost,
  announceAnime,
  relayAnime,
} from "./anime-room.js";
test("Convite de anime admite apenas uma dupla e encerra quando o anfitrião sai", () => {
  const path = "/api/anime-room/" + crypto.randomUUID();
  assert.ok(animeRoute.test(path + "/guest"));
  assert.ok(!animeRoute.test(path + "/guest/other"));
  assert.ok(!animeRoute.test("/api/anime-room/test/host"));
  const messages = [];
  let closed = false;
  const host = {
    role: "host",
    ws: { send: (m) => messages.push(JSON.parse(m)) },
  };
  const guest = {
    role: "guest",
    ws: {
      send: (m) => messages.push(JSON.parse(m)),
      close: () => (closed = true),
    },
  };
  const peers = [host, guest];
  assert.ok(!canJoin([], "guest"));
  assert.ok(canJoin([], "host"));
  assert.ok(canJoin([host], "guest"));
  assert.ok(!canJoin([host], "host"));
  assert.ok(!canJoin(peers, "guest"));
  const clock = { type: "clock", time: 36, playing: false, rate: 1 };
  for (const msg of [
    clock,
    { type: "offer", sdp: "v=0" },
    { type: "count", count: 1 },
    { type: "episode", slug: "serie-episodio-2" },
  ])
    relayAnime(peers, guest.ws, JSON.stringify(msg));
  relayAnime(peers, host.ws, JSON.stringify({ ...clock, time: -1 }));
  assert.equal(messages.length, 0);
  relayAnime(peers, host.ws, JSON.stringify(clock));
  assert.deepEqual(messages.pop(), clock);

  for (const slug of [
    "",
    "../other",
    "https://example.org",
    "a".repeat(301),
    123,
  ]) {
    relayAnime(peers, host.ws, JSON.stringify({ type: "episode", slug }));
  }
  assert.equal(messages.length, 0);
  const change = { type: "episode", slug: "serie-episodio-2" };
  relayAnime(
    peers,
    host.ws,
    JSON.stringify({ ...change, embed: "https://example.org" }),
  );
  assert.deepEqual(messages.pop(), change);
  const episode = { ...clock, video: "wKhayTDRXmc" };
  relayAnime(peers, guest.ws, JSON.stringify(episode));
  assert.equal(messages.length, 0);
  relayAnime(peers, host.ws, JSON.stringify(episode));
  assert.deepEqual(messages.pop(), episode);
  relayAnime(
    peers,
    host.ws,
    JSON.stringify({ ...clock, video: "https://example.org/" }),
  );
  assert.deepEqual(messages.pop(), clock);
  const offer = { type: "offer", sdp: "v=0" };
  relayAnime(peers, host.ws, JSON.stringify(offer));
  assert.deepEqual(messages.pop(), offer);
  announceAnime([guest]);
  assert.ok(closed);
});

import { runInNewContext } from "node:vm";
import { readFileSync as readSyncFile } from "node:fs";
test("Extensão controla apenas o vídeo local da dupla e ignora outras origens", async () => {
  const script = readSyncFile(
    new URL("./extension/player.js", import.meta.url),
    "utf8",
  );
  const site = "https://cinecorpomp.vercel.app";
  const messages = [];
  const top = { postMessage: (m) => messages.push(m) };
  const video = {
    readyState: 4,
    currentTime: 22,
    paused: false,
    playbackRate: 1,
    pause() {
      this.paused = true;
    },
    async play() {
      this.paused = false;
    },
  };
  let receive;
  function load(parent) {
    runInNewContext(script, {
      location: { ancestorOrigins: [parent, site] },
      window: { addEventListener: (_, fn) => (receive = fn) },
      document: { querySelector: () => video, addEventListener() {} },
      top,
      performance,
    });
  }
  load("https://example.org");
  assert.equal(receive, undefined);
  load("https://www.blogger.com");
  const data = {
    type: "cinecorp:sync",
    role: "guest",
    time: 96,
    playing: false,
    rate: 1,
  };
  receive({ origin: "https://example.org", source: top, data });
  receive({ origin: site, source: {}, data });
  assert.equal(video.currentTime, 22);
  assert.equal(messages.length, 0);
  receive({ origin: site, source: top, data });
  assert.equal(video.currentTime, 96);
  assert.equal(video.paused, true);
  receive({
    origin: site,
    source: top,
    data: { ...data, time: 96.1, playing: true },
  });
  assert.equal(video.paused, false);
  assert.equal(video.currentTime, 96);
  receive({
    origin: site,
    source: top,
    data: { type: "cinecorp:sync", role: "host" },
  });
  assert.equal(messages.at(-1).time, 96);
  assert.equal(messages.at(-1).playing, true);
});

import { filterSeries, episodeFor, series, total } from "./src/freeAnime.js";
test("Catálogo gratuito tem convites únicos e filtros por nome e idioma", () => {
  assert.equal(new Set(series.flatMap((s) => s.ids)).size, total);
  for (const show of series) {
    assert.ok(show.ids.length > 1);
    for (const [i, id] of show.ids.entries()) {
      const item = episodeFor(id);
      assert.equal(item.index, i);
      assert.equal(item.show, show);
      assert.ok(item.video);
      assert.ok(
        item.embed.startsWith("https://www.youtube-nocookie.com/embed/"),
      );
    }
  }
  assert.equal(episodeFor("invalido"), null);
  assert.equal(filterSeries("cavaleiros zodiaco", "Dublado")[0].ids.length, 13);
  assert.equal(filterSeries("devil may cry", "Dublado").length, 0);
  assert.equal(filterSeries("devil may cry", "Legendado").length, 1);
});

import {
  otherVideo,
  vimeoLink,
  shorts,
  localVideo,
  fileInvite,
} from "./src/otherAnime.js";
test("Fontes de anime aceitam apenas IDs e hosts previstos", () => {
  for (const film of shorts)
    assert.equal(otherVideo(film.id).title, film.title);
  assert.equal(
    vimeoLink("https://player.vimeo.com/video/125574292?x=1").title,
    "Tokyo Cosmo",
  );
  for (const bad of [
    "http://vimeo.com/123",
    "https://vimeo.com.example.com/1",
    "https://vimeo.com@other.com/2",
    "https://vimeo.com/1/private",
  ])
    assert.equal(vimeoLink(bad), null);
  assert.equal(otherVideo("classic/unknown"), null);
});
test("Convite local aceita outra cópia renomeada e detecta conteúdo diferente", async () => {
  const a = await localVideo(new File(["abc"], "a.mp4"));
  assert.ok(fileInvite(a.id));
  assert.ok(!fileInvite("file/a.mp4"));
  assert.equal(a.id, (await localVideo(new File(["abc"], "b.mp4"))).id);
  assert.notEqual(a.id, (await localVideo(new File(["abd"], "a.mp4"))).id);
});

import { aiMovies, detailPlan } from "./src/detailPlan.js";
test("Nitidez automática respeita fontes HD, proporção e limite do perfil", () => {
  assert.equal(detailPlan(0, 0, 0, "auto"), null);
  assert.equal(detailPlan(1920, 800, 0, "auto"), null);
  assert.equal(detailPlan(1280, 536, 0, "auto"), null);
  assert.equal(detailPlan(640, 352, 0, "off"), null);
  assert.deepEqual(detailPlan(640, 352, 0, "auto"), {
    width: 1280,
    height: 704,
    strength: 0.55,
  });
  assert.deepEqual(detailPlan(1920, 1080, 720, "strong"), {
    width: 1280,
    height: 720,
    strength: 0,
  });
  assert.ok(
    detailPlan(656, 360, 0, "strong").strength >
      detailPlan(656, 360, 0, "light").strength,
  );
});

test("IA só nos quatro filmes selecionados, com proporção e opção de desligar", () => {
  const cases = [
    ["eb614be8d74b", 656, 360],
    ["9f3458f2c302", 640, 352],
    ["589d83a21656", 704, 384],
    ["f860acc3d2b6", 624, 352],
  ];
  assert.equal(aiMovies.size, cases.length);
  for (const [id, w, h] of cases) {
    const plan = detailPlan(w, h, 0, "auto", id);
    assert.ok(plan.ai && plan.width <= 1920 && plan.height <= 1080);
    assert.ok(Math.abs((plan.width * h) / w - plan.height) < 2);
    assert.ok(plan.width === 1920 || plan.height === 1080);
    assert.ok(detailPlan(w, h, 720, "auto", id).height <= 720);
    assert.equal(detailPlan(w, h, 0, "off", id), null);
    assert.equal(detailPlan(w, h, 0, "auto", id, true).strength, 0.55);
    assert.equal(detailPlan(1920, 1080, 0, "auto", id), null);
  }
  assert.ok(!detailPlan(853, 480, 0, "auto", "b5f3e7ba55ef").ai);
});

test("Prévia usa a grade do filme sem aceitar URLs externas ou mídia inválida", async (t) => {
  let meta = {
    available: true,
    source: "storyboard",
    cols: 12,
    rows: 12,
    count: 144,
    spriteUrl: "https://example.org",
  };
  let type = "image/jpeg";
  const requests = [];
  const server = await createApp(":memory:", {
    async fetch(url, options) {
      const path = new URL(url).pathname;
      requests.push(path);
      if (path === "/api/drive/catalog")
        return Response.json({ movies: [newMovie] });
      if (path === base + "thumbnails/meta") return Response.json(meta);
      assert.equal(path, base + "storyboard.jpg");
      assert.equal(options.redirect, "manual");
      return new Response("jpeg", { headers: { "content-type": type } });
    },
  });
  t.after(() => server.close());
  const [m] = (await server.inject("/api/catalog")).json();
  const route = "/api/play/" + m.id + "/storyboard.jpg";
  const result = await server.inject(route);
  assert.equal(result.statusCode, 200);
  assert.equal(result.headers["x-storyboard"], "12,12,144");
  assert.equal(result.headers["content-type"], "image/jpeg");
  assert.equal(result.body, "jpeg");
  assert.equal(requests.at(-1), base + "storyboard.jpg");
  type = "text/html";
  assert.equal((await server.inject(route)).statusCode, 404);
  meta.count = 145;
  assert.equal((await server.inject(route)).statusCode, 404);
  assert.equal(requests.at(-1), base + "thumbnails/meta");
  assert.equal(
    (await server.inject("/api/play/abcdef123456/storyboard.jpg")).statusCode,
    404,
  );
});

test("Sala pública reserva o controle apenas para o anfitrião e não expõe sua credencial", () => {
  const peer = () => ({
    readyState: 1,
    data: { role: "lobby" },
    send(raw) {
      this.last = JSON.parse(raw);
    },
  });
  const [host, guest, visitor, back] = Array.from({ length: 4 }, peer);
  const peers = [host, guest, visitor, back];
  const grace = liveGrace(() => room().announce());
  const room = () =>
    liveRoom(
      peers,
      (p) => p.data,
      (p, d) => (p.data = d),
      grace,
    );
  const send = (p, m) => room().message(p, JSON.stringify(m));
  const open = { type: "open", key: "kick/gaules", queue: ["M7lc1UVf-VE"] };
  send(host, open);
  send(guest, { type: "join", key: open.key });
  const { ticket, session } = host.data;
  assert.ok(ticket && session);
  assert.equal(guest.last.ticket, undefined);
  assert.equal(visitor.last.ticket, undefined);
  host.readyState = 3;
  room().disconnect(host);
  assert.ok(visitor.last.recovering);
  assert.equal(guest.data.role, "guest");
  assert.equal(visitor.last.queue, undefined);
  send(visitor, open);
  assert.equal(visitor.last.type, "error");
  send(visitor, { type: "resume", session, ticket: "outro" });
  assert.equal(visitor.data.role, "lobby");
  send(back, { type: "resume", session, ticket });
  assert.equal(back.data.role, "host");
  assert.deepEqual(back.data.queue, open.queue);
  assert.equal(guest.last.count, 2);
  assert.equal(guest.last.recovering, false);
  send(back, { type: "leave" });
  assert.equal(guest.data.role, "lobby");
  send(visitor, open);
  send(back, { type: "resume", ticket, session });
  assert.equal(back.data.role, "lobby");
  send(guest, { type: "join", key: open.key, session });
  assert.equal(guest.data.role, "lobby");
  grace.clear();
});
test("Falha de envio a uma aba não interrompe anúncios para as demais", () => {
  const a = {
      readyState: 1,
      send() {
        throw Error("fechando");
      },
    },
    b = {
      readyState: 1,
      send(raw) {
        this.last = JSON.parse(raw);
      },
    };
  liveRoom(
    [a, b],
    (p) => ({
      role: p === b ? "host" : "guest",
      key: "kick/gaules",
      queue: [],
    }),
    () => {},
  ).announce();
  assert.equal(b.last.role, "host");
  assert.equal(b.last.count, 2);
});

test("Anime reserva o controle após queda e libera ao encerrar", (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"] });
  let ended = 0;
  const guests = [
    {
      role: "guest",
      ws: {
        send: (s) =>
          assert.deepEqual(JSON.parse(s), { type: "count", count: 1 }),
        close: () => ended++,
      },
    },
  ];
  const grace = liveGrace(() => announceAnime(guests));
  const key = "cinecorp-" + crypto.randomUUID();
  const host = animeAccess([], "host", key, grace);
  animeLost(guests, host, 1006, grace);
  assert.equal(
    animeAccess(guests, "host", "cinecorp-" + crypto.randomUUID(), grace),
    null,
  );
  assert.equal(animeAccess([], "host", null, grace), null);
  t.mock.timers.tick(120000);
  assert.deepEqual(animeAccess(guests, "host", key, grace), host);
  t.mock.timers.tick(600001);
  assert.equal(ended, 0);
  animeLost(guests, host, 1006, grace);
  t.mock.timers.tick(600001);
  assert.equal(ended, 1);
  animeLost(guests, host, 1000, grace);
  assert.equal(ended, 2);
});

import { parseList, webMatches } from "./src/listParser.js";
test("Cópias compatíveis, rotas privadas e remoção na nova leitura", async () => {
  const media = (key, height, duration = 600000, digest = "abc") => ({
    ...mediaItem(key, "Jardim Teste (2015).mp4", height),
    md5Checksum: digest,
    videoMediaMetadata: { durationMillis: duration, height },
  });
  const files = [
    media("file_hidden_001", 1080),
    media("file_hidden_002", 720),
    media("file_hidden_003", 480, 601000, "def"),
    media("file_hidden_004", 360, 630000),
    media("file_hidden_005", 240, 0),
  ];
  const d = new Directory(
    { kv: memoryStore(), transactionSync: (fn) => fn() },
    {},
    () => reconcile(files),
  );
  const list = await (await d.respond("list")).json();
  assert.equal(list.length, 1);
  assert.equal(JSON.stringify(list).includes("file_hidden"), false);
  const versions = list[0].versions;
  assert.deepEqual(
    versions.map((v) => v.automatic),
    [true, true, false],
  );
  const key = versions[1].key;
  assert.equal(await (await d.respond(key)).json(), null);
  const copy = await (await d.respond("copy-" + key)).json();
  assert.equal(copy.file, files[1].id);
  const r = await stream(
    {},
    copy,
    undefined,
    "bytes=0-0",
    undefined,
    async (e, url, init) => {
      assert.ok(url.includes(files[1].id));
      assert.equal(init.headers.range, "bytes=0-0");
      return new Response("a", { status: 206 });
    },
  );
  assert.equal(await r.text(), "a");
  assert.equal(await d.respond("copy-invalid").then((r) => r.json()), null);
  const next = await reconcile([files[0]], d.load());
  assert.equal(next.rows[0].movie.versions, undefined);
  assert.equal(next.rows[0].alternatives, undefined);
});
test("Lista web rejeita credenciais, URLs arbitrárias e duplicações", () => {
  const { items, skipped } = parseList(
    '#EXTM3U\n#EXTINF:-1 group-title="Esportes",São Paulo\nhttps://youtu.be/12345678901\nhttps://www.youtube.com/watch?v=12345678901\nhttps://user:pass@kick.com/test\nhttp://localhost/test\nhttps://example.org/m.mp4\nhttps://twitch.tv/test',
  );
  assert.equal(skipped, 4);
  assert.equal(items.length, 2);
  assert.equal(webMatches(items, "esportes sao")[0].key, "12345678901");
  assert.throws(() => parseList("a".repeat(262145)));
});
test("Ranking semanal só cruza IDs TMDB do catálogo e respeita o cache", async () => {
  const db = memoryStore(),
    d = new Directory({ kv: db }, {});
  d.current = {
    checked: Date.now(),
    rows: [
      { movie: { id: "abcdef987654", extra: { tmdb: "42" }, enriched: true } },
    ],
  };
  db.put("attempt", Date.now());
  let calls = 0;
  d.meta.api = {
    source: "TMDB",
    weekly: async () => {
      calls++;
      return ["3", "42"];
    },
  };
  const jobs = [];
  const get = async () =>
    (await d.respond("list", null, (p) => jobs.push(p))).json();
  assert.equal((await get())[0].worldRank, undefined);
  await Promise.all(jobs);
  assert.equal((await get())[0].worldRank, 2);
  assert.equal(calls, 1);
  db.put("weekChart", { ids: ["42"], at: Date.now() - 86400001 });
  assert.equal((await get())[0].worldRank, undefined);
});

import {
  provider as movieProvider,
  daily as providerLimit,
} from "./providers.mjs";
test("Tendências respeitam a cota reservada ao processamento e excluem entradas adultas", async () => {
  const db = memoryStore();
  let count = 0;
  const api = movieProvider(db, { TMDB_TOKEN: "fixture" }, async (url) => {
    assert.equal(url.pathname, "/3/trending/movie/week");
    count++;
    return Response.json({
      results: [{ id: 123 }, { id: 456, adult: true }, { id: "invalid" }],
    });
  });
  assert.deepEqual(await api.weekly(), ["123"]);
  db.put("daily", { ...api.budget(), count: providerLimit - 20 });
  assert.deepEqual(await api.weekly(), []);
  assert.equal(count, 1);
});

test(
  "Salas de filmes usam entradas públicas revogáveis e convites privados",
  { timeout: 10000 },
  async (t) => {
    const server = await createApp(":memory:", {
      fetch: async () => {
        throw Error("offline");
      },
    });
    const base = await server.listen({ host: "127.0.0.1", port: 0 });
    const sockets = [];
    t.after(async () => {
      for (const s of sockets) s.close();
      await server.close();
    });
    const list = async () => (await server.inject("/api/film-rooms")).json();
    const join = async (key) => {
      const ws = new WebSocket(
        base.replace("http:", "ws:") + "/api/room/" + films[0].id + "/" + key,
      );
      await new Promise((resolve, reject) => {
        ws.onopen = resolve;
        ws.onerror = reject;
      });
      sockets.push(ws);
      return ws;
    };
    const wait = async (fn) => {
      for (let n = 0; n < 60; n++) {
        if (await fn()) return;
        await new Promise((r) => setTimeout(r, 20));
      }
      assert.fail("Estado esperado não chegou");
    };
    const invite = crypto.randomUUID(),
      host = await join(invite);
    const send = (ws, kind, value) =>
      ws.send(JSON.stringify({ action: { kind, value } }));
    assert.deepEqual(await list(), []);
    send(host, "public", true);
    await wait(async () => (await list()).length);
    const [entry] = await list();
    assert.deepEqual(Object.keys(entry).sort(), ["count", "key", "movie"]);
    assert(!JSON.stringify(entry).includes(invite));
    const guest = await join(entry.key);
    await wait(async () => (await list())[0]?.count === 2);
    send(guest, "public", false);
    await new Promise((r) => setTimeout(r, 300));
    assert.deepEqual(await list(), [{ ...entry, count: 2 }]);
    send(host, "public", false);
    await wait(async () => !(await list()).length);
    const stale = await join(entry.key);
    await wait(() => stale.readyState === 3);
    assert.equal(guest.readyState, 1);
    await join(invite);
    await new Promise((r) => setTimeout(r, 300));
    send(host, "public", true);
    await wait(async () => (await list())[0]?.count === 3);
    assert.notEqual((await list())[0].key, entry.key);
    await new Promise((r) => setTimeout(r, 300));
    send(host, "lock", true);
    await wait(async () => !(await list()).length);
  },
);

test(
  "Reconexão substitui a conexão antiga, preserva controle e relógio",
  { timeout: 5000 },
  async (t) => {
    const server = await createApp(":memory:", {
      fetch: async () => {
        throw Error("offline");
      },
    });
    const base = await server.listen({ host: "127.0.0.1", port: 0 });
    const url =
      base.replace("http:", "ws:") +
      "/api/room/" +
      films[0].id +
      "/" +
      crypto.randomUUID();
    const sockets = [];
    t.after(async () => {
      for (const ws of sockets) ws.close();
      await server.close();
    });
    async function join(token) {
      const ws = new WebSocket(url, "film." + token);
      sockets.push(ws);
      await new Promise((resolve, reject) => {
        ws.onmessage = (e) => {
          const m = JSON.parse(e.data);
          if (m.session) ws.info = m;
          if (Number.isFinite(m.time)) ws.clock = m;
          resolve();
        };
        ws.onerror = reject;
      });
      return ws;
    }
    const id = crypto.randomUUID(),
      a = await join(id);
    a.send(JSON.stringify({ time: 5905, paused: false }));
    const b = await join(crypto.randomUUID());
    const back = await join(id);
    assert.equal(back.info.count, 2);
    assert(back.info.host);
    assert.equal(back.info.session.members[0].id, a.info.session.members[0].id);
    assert(!JSON.stringify(back.info).includes(id));
    await new Promise((r) => setTimeout(r, 80));
    assert.equal(a.readyState, 3);
    assert(back.clock.time >= 5905);
    back.close(4002);
    await new Promise((r) => setTimeout(r, 80));
    assert(!b.info.host);
    assert(b.info.session.reconnecting);
    const again = await join(id);
    assert(again.info.host);
    assert.equal(again.info.count, 2);
    await new Promise((r) => setTimeout(r, 80));
    assert(!b.info.host);
    assert(again.clock.time >= 5905);
  },
);
test("Pausa do anfitrião atrasado usa a posição da sala sem rebobinar", () => {
  const peers = [0, 1].map(() => ({
    state: {},
    send(raw) {
      this.last = JSON.parse(raw);
    },
  }));
  const [a, b] = peers;
  const room = filmSession(
    peers,
    (p) => p.state,
    (p, s) => (p.state = s),
  );
  room.playback(a, { time: 5905, paused: false }, 0);
  room.playback(a, { time: 5906, paused: true, pauseRoom: true }, 3000);
  assert.equal(a.last.time, 5908);
  assert.equal(b.last.time, 5908);
  room.playback(a, { time: 5800, paused: true, jump: true }, 4000);
  assert.equal(b.last.time, 5800);
});
test("Uma aba suspensa não bloqueia a cena e retoma pelo relógio da sala", () => {
  const peers = [0, 1].map(() => ({
    state: {},
    send(raw) {
      this.last = JSON.parse(raw);
    },
  }));
  const [a, b] = peers;
  const room = filmSession(
    peers,
    (p) => p.state,
    (p, s) => (p.state = s),
  );
  room.playback(a, { prepare: true, time: 5905 }, 0);
  const id = a.last.prepare;
  room.ping(a, { filmPing: 1, sample: true }, 13000);
  assert.equal(a.state.gate.id, id);
  room.playback(a, { bufferedFor: id, ready: true }, 13500);
  assert.equal(a.last.lead, 500);
  room.ping(b, { filmPing: 2, sample: true }, 20000);
  assert.equal(b.last.time, 5911);
  assert.equal(b.last.paused, false);
  room.playback(b, { paused: true, time: 0 }, 21000);
  assert.equal(a.state.clock.time, 5905);
});
test("Reserva do controle expira sem perder o relógio e a sala fechada rejeita terceiros", () => {
  const ticket = "film." + crypto.randomUUID();
  const next = {
    state: filmDeparture(
      { ticket, locked: true, clock: { time: 5, paused: true, at: 0 } },
      {},
      4002,
    ),
    send(raw) {
      this.last = JSON.parse(raw);
    },
  };
  const args = [[next], (p) => p.state, (p, s) => (p.state = s)];
  const room = filmSession(...args);
  assert.equal(filmAdmission(...args, "film." + crypto.randomUUID()), null);
  room.playback(next, { time: 9, paused: true });
  assert.equal(next.state.clock.time, 5);
  room.ping(next, { filmPing: 1 }, next.state.returnHost.until + 1);
  assert(next.last.host);
  assert.equal(filmAdmission(...args, ticket), null);
  room.playback(next, { time: 9, paused: true });
  assert.equal(next.state.clock.time, 9);
});
import { filmAdmission, filmDeparture } from "./film-session.js";
import { filmLatency, filmCorrection } from "./src/filmSync.js";
import { filmTransit } from "./film-session.js";
test("Compensa 16 quadros por velocidade sem repetir a cena", () => {
  const video = { readyState: 4, currentTime: 20 - 16 / 30, duration: 100 };
  const packet = { time: 20, paused: false, transit: 0.04 };
  const correct = (elapsed = 3000) =>
    filmCorrection(video, packet, 0.06, elapsed);
  assert.deepEqual(correct(), { rate: 1.05 });
  video.currentTime = 20.8;
  assert.deepEqual(correct(), { rate: 0.95 });
  assert.equal(correct(500).seek, undefined);
  video.seeking = true;
  assert.deepEqual(correct(), { rate: 1 });
  video.seeking = false;
  video.currentTime = 19.9;
  assert.equal(correct().rate, 1.05);
  video.currentTime = 20.3;
  assert.equal(correct().rate, 0.95);
  video.currentTime = 20.08;
  assert.deepEqual(correct(), { rate: 1 });
  packet.paused = true;
  assert.deepEqual(correct(), { rate: 1, seek: 20 });
});
test("Latência da sala descarta picos e limita compensações inválidas", () => {
  const latency = filmLatency();
  for (const ms of [NaN, -1, 2000, 80, 360]) latency.sample(ms);
  assert.equal(latency.seconds, 0.04);
  for (const transit of [1, NaN, -1, "0.2"])
    assert.deepEqual(filmTransit({ transit }), {});
  assert.deepEqual(filmTransit({ transit: 0.06 }), { transit: 0.06 });
});

import { prepared } from "./src/filmSync.js";
test("Oppenheimer no Brave inicia com o primeiro quadro em 43 ms", () => {
  const video = {
    readyState: 4,
    currentTime: 0,
    duration: 10889.408,
    buffered: { length: 1, start: () => 0.043, end: () => 2.754 },
  };
  assert(prepared(video, 0));
  video.buffered.end = () => 1.51;
  assert(!prepared(video, 0));
  video.buffered.end = () => 3;
  video.buffered.start = () => 0.2;
  assert(!prepared(video, 0));
});
test("Só libera o play com o trecho da cena certa disponível", () => {
  const v = {
    readyState: 4,
    currentTime: 8,
    duration: 40,
    buffered: { length: 1, start: () => 7, end: () => 10 },
  };
  assert(prepared(v, 8));
  assert(!prepared(v, 11));
  v.seeking = true;
  assert(!prepared(v, 8));
  v.seeking = false;
  v.readyState = 2;
  assert(!prepared(v, 8));
  v.readyState = 4;
  v.buffered.end = () => 8.1;
  assert(!prepared(v, 8));
  v.duration = 8.1;
  assert(prepared(v, 8));
  v.duration = NaN;
  v.buffered.end = () => 10;
  assert(prepared(v, 8));
});
test("Início em grupo revalida presença, cancelamento e geração antes da largada", () => {
  const peer = () => ({
    state: { memberId: crypto.randomUUID() },
    send(raw) {
      this.last = JSON.parse(raw);
    },
  });
  const a = peer(),
    b = peer(),
    c = peer(),
    peers = [a, b];
  const room = filmSession(
    peers,
    (p) => p.state,
    (p, s) => (p.state = s),
  );
  const play = { prepare: true, time: 17 };
  room.playback(b, play);
  assert(!a.last);
  room.playback(a, play);
  const first = a.last.prepare;
  room.playback(b, { cancelStart: true });
  assert.equal(a.state.gate.id, first);
  room.playback(a, { cancelStart: true });
  assert(b.last.cancelStart);
  room.playback(a, play);
  const ack = { bufferedFor: a.last.prepare, ready: true };
  room.playback(a, { bufferedFor: first, ready: true });
  assert.equal(a.last.ready, 0);
  room.playback(a, ack);
  assert.equal(b.last.ready, 1);
  peers.push(c);
  room.roster(c);
  assert.equal(c.last.total, 3);
  room.playback(a, { ...ack, ready: false });
  assert.equal(b.last.ready, 0);
  room.playback(b, ack);
  room.playback(a, ack);
  assert.equal(b.last.lead, 0);
  room.playback(a, { time: 98, paused: false });
  assert.equal(b.last.time, 17);
  peers.pop();
  room.roster();
  assert.equal(a.last.lead, 500);
  assert.deepEqual(a.last, b.last);
  assert.equal(a.state.gate, null);
});
test("Entrada recupera a cena pausada ou projeta o relógio em andamento sem pausar a sala", () => {
  const a = {
      state: {},
      send() {
        assert.fail("não deve interromper o anfitrião");
      },
    },
    b = {
      state: {},
      send(raw) {
        this.last = JSON.parse(raw);
      },
    };
  const peers = [a],
    room = filmSession(
      peers,
      (p) => p.state,
      (p, s) => (p.state = s),
    );
  for (const paused of [true, false]) {
    room.playback(a, { time: 45, paused }, 1000);
    peers.push(b);
    room.roster(b, 1500);
    assert.deepEqual(b.last, { time: paused ? 45 : 45.5, paused });
    peers.pop();
  }
});

test("Exibe a cena depois de uma busca lenta antes de avançar de novo", () => {
  const video = { readyState: 1, currentTime: 12, duration: 7200 };
  const packet = { time: 19, paused: false };
  assert.equal(filmCorrection(video, packet, 0, 6000).seek, undefined);
  video.readyState = 4;
  assert.equal(filmCorrection(video, packet, 0, 30).seek, undefined);
  assert.equal(filmCorrection(video, packet, 0, 900).seek, undefined);
  assert.equal(filmCorrection(video, packet, 0, 15000).seek, 19);
  assert.equal(
    filmCorrection(video, { ...packet, paused: true }, 0, 30).seek,
    19,
  );
});

import { warmRoomVideo } from "./src/filmSync.js";
test("Sala pré-carrega sem trocar a mídia e aguarda o último plano", () => {
  for (const size of [1, 2]) {
    const peers = Array.from({ length: size }, () => ({
      state: {},
      send(raw) {
        this.last = JSON.parse(raw);
      },
    }));
    const room = filmSession(
      peers,
      (p) => p.state,
      (p, s) => (p.state = s),
    );
    for (const peer of peers) {
      const video = {
        hasAttribute: (key) => key in video,
        currentTime: 12,
        duration: 90,
        readyState: 3,
        buffered: { length: 1, start: () => 12.043, end: () => 14 },
      };
      assert(warmRoomVideo(video, "/filme"));
      assert.equal(video.preload, "auto");
      assert(!warmRoomVideo(video, "/outra"));
      assert.equal(video.src, "/filme");
      if (peer !== peers.at(-1)) delete video.cinePlanPending;
      peer.video = video;
    }
    room.playback(peers[0], { prepare: true, time: 12 });
    const bufferedFor = peers[0].last.prepare;
    for (const peer of peers)
      room.playback(peer, { bufferedFor, ready: prepared(peer.video, 12) });
    assert.equal(peers[0].last.lead, 0);
    assert.equal(peers[0].last.ready, size - 1);
    const last = peers.at(-1);
    delete last.video.cinePlanPending;
    room.playback(last, { bufferedFor, ready: prepared(last.video, 12) });
    for (const peer of peers) {
      assert.equal(peer.last.lead, 500);
      assert.equal(peer.last.time, 12);
    }
  }
});

test("Espectador sai e reentra com anfitrião aguardando ou reproduzindo mantendo sincronia", () => {
  const peer = (id) => ({
    state: { memberId: id, ticket: "film." + crypto.randomUUID() },
    sent: [],
    send(raw) {
      this.last = JSON.parse(raw);
      this.sent.push(this.last);
    },
  });
  const host = peer("host");
  const viewer1 = peer("viewer-1");
  const peers = [host, viewer1];
  const room = filmSession(
    peers,
    (p) => p.state,
    (p, s) => (p.state = s),
  );

  // 1. Ambos iniciam o filme juntos em t=10s (at=1000)
  room.playback(host, { time: 10, paused: false, transit: 0.04 }, 1000);
  assert.equal(viewer1.last.time, 10);
  assert.equal(viewer1.last.paused, false);

  // 2. Espectador sai e anfitrião continua reproduzindo/aguardando por 8.5s
  peers.pop();
  const viewer2 = peer("viewer-1");
  peers.push(viewer2);
  room.roster(viewer2, 9500);
  assert.equal(viewer2.last.paused, false);
  assert.equal(viewer2.last.time, 18.5);
  assert.equal(viewer2.last.transit, 0.04);

  // Verifica que a correção inicial do espectador que voltou atrasado (t=0) busca o ponto exato
  const lateVideo = { readyState: 4, currentTime: 0, duration: 7200 };
  const initialFix = filmCorrection(lateVideo, viewer2.last, 0.05, Infinity);
  assert.equal(initialFix.seek, 18.59);

  // 3. Anfitrião pausa em t=22s com pauseRoom (projeta relógio + transit = 22.04), espectador sai e reentra
  room.playback(host, { time: 22, paused: true, pauseRoom: true }, 13000);
  peers.pop();
  const viewer3 = peer("viewer-1");
  peers.push(viewer3);
  room.roster(viewer3, 20000);
  assert.equal(viewer3.last.paused, true);
  assert.equal(viewer3.last.time, 22.04);
  const pausedFix = filmCorrection(
    { readyState: 4, currentTime: 25, duration: 7200 },
    viewer3.last,
    0.05,
    0,
  );
  assert.deepEqual(pausedFix, { rate: 1, seek: 22.04 });

  // 4. Anfitrião retoma com salto deliberado para t=40s
  room.playback(host, { time: 40, paused: false, jump: true }, 21000);
  assert.equal(viewer3.last.time, 40);
  assert.equal(viewer3.last.jump, true);
  assert.deepEqual(
    filmCorrection(
      { readyState: 4, currentTime: 22, duration: 7200 },
      viewer3.last,
      0.05,
      100,
    ),
    { rate: 1, seek: 40.05 },
  );
});
