// Relatório sem sobrescrever as fichas revisadas ou os IDs de biblioteca.
const response = await fetch(
  "https://cinecorp.cz-santosf.workers.dev/api/catalog",
  { redirect: "error", signal: AbortSignal.timeout(15000) },
);
if (!response.ok) throw Error("Não foi possível obter o catálogo do CineCorp.");
const films = await response.json();
if (!Array.isArray(films) || !films.length)
  throw Error("Catálogo indisponível");
console.table(
  films.map(({ title, year, qualityHeight }) => ({
    title,
    year,
    qualityHeight,
  })),
);
