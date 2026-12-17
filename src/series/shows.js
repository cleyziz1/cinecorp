import rows from "./shows.json" with { type: "json" };

// Os ids têm 11 caracteres porque o convite e o relógio da sala de animes só
// transportam esse formato. Assim a sala existente atende séries sem mudanças.
export const shows = rows.map((row) => ({
  ...row,
  kind: "series",
  channel: row.source,
  ids: row.episodes.map((e) => e.id),
}));
const byEpisode = new Map(
  shows.flatMap((show) => show.ids.map((id, index) => [id, { show, index }])),
);

export function showEpisode(id) {
  const found = byEpisode.get(id);
  if (!found) return null;
  const { show, index } = found;
  const episode = show.episodes[index];
  return {
    id,
    show,
    index,
    title: show.title + " · Episódio " + (index + 1) + " · " + episode.title,
    kind: "classic",
    video: true,
    embed: episode.src,
    url: episode.url,
  };
}
