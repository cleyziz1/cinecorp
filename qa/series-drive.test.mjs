import test from "node:test";
import assert from "node:assert/strict";
import { episodeNumber, seasonNumber, scanSeries } from "../series-drive.mjs";
import { Directory, stream } from "../reader.mjs";

const env = { CINECORP_READER: JSON.stringify({ folder: "root" }), TMDB_TOKEN: "synthetic" };
const folder = (id, name) => ({ id, name, mimeType: "application/vnd.google-apps.folder" });
const file = (id, name, mimeType = "video/mp4") => ({ id, name, size: 1024, mimeType });
const tree = {
  root: [folder("series-root", "Séries"), folder("animes-root", "Animes")],
  "series-root": [folder("show-folder", "Horizonte (2020)")],
  "show-folder": [
    folder("season-one", "1ª Temporada"), folder("season-two", "Season 02"),
    file("episode-003", "Horizonte.S03E10.mp4"),
    file("episode-004", "3x02.mkv"), file("special-000","S00E01.mp4"),
    file("poster-file", "capa.jpg", "image/jpeg"),
    file("still-file1", "S02E01.webp", "image/webp"),
    file("trailer-001", "Trailer.mp4"),
  ],
  "season-one": [
    file("episode-001","01 - Primeiro.720p.mp4"),
    file("duplicate-1","01 - Primeiro.1080p.mp4"),
    file("subtitle-01","01.pt-BR.srt","text/plain"),
  ],
  "season-two": [
    folder("subfolder-1", "Disco A"), file("subtitle-02","01.pt-BR.srt","text/plain"),
    { ...file("blocked-000","E02.mp4"), capabilities: { canDownload: false } },
  ],
  "subfolder-1": [file("episode-002","E01.mp4")],
};
const list = async (_,id) => structuredClone(tree[id]);
const calls = [];
async function request(url) {
  calls.push(url);
  if (url.includes("/search/tv")) return Response.json({ results: [
    { id: 1, name: "Horizonte", first_air_date: "2010-01-01" },
    { id: 2, name: "Horizonte", first_air_date: "2020-07-01", overview: "História", poster_path: "/remote.jpg" },
  ] });
  return Response.json({ episodes: [
    { episode_number: 1, name: "O início", overview: "Uma nova pista.", runtime: 41, air_date: "2020-07-02", still_path: "/scene.jpg" },
  ] });
}

test("Reconhece temporadas e códigos de episódios sem confundir 1080p", () => {
  for (const label of ["Temporada 02","2ª Temporada","S02","T2","Season 2","02"])
    assert.equal(seasonNumber(label), 2);
  for (const name of ["S02E05.mkv","Show.T02.EP05.mkv","02x05.mp4","05 - Título.mkv","Episódio 5.mp4"]) {
    const info = episodeNumber(name,2);
    assert.deepEqual([info.season, info.episode],[2,5]);
  }
  assert.equal(episodeNumber("Horizonte.1080p.mkv").episode,null);
});

