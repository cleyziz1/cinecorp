import { findShows } from "./library.js";

// Contrato com a busca geral: kind separa séries de animes.
export function searchSeries(query) {
  if (!String(query ?? "").trim()) return [];
  return findShows(query).map(({ id, title, kind }) => ({ id, title, kind }));
}
