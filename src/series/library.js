import { series } from "../freeAnime.js";
import { shows } from "./shows.js";

const clean = (value) =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

// Só são agrupadas continuações que o próprio título do catálogo identifica.
// Nas demais, o número de temporadas não é informado pela fonte.
const sequels = new Map([
  ["Kamisama Hajimemashita 2", "Kamisama Hajimemashita"],
]);

function season(show, label) {
  return {
    id: show.ids[0],
    label,
    language: show.language,
    episodes: show.ids.map((id, i) => ({
      id,
      number: i + 1,
      title: show.episodes?.[i].title || "",
      duration: show.episodes?.[i].duration || 0,
      image:
        show.episodes?.[i].image ||
        "https://i.ytimg.com/vi/" + id + "/mqdefault.jpg",
      license: show.episodes?.[i].license || "",
      external: show.episodes?.[i].external || null,
    })),
  };
}
function entry(show, kind, id, label) {
  return {
    id,
    kind,
    title: show.title,
    alias: show.alias || "",
    genre: show.genre || "Anime",
    year: show.year || "",
    credit: show.credit || "",
    source: show.channel,
    overview: show.overview || "",
    seasons: [season(show, label)],
  };
}
function build() {
  const list = shows.map((s) => entry(s, "series", s.id, "Episódios"));
  const animes = new Map();
  for (const show of series) {
    const parent = animes.get(sequels.get(show.title));
    if (parent) {
      parent.seasons[0].label = "Temporada 1";
      parent.seasons.push(
        season(show, "Temporada " + (parent.seasons.length + 1)),
      );
      parent.alias += " " + show.title + " " + (show.alias || "");
    } else
      animes.set(
        show.title,
        entry(show, "anime", "anime-" + show.ids[0], "Episódios"),
      );
  }
  return [...list, ...animes.values()];
}
export const library = build();
const index = new Map(
  library.map((show) => [
    show.id,
    clean([show.title, show.alias, show.source, show.genre].join(" ")),
  ]),
);
const places = new Map();
for (const show of library)
  show.seasons.forEach((s, si) =>
    s.episodes.forEach((episode, ei) =>
      places.set(episode.id, { show, season: s, si, ei, episode }),
    ),
  );

export const locate = (id) => places.get(id) || null;

export function findShows(query) {
  const words = clean(query).split(" ").filter(Boolean);
  return library.filter((show) =>
    words.every((w) => index.get(show.id).includes(w)),
  );
}

// O próximo da mesma temporada pode tocar sozinho e conserva a sala aberta.
// A troca de temporada abre outra lista e exige um clique.
export function nextEpisode(id) {
  const place = locate(id);
  if (!place) return null;
  const same = place.season.episodes[place.ei + 1];
  if (same) return { id: same.id, sameSeason: true };
  const other = place.show.seasons[place.si + 1]?.episodes[0];
  return other ? { id: other.id, sameSeason: false } : null;
}
export function previousEpisode(id) {
  const place = locate(id);
  return place?.season.episodes[place.ei - 1]?.id || null;
}