test("Organiza pastas e episódios soltos, enriquece metadados, separa legendas e mantém IDs", async () => {
  const data = await scanSeries(env,list,{},request);
  assert.equal(data.shows.length,1);
  const [show] = data.shows;
  assert.equal(show.title,"Horizonte");
  assert.deepEqual(show.seasons,[0,1,2,3]);
  assert.deepEqual(show.episodes.map(e=>[e.season,e.episode]),[[0,1],[1,1],[2,1],[3,2],[3,10]]);
  const [,a,b] = show.episodes;
  assert.equal(a.title,"O início");
  assert.equal(a.overview,"Uma nova pista.");
  assert.equal(a.minutes,41);
  assert.equal(a.date,"2020-07-02");
  assert.match(a.still,/scene.jpg$/);
  assert.match(b.still,/^\/api\/series-cover\//);
  assert.equal(data.covers[b.still.split("/").pop()],"still-file1");
  assert.match(show.poster,/^\/api\/series-cover\//);
  assert.equal(data.rows[a.id].file,"duplicate-1");
  assert.equal(data.rows[a.id].subtitles[0].id,"subtitle-01");
  assert.equal(data.rows[b.id].subtitles[0].id,"subtitle-02");
  assert.ok(calls.some(url=>url.includes("/tv/2/season/1")));
  assert.doesNotMatch(JSON.stringify(data.shows), /show-folder|subtitle-02|episode-002|still-file1|synthetic/);
  const count = calls.length;
  const next = await scanSeries(env,list,data.metadata,request);
  assert.equal(calls.length,count);
  assert.equal(next.shows[0].episodes[1].id,a.id);
  assert.equal((await stream(env,data.rows[a.id],"subtitle/subtitle-02")).status,404);
  const res = await stream(env,data.rows[b.id],undefined,"bytes=0-2",null,async (_,url,{headers})=>{
    assert.ok(url.includes("episode-002"));
    assert.equal(headers.range,"bytes=0-2");
    return new Response("abc",{status:206,headers:{"content-range":"bytes 0-2/100"}});
  });
  assert.equal(res.status,206);
  assert.equal(await res.text(),"abc");
});

test("Sem pasta ou sem metadados, nunca importa programas antigos ou animes", async () => {
  const empty = await scanSeries(env,async () => [folder("animes-root","Animes")]);
  assert.deepEqual(empty.shows,[]);
  const data = await scanSeries(env,list,{},async()=>{throw Error("offline")});
  assert.equal(data.shows[0].episodes[1].title,"Primeiro");
  assert.equal(data.shows[0].episodes[1].overview,"");
  assert.equal(data.shows[0].episodes.length,5);
});

test("Índice conserva o último catálogo após falha e só serve capas indexadas", async () => {
  const data = await scanSeries(env,list,{},request);
  const storage = {kv:new Map(),transactionSync:fn=>fn()};
  const dir = new Directory(storage,{ CINECORP_READER: "invalid" });
  dir.seriesCache = {...data,checked:1};
  const result = await (await dir.respond("series")).json();
  assert.equal(result.shows.length,1);
  assert.ok(result.issues.length);
  assert.equal(result.rows,undefined);
  const hash = data.shows[0].poster.split("/").pop();
  assert.equal((await (await dir.respond("seriesCover:"+hash)).json()).file,"poster-file");
  assert.equal((await (await dir.respond("seriesCover:ffffffffffff")).json()).file,null);
  const ep = data.shows[0].episodes[1];
  assert.equal((await (await dir.respond(ep.id)).json()).file,"duplicate-1");
});

test("Desempata múltiplas séries com o mesmo nome e atualiza cache antigo sem capa", async () => {
  const showTree = {
    root: tree.root,
    "series-root": [folder("series-loki", "Loki - Todas as temporadas")],
    "series-loki": [folder("season-one", "Temporada 1")],
    "season-one": [file("loki-episode-01", "Loki - S01E01 - Glorioso Propósito.mp4")],
  };
  const staleMeta = {
    // Sem v / sem capa (simula cache antigo que falhou por ambiguidade)
  };
  const data = await scanSeries(env, async (_, id) => structuredClone(showTree[id]), staleMeta, async (url) => {
    if (url.includes("/search/tv")) {
      return Response.json({
        results: [
          { id: 100, name: "Loki", first_air_date: "2010-01-01", vote_count: 2, popularity: 1.2 },
          { id: 84958, name: "Loki", first_air_date: "2021-06-09", poster_path: "/loki-poster.jpg", backdrop_path: "/loki-bg.jpg", overview: "Deus da Trapaça.", vote_count: 12000, popularity: 90, vote_average: 8.2 },
        ],
      });
    }
    return Response.json({
      episodes: [
        { episode_number: 1, name: "Glorioso Propósito", overview: "Sinopse ep 1.", runtime: 51, air_date: "2021-06-09", still_path: "/loki-ep1.jpg" },
      ],
    });
  });
  const [show] = data.shows;
  assert.equal(show.poster, "https://image.tmdb.org/t/p/w500/loki-poster.jpg");
  assert.equal(show.backdrop, "https://image.tmdb.org/t/p/w1280/loki-bg.jpg");
  assert.equal(show.year, "2021");
  assert.equal(show.rating, "8.2");
  assert.equal(show.episodes[0].still, "https://image.tmdb.org/t/p/w780/loki-ep1.jpg");
  assert.equal(show.episodes[0].overview, "Sinopse ep 1.");
});

test("Pasta Todas as temporadas com outra pasta de mesmo título mostra apenas os arquivos enviados", async () => {
  const nested = {
    root: tree.root,
    "series-root": [folder("series-loki", "Loki - Todas as temporadas")],
    "series-loki": [folder("nested-loki", "Loki")],
    "nested-loki": [folder("first-season", "Temporada 1"), folder("next-season", "Temporada 2")],
    "first-season": [file("loki-first-01", "Loki - S01E01 - Glorioso Propósito.mp4")],
    "next-season": Array.from({length: 6}, (_,i) => file("loki-next-0"+(i+1), "Loki - S02E0"+(i+1)+" - Título.mp4")),
  };
  const searches = [];
  const data = await scanSeries(env, async (_,id) => structuredClone(nested[id]), {}, async url => {
    if (url.includes("/search/tv")) {
      searches.push(new URL(url).searchParams.get("query"));
      return Response.json({results: [{id: 5, name:"Loki", first_air_date:"2021-01-01"}]});
    }
    return Response.json({episodes:[]});
  });
  assert.deepEqual(searches, ["Loki"]);
  assert.deepEqual(data.shows.map(s => s.title), ["Loki"]);
  assert.deepEqual(data.shows[0].episodes.map(e => [e.season,e.episode]), [[1,1],[2,1],[2,2],[2,3],[2,4],[2,5],[2,6]]);
});
