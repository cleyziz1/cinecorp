// Revisão estática das fichas do catálogo automático (CLAUDE-AUTO.md, item 1).
// Lê editorial/filmes.json, editorial/capas.json e src/films.json da cópia em
// QA_ROOT e lista lacunas, remakes/versões, trailers suspeitos e duplicados por
// ID. Não altera nenhuma ficha. Sem rede.
//
//   QA_ROOT=/caminho/da/exportacao node qa/catalogo-auto.audit.mjs
//
// Saída: qa/out/catalogo-auto.audit.json e um resumo no terminal.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(process.env.QA_ROOT || path.join(here, ".."));
const read = (f) => JSON.parse(fs.readFileSync(path.join(root, f), "utf8"));
const films = read("src/films.json");
const editorial = read("editorial/filmes.json");
const covers = read("editorial/capas.json");
const { enrich } = await import(pathToFileURL(path.join(root, "curated.mjs")));
const { Metadata } = await import(
  pathToFileURL(path.join(root, "metadata.mjs"))
);

const key = (s) =>
  String(s || "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/&/g, " e ")
    .replace(/[^\p{L}\d]+/gu, " ")
    .trim();
const yt = /^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/;
const byId = new Map(films.map((f) => [f.id, f]));
const ids = [
  ...new Set([
    ...films.map((f) => f.id),
    ...Object.keys(editorial),
    ...Object.keys(covers),
  ]),
];
// Nomes conhecidos de IDs que só existem no Drive (CLAUDE-CAPAS.md).
const driveOnly = {
  "3d29486ee7a9": "Instadocs - IA Rebelde",
  "98fb967f4b79": "Meu Nome é Eneas",
  "54e8e5e80835": "O Último Guerrilheiro",
  "3fab5bac119e": "Forjado na Guerra",
  "92a053b1dd93": "P D (Procurando Dory)",
  "589d83a21656": "Barbie: A Princesa e a Pop Star",
  "9f3458f2c302": "Barbie e as Sapatilhas Mágicas",
  eb614be8d74b: "Barbie e o Portal Secreto",
  f860acc3d2b6: "Barbie Butterfly: A Nova Aventura em Fairytopia",
};
const name = (id) => byId.get(id)?.title || driveOnly[id] || "?";

// Campos que metadata.mjs (needs) exige para considerar a ficha completa.
const required = [
  ["poster", (m) => m.poster],
  ["backdrop", (m) => m.backdrop],
  ["year", (m) => m.year],
  ["minutes", (m) => m.minutes],
  ["rating", (m) => m.rating],
  ["certificate", (m) => m.extra.certificate],
  ["originalTitle", (m) => m.originalTitle],
  ["overview", (m) => m.overview && m.overview !== "Sinopse em processamento."],
  ["genres", (m) => m.genres?.length],
  ["director", (m) => m.extra.director],
  ["trailer", (m) => m.extra.trailer],
  ["cast", (m) => m.extra.cast?.length],
];
const enriched = new Map(
  enrich(films.map((f) => ({ ...f }))).map((m) => [m.id, m]),
);

const gaps = [],
  versions = [],
  trailers = [],
  duplicates = [],
  coverage = [];

for (const id of ids) {
  const f = byId.get(id),
    e = editorial[id],
    c = covers[id];
  if (!f || !e)
    coverage.push({
      id,
      title: name(id),
      films: !!f,
      editorial: !!e,
      capas: !!c,
      note: !f
        ? "Fora de src/films.json (só no Drive/API). A ficha só vale se o ID do Drive for o mesmo."
        : "Sem ficha editorial.",
    });
  if (c) {
    for (const k of ["poster", "backdrop"])
      if (c[k] && !fs.existsSync(path.join(root, "public", c[k])))
        coverage.push({
          id,
          title: name(id),
          note: "Arquivo ausente: " + c[k],
        });
    if (!c.backdrop)
      gaps.push({
        id,
        title: name(id),
        missing: ["backdrop (capas.json)"],
        note: "Interface usa o pôster como fundo.",
      });
  }
  if (f) {
    const m = enriched.get(id);
    const missing = required.filter(([, ok]) => !ok(m)).map(([k]) => k);
    if (missing.length) gaps.push({ id, title: f.title, missing });
  }
  // Remakes e versões: a fonte aponta um ano diferente do catálogo, o artigo
  // é desambiguado por ano (há outro filme com o mesmo título) ou as notas
  // registram divergência de duração.
  const src = decodeURIComponent(e?.source || "");
  const srcYear = /\((\d{4})[_ ]film\)/.exec(src)?.[1];
  if (f && srcYear && srcYear !== String(f.year))
    versions.push({
      id,
      title: f.title,
      note: `Ano ${f.year} no catálogo, fonte de ${srcYear}.`,
    });
  else if (srcYear)
    versions.push({
      id,
      title: name(id),
      note: `Título com outra versão/remake (artigo desambiguado ${srcYear}). Busca automática depende de ano e duração corretos no Drive.`,
    });
  // Trailers
  if (e) {
    if (!e.trailer)
      trailers.push({ id, title: name(id), note: "Sem trailer editorial." });
    else if (!yt.test(e.trailer))
      trailers.push({
        id,
        title: name(id),
        note: "Link fora do padrão aceito pela interface: " + e.trailer,
      });
  }
}
// Mesmo trailer em mais de um ID.
const byTrailer = new Map();
for (const [id, e] of Object.entries(editorial))
  if (e.trailer)
    byTrailer.set(e.trailer, [...(byTrailer.get(e.trailer) || []), id]);
for (const [url, list] of byTrailer)
  if (list.length > 1)
    trailers.push({
      id: list.join(", "),
      title: list.map(name).join(" / "),
      note: "Mesmo trailer: " + url,
    });
// Mesma fonte para vários IDs (fichas copiadas de uma série).
const bySource = new Map();
for (const [id, e] of Object.entries(editorial))
  if (e.source) bySource.set(e.source, [...(bySource.get(e.source) || []), id]);
for (const [src, list] of bySource)
  if (list.length > 1)
    versions.push({
      id: list.join(", "),
      title: list.map(name).join(" / "),
      note:
        "Mesma fonte para vários filmes (elenco/ficha da série inteira): " +
        src,
    });
// Duplicados por título+ano e por título.
const seen = new Map();
for (const f of films) {
  const k = key(f.title) + "|" + f.year;
  if (seen.has(k))
    duplicates.push({
      id: seen.get(k) + ", " + f.id,
      title: f.title,
      note: "Mesmo título e ano.",
    });
  else seen.set(k, f.id);
}
const titles = new Map();
for (const f of films)
  titles.set(key(f.title), [...(titles.get(key(f.title)) || []), f]);
for (const [, list] of titles)
  if (list.length > 1)
    duplicates.push({
      id: list.map((f) => f.id).join(", "),
      title: list[0].title,
      note: "Mesmo título com anos " + list.map((f) => f.year).join("/"),
    });

// Como o painel classifica o acervo atual (rows simulando o Drive).
const db = new Map();
db.put = db.set;
const meta = new Metadata(db, {}, async () => {
  throw Error("offline");
});
const rows = films.map((m) => ({
  movie: { ...m },
  file: "qa-" + m.id,
  revision: "1",
}));
const report = meta.report(rows);
const blocking = {};
for (const p of report.pending) {
  const m = enriched.get(p.id);
  for (const [k, ok] of required)
    if (!ok(m)) blocking[k] = (blocking[k] || 0) + 1;
}
const result = {
  root,
  counts: {
    films: films.length,
    editorial: Object.keys(editorial).length,
    capas: Object.keys(covers).length,
    union: ids.length,
  },
  panel: {
    pending: report.pending.length,
    complete: films.length - report.pending.length,
    duplicates: report.duplicates,
    blocking,
  },
  coverage,
  gaps,
  versions,
  trailers,
  duplicates,
};
fs.mkdirSync(path.join(here, "out"), { recursive: true });
fs.writeFileSync(
  path.join(here, "out", "catalogo-auto.audit.json"),
  JSON.stringify(result, null, 2),
);
console.log(JSON.stringify(result.counts), JSON.stringify(result.panel));
for (const sec of ["coverage", "versions", "trailers", "duplicates"]) {
  console.log("\n## " + sec);
  for (const x of result[sec]) console.log(`${x.id} · ${x.title} · ${x.note}`);
}
console.log("\n## gaps");
for (const x of gaps)
  console.log(`${x.id} · ${x.title} · ${x.missing.join(", ")}`);
