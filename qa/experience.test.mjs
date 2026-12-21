import { test } from "node:test";
import { enrich } from "../curated.mjs";
import assert from "node:assert/strict";
import {
  resumeProgress,
  continueWatching,
  episodeChoice,
  reader,
  cachedFilms,
  saveFilms,
  newEpisodes,
  diagnostics,
} from "../src/catalogSession.js";

test("Retomada ignora duração inválida e limita a posição ao vídeo", () => {
  for (const duration of [0, -1, undefined, null, NaN, Infinity]) {
    assert.equal(resumeProgress({ duration, position: 10 }), null);
  }
  assert.equal(resumeProgress(), null);
  assert.equal(resumeProgress({ duration: 60, position: NaN }), null);
  assert.deepEqual(resumeProgress({ duration: 90, position: 120 }), {
    duration: 90,
    value: 90,
    minutes: 0,
  });
  assert.deepEqual(resumeProgress({ duration: 90, position: -1 }), {
    duration: 90,
    value: 0,
    minutes: 2,
  });
  assert.deepEqual(resumeProgress({ duration: 90, position: 35 }), {
    duration: 90,
    value: 35,
    minutes: 1,
  });
});

for (const [route, key] of [
  ["series", "shows"],
  ["animes", "animes"],
]) {
  test(
    route + " mantém o índice com obras vazias e rejeita episódios sem ID",
    async (t) => {
      const empty = {
        id: "empty",
        title: "A caminho",
        seasons: [],
        episodes: [],
      };
      const available = {
        id: "ready",
        title: "Com episódios",
        seasons: [1],
        episodes: [{ id: "ep" }],
      };
      const data = { [key]: [empty, available] };
      t.mock.method(globalThis, "fetch", async () => Response.json(data));
      const read = reader();
      assert.deepEqual(await read(route), data);
      for (const bad of [null, {}, [{}], [null], [{ id: "" }]]) {
        empty.episodes = bad;
        await assert.rejects(read(route, true), /Índice inválido/);
      }
      assert.equal((await read(route))[key][1].episodes[0].id, "ep");
    },
  );
}

test("Retomada intercala filmes e episódios, mantém o último de cada série e respeita ocultos", () => {
  const items = [
    { id: "filme", stamp: 2 },
    { id: "ep1", seriesId: "a", stamp: 3 },
    { id: "ep2", seriesId: "a", stamp: 5 },
    { id: "ep3", animeId: "a", stamp: 4 },
    { id: "x", hide: true, stamp: 8 },
  ];
  assert.deepEqual(
    continueWatching(items, (m) => ({ ...m, resume: true })).map((m) => m.id),
    ["ep2", "ep3", "filme"],
  );
  assert.equal(continueWatching(items, () => ({})).length, 0);
});
test("A temporada selecionada prioriza retomada, depois o primeiro pendente", () => {
  const list = [{ id: 1, done: true }, { id: 2 }, { id: 3, resume: true }];
  assert.equal(episodeChoice(list, (m) => m).id, 3);
  assert.equal(episodeChoice(list.slice(0, 2), (m) => m).id, 2);
  assert.equal(episodeChoice([list[0]], (m) => m).id, 1);
});
test("Novidades usam IDs e ignoram a ordem e a primeira visita", () => {
  const show = { episodes: [{ id: "c" }, { id: "b" }, { id: "a" }] };
  assert.equal(newEpisodes(show), 0);
  assert.equal(newEpisodes(show, ["b", "a"]), 1);
  assert.equal(newEpisodes(show, ["a", "b", "c"]), 0);
});
test("Painel separa falha de mídia de metadados pendentes", () => {
  assert.deepEqual(
    diagnostics({ poster: "ok", rating: 7, audioCheck: "pt" }),
    [],
  );
  assert.deepEqual(diagnostics({ audioCheck: "missing" }, { failures: 1 }), [
    "Sem capa",
    "Sem nota",
    "Sem faixa de áudio",
    "1 falha(s)",
  ]);
});
test("Cache da aba descarta dados expirados, inválidos ou indisponíveis", (t) => {
  const old = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
  t.after(() => {
    if (old) Object.defineProperty(globalThis, "sessionStorage", old);
    else delete globalThis.sessionStorage;
  });
  let body;
  Object.defineProperty(globalThis, "sessionStorage", {
    configurable: true,
    value: {
      setItem: (_, s) => {
        body = s;
      },
      getItem: () => body,
    },
  });
  const valid = (x) => !!x.id;
  saveFilms([{ id: 1 }]);
  assert.deepEqual(cachedFilms(valid), [{ id: 1 }]);
  assert.equal(cachedFilms(valid, Date.now() + 21600000), null);
  saveFilms([{}]);
  assert.equal(cachedFilms(valid), null);
  body = "error";
  assert.equal(cachedFilms(valid), null);
});
test("Consultas simultâneas são unificadas e erros não travam a atualização manual", async (t) => {
  let n = 0;
  t.mock.method(globalThis, "fetch", async () => {
    n++;
    return n === 2
      ? new Response("", { status: 503 })
      : Response.json({ shows: [] });
  });
  const read = reader();
  const one = read("series");
  assert.equal(read("series"), one);
  await one;
  await read("series");
  assert.equal(n, 1);
  await assert.rejects(read("series", true));
  await read("series", true);
  assert.equal(n, 3);
});
test("Índices vazios de filmes ou episódios malformados não substituem dados bons", async (t) => {
  t.mock.method(globalThis, "fetch", async (path) =>
    Response.json(
      path.endsWith("catalog") ? [] : { shows: [{ title: "Sem id" }] },
    ),
  );
  const read = reader();
  await assert.rejects(read("catalog"));
  await assert.rejects(read("series"));
});

test("Nota de 1917 só completa a edição confirmada e preserva a do servidor", () => {
  const m = {
    id: "13310885f126",
    title: "1917",
    year: "2019",
    minutes: 119,
    poster: "capa",
    enriched: true,
  };
  assert.equal(enrich([m])[0].rating, "8.2");
  assert.equal(enrich([{ ...m, rating: "8.3" }])[0].rating, "8.3");
  assert.equal(enrich([{ ...m, year: "2021" }])[0].rating, undefined);
});
test("Edição administrativa prevalece sobre resposta atrasada", async (t) => {
  let finish;
  t.mock.method(
    globalThis,
    "fetch",
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const read = reader();
  const pending = read("catalog");
  const fresh = [{ id: "new" }];
  read.replace("catalog", fresh);
  finish(Response.json([{ id: "old" }]));
  assert.deepEqual(await pending, fresh);
  assert.deepEqual(await read("catalog"), fresh);
});
