import { test } from "node:test";
import assert from "node:assert/strict";
import { searchSeries } from "../src/series/search.js";
import {
  library,
  locate,
  nextEpisode,
  previousEpisode,
} from "../src/series/library.js";
import { shows } from "../src/series/shows.js";
import { episodeFor, filterSeries, series, total } from "../src/freeAnime.js";
import {
  continueWatching,
  createStore,
  progressKey,
  record,
  setFavorite,
  setWatched,
} from "../src/series/progress.js";
import { activeMark, resolveMarks, setMark } from "../src/series/marks.js";
import { createSkipDb } from "../src/series/skipdb.js";
import { relayAnime } from "../anime-room.js";

const memory = (initial = {}) => {
  const rows = new Map(Object.entries(initial));
  return {
    rows,
    getItem: (k) => rows.get(k) ?? null,
    setItem: (k, v) => rows.set(k, v),
  };
};

test("Busca separa séries e animes pelo contrato combinado", () => {
  assert.deepEqual(searchSeries("os vampiros"), [
    { id: "les-vampires", title: "Os Vampiros", kind: "series" },
  ]);
  assert.equal(searchSeries("SAINT SEIYA")[0].kind, "anime");
  assert.deepEqual(
    searchSeries("pokemon gerações").map((s) => s.title),
    ["Pokémon Gerações"],
  );
  for (const q of ["", "  ", null, undefined, "inexistente xyz"])
    assert.deepEqual(searchSeries(q), []);
});
test("Catálogo reaproveita os animes sem repetir nem misturar episódios", () => {
  const ids = library.flatMap((s) =>
    s.seasons.flatMap((x) => x.episodes.map((e) => e.id)),
  );
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(ids.length, total + shows.reduce((n, s) => n + s.ids.length, 0));
  assert.equal(new Set(library.map((s) => s.id)).size, library.length);
  assert.ok(!series.some((s) => s.kind === "series"));
  assert.deepEqual(filterSeries("vampires", ""), []);
  const kamisama = library.find((s) => s.title === "Kamisama Hajimemashita");
  assert.deepEqual(
    kamisama.seasons.map((s) => s.label),
    ["Temporada 1", "Temporada 2"],
  );
});
test("Próximo e anterior respeitam o fim da temporada", () => {
  const kamisama = library.find((s) => s.title === "Kamisama Hajimemashita");
  const [one, two] = kamisama.seasons;
  assert.deepEqual(nextEpisode(one.episodes[0].id), {
    id: one.episodes[1].id,
    sameSeason: true,
  });
  assert.deepEqual(nextEpisode(one.episodes.at(-1).id), {
    id: two.episodes[0].id,
    sameSeason: false,
  });
  assert.equal(nextEpisode(two.episodes.at(-1).id), null);
  assert.equal(previousEpisode(one.episodes[0].id), null);
  assert.equal(nextEpisode("desconhecido"), null);
});
test("Episódios de séries cabem no relógio e no convite existentes", () => {
  for (const show of shows)
    for (const id of show.ids) {
      const episode = episodeFor(id);
      assert.equal(episode.kind, "classic");
      assert.match(episode.embed, /^https:\/\/upload\.wikimedia\.org\//);
      const sent = [];
      const ws = {},
        other = { send: (m) => sent.push(JSON.parse(m)) };
      relayAnime(
        [
          { ws, role: "host" },
          { ws: other, role: "guest" },
        ],
        ws,
        JSON.stringify({
          type: "clock",
          video: id,
          time: 4,
          playing: true,
          rate: 1,
        }),
      );
      assert.equal(sent[0].video, id);
    }
  assert.equal(episodeFor("desconheci1"), null);
});

test("Progresso é versionado e isolado por perfil", () => {
  const storage = memory();
  const a = createStore(7, storage),
    b = createStore(8, storage),
    guest = createStore(undefined, storage);
  record(a, "vampires-01", { position: 120, duration: 1800 });
  setFavorite(a, "les-vampires", true);
  assert.equal(a.get().episodes["vampires-01"].position, 120);
  assert.deepEqual(b.get().episodes, {});
  b.reload();
  assert.deepEqual(b.get().favorites, {});
  assert.deepEqual(guest.get().episodes, {});
  assert.notEqual(progressKey("guest"), progressKey("user.guest"));
  assert.equal(progressKey(null), progressKey("guest"));
  assert.equal(JSON.parse(storage.rows.get(a.key)).version, 1);
  assert.equal(
    createStore("7", storage).get().favorites["les-vampires"] > 0,
    true,
  );
});
test("Duas abas do mesmo perfil não apagam o progresso uma da outra", () => {
  const storage = memory();
  const a = createStore(1, storage),
    b = createStore(1, storage);
  record(a, "vampires-01", { position: 50, duration: 1800 });
  record(b, "vampires-02", { position: 60, duration: 700 });
  assert.deepEqual(Object.keys(b.get().episodes).sort(), [
    "vampires-01",
    "vampires-02",
  ]);
});
test("Dados corrompidos, versão futura e armazenamento bloqueado", () => {
  const key = progressKey(1);
  assert.deepEqual(createStore(1, memory({ [key]: "{" })).get().episodes, {});
  const mixed = createStore(
    1,
    memory({
      [key]: JSON.stringify({
        version: 1,
        episodes: {
          ok: { position: 5, duration: 50 },
          ruim: { position: "5", duration: 50 },
          "<b>": { position: 5, duration: 50 },
        },
      }),
    }),
  );
  assert.deepEqual(Object.keys(mixed.get().episodes), ["ok"]);
  const future = JSON.stringify({ version: 9, tudo: true });
  const storage = memory({ [key]: future });
  const newer = createStore(1, storage);
  record(newer, "vampires-01", { position: 50, duration: 1800 });
  assert.equal(newer.issue(), "version");
  assert.equal(storage.rows.get(key), future);
  assert.equal(newer.get().episodes["vampires-01"].position, 50);
  const blocked = createStore(1, {
    getItem() {
      throw Error("SecurityError");
    },
    setItem() {
      throw Error("SecurityError");
    },
  });
  record(blocked, "vampires-01", { position: 50, duration: 1800 });
  record(blocked, "vampires-02", { position: 50, duration: 1800 });
  assert.equal(blocked.issue(), "storage");
  assert.equal(Object.keys(blocked.get().episodes).length, 2);
});
test("Concluir, rever e continuar assistindo", () => {
  const store = createStore(1, memory());
  const list = () => continueWatching(store.get(), locate, nextEpisode);
  record(store, "vampires-01", { position: 1, duration: 1800 });
  assert.equal(list().length, 0);
  record(store, "vampires-01", { position: 900, duration: 1800 });
  assert.deepEqual([list()[0].id, list()[0].resume], ["vampires-01", true]);
  record(store, "vampires-01", { position: 1795, duration: 1800 });
  assert.equal(store.get().episodes["vampires-01"].done, true);
  assert.deepEqual([list()[0].id, list()[0].resume], ["vampires-02", false]);
  record(store, "vampires-01", { position: 300, duration: 1800 });
  assert.equal(store.get().episodes["vampires-01"].done, true);
  assert.equal(list()[0].id, "vampires-01");
  setWatched(store, "vampires-01", false);
  assert.equal(list().length, 0);
  setWatched(store, "vampires-10", true);
  assert.equal(list().length, 0);
  record(store, "vampires-03", { position: NaN, duration: 1800 });
  assert.equal(store.get().episodes["vampires-03"], undefined);
});

test("Marcações manuais validam intervalo e edição", () => {
  const store = createStore(1, memory());
  const set = (...a) => setMark(store, "vampires-01", ...a);
  assert.match(set("introEnd", 40, 600), /início/);
  assert.equal(set("introStart", 10, 600), "");
  assert.match(set("introEnd", 12, 600), /5 segundos/);
  assert.match(set("introEnd", 400, 600), /5 minutos/);
  assert.equal(set("introEnd", 70, 600), "");
  assert.match(set("credits", 100, 600), /segunda metade/);
  assert.equal(set("credits", 560, 600), "");
  assert.match(set("credits", undefined, undefined), /play/);
  const manual = store.get().marks["vampires-01"];
  assert.deepEqual(resolveMarks(manual, null, 600).intro, {
    start: 10,
    end: 70,
    source: "manual",
  });
  assert.deepEqual(resolveMarks(manual, null, 640), {
    intro: null,
    credits: null,
  });
  // Marcar em outra edição descarta os pontos da anterior.
  set("introStart", 5, 900);
  assert.deepEqual(store.get().marks["vampires-01"], {
    duration: 900,
    introStart: 5,
  });
});
test("Marcação manual vence a automática campo a campo", () => {
  const automatic = {
    duration: 600,
    source: "SkipDB",
    intro: { start: 0, end: 60 },
    credits: { start: 550, end: 590 },
  };
  const manual = { duration: 600, introStart: 10, introEnd: 70 };
  const marks = resolveMarks(manual, automatic, 600);
  assert.equal(marks.intro.source, "manual");
  assert.equal(marks.credits.source, "SkipDB");
  assert.equal(activeMark(marks, 30).end, 70);
  assert.equal(activeMark(marks, 69.5), null);
  assert.equal(activeMark(marks, 560).type, "credits");
  assert.equal(activeMark(marks, 200), null);
  assert.equal(resolveMarks(null, automatic, 610).intro, null);
  const late = { ...automatic, intro: { start: 400, end: 460 } };
  assert.equal(resolveMarks(null, late, 600).intro, null);
});

const identity = { imdb: "tt0006206", season: 1, episode: 1, duration: 600 };
const row = (start_ms, end_ms, extra) => ({
  start_ms,
  end_ms,
  match: "exact",
  adjusted: false,
  offset_ms: 0,
  confidence: 0.93,
  ...extra,
});
const answer = (segments, extra) => ({
  imdb_id: "tt0006206",
  season: 1,
  episode: 1,
  segments: {
    intro: null,
    recap: null,
    outro: null,
    preview: null,
    ...segments,
  },
  ...extra,
});
const fake = (body, status = 200, headers = {}) => {
  const calls = [];
  const request = async (url, init) => {
    calls.push({ url: new URL(url), init });
    return new Response(JSON.stringify(body), { status, headers });
  };
  return { calls, request };
};
test("SkipDB simulado: consulta, conversão e cache sem chave", async () => {
  const api = fake(
    answer({ intro: row(1000, 61000), outro: row(550000, 590000) }),
  );
  const source = createSkipDb(api);
  const found = await source.lookup(identity, 600.4);
  assert.deepEqual(found.intro, { start: 1, end: 61 });
  assert.deepEqual(found.credits, { start: 550, end: 590 });
  await source.lookup(identity, 600.4);
  assert.equal(api.calls.length, 1);
  const { url, init } = api.calls[0];
  assert.equal(url.origin + url.pathname, "https://api.skipdb.tv/api/segments");
  assert.equal(url.searchParams.get("duration"), "600");
  assert.equal(init.credentials, "omit");
  assert.equal(init.headers, undefined);
});
test("SkipDB simulado: trechos incertos ou de outro episódio são recusados", async () => {
  for (const body of [
    answer({ intro: row(1000, 61000, { match: "out-of-range" }) }),
    answer({ intro: row(1000, 61000, { match: "shifted" }) }),
    answer({ intro: row(1000, 61000, { match: "agnostic" }) }),
    answer({ intro: row(1000, 61000, { confidence: 0.6 }) }),
    answer({ intro: row(1000, 61000, { confidence: undefined }) }),
    answer({ intro: row(1000, 61000, { adjusted: true }) }),
    answer({ intro: row(61000, 1000) }),
    answer({ intro: row(1000, 61000) }, { episode: 2 }),
    answer({ intro: row(1000, 61000) }, { imdb_id: "tt0000001" }),
    {},
    null,
  ])
    assert.equal(await createSkipDb(fake(body)).lookup(identity, 600), null);
  const api = fake(answer({ intro: row(1000, 61000) }));
  const source = createSkipDb(api);
  // Edição com outra duração ou sem identidade nem chega ao provedor.
  assert.equal(await source.lookup(identity, 640), null);
  assert.equal(await source.lookup(null, 600), null);
  assert.equal(await source.lookup({ ...identity, imdb: "x" }, 600), null);
  assert.equal(api.calls.length, 0);
});
test("SkipDB simulado: limite, pausa após 429 e rede indisponível", async () => {
  let time = 0;
  const limited = fake({}, 429, { "retry-after": "120" });
  const source = createSkipDb({ ...limited, now: () => time });
  await source.lookup(identity, 600);
  time = 119000;
  await source.lookup(identity, 600);
  assert.equal(limited.calls.length, 1);
  time = 121000;
  await source.lookup(identity, 600);
  assert.equal(limited.calls.length, 2);
  const many = fake(answer({}));
  const busy = createSkipDb({ ...many, now: () => 0 });
  for (let i = 1; i <= 40; i++)
    await busy.lookup({ ...identity, episode: i }, 600);
  assert.equal(many.calls.length, 30);
  const broken = createSkipDb({
    request: async () => {
      throw Error("offline");
    },
  });
  assert.equal(await broken.lookup(identity, 600), null);
});
