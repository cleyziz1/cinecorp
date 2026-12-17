import { animeSource } from "./anime.js";
import { showEpisode } from "./series/shows.js";
import catalog from "./freeAnime.json" with { type: "json" };
export const series = catalog;
export const total = series.reduce((n, s) => n + s.ids.length, 0);
const normalize = (s) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
export function filterSeries(query, language) {
  const words = normalize(query).split(" ");
  return series.filter((s) => {
    const search = normalize([s.title, s.alias, s.channel].join(" "));
    return (
      (!language || language === s.language) &&
      words.every((w) => search.includes(w))
    );
  });
}
export function episodeFor(id) {
  const show = series.find((s) => s.ids.includes(id));
  // Convites de séries usam a mesma sala. A lista de animes não as inclui.
  if (!show) return showEpisode(id);
  const index = show.ids.indexOf(id);
  return {
    ...animeSource("https://youtu.be/" + id),
    title: show.title + " · Episódio " + (index + 1),
    show,
    index,
    id,
  };
}
