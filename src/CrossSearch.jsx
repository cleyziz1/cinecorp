import React, { useState } from "react";
import { filterSeries } from "./freeAnime";
import { liveKey, liveSource } from "./live";
import { webMatches } from "./listParser";
import { matches } from "./library";
export function findOther(query, items, driveShows, animes) {
  if (!query.trim()) return null;
  const shows = filterSeries(query, "");
  const web = webMatches(items, query);
  const direct = liveKey(query);
  const series = driveShows.filter((s) => matches(s, query));
  const anime = animes.filter((s) => matches(s, query));
  if (
    !shows.length &&
    !web.length &&
    !direct &&
    !series.length &&
    !anime.length
  )
    return null;
  return { shows, web, direct, series, anime };
}
function Titles({ name, items, open }) {
  if (!items.length) return null;
  return (
    <>
      <h3>
        {name} · {items.length}
      </h3>
      <div className="matchList">
        {items.map((s) => (
          <button key={s.id} onClick={() => open(s.id)}>
            {s.poster && (
              <img
                src={s.poster}
                loading="lazy"
                alt=""
                onError={(e) => {
                  e.currentTarget.hidden = true;
                }}
              />
            )}
            <span>
              {s.title}
              <small>
                {[s.year, s.episodes.length + " ep."]
                  .filter(Boolean)
                  .join(" · ")}
              </small>
            </span>
          </button>
        ))}
      </div>
    </>
  );
}
export default function CrossSearch({
  results,
  openVideo,
  openSeries,
  openAnime,
}) {
  const [active, set] = useState("");
  const { shows, web, direct, series, anime } = results;
  return (
    <section className="webShelf" aria-label="Outros resultados">
      <Titles name="Séries" items={series} open={openSeries} />
      <Titles name="Animes" items={anime} open={openAnime} />
      {!!shows.length && (
        <>
          <h3>Séries de anime · {shows.length}</h3>
          <div className="webItems">
            {shows.map((s) => (
              <div key={s.ids[0]}>
                <button
                  aria-expanded={active === s.ids[0]}
                  onClick={() => set(active === s.ids[0] ? "" : s.ids[0])}
                >
                  <small>
                    {s.language} · {s.ids.length} episódios
                  </small>
                  {s.title}
                </button>
                {active === s.ids[0] && (
                  <div className="episodeLinks">
                    {s.ids.map((id, i) => (
                      <button
                        aria-label={"Assistir episódio " + (i + 1)}
                        key={id}
                        onClick={() => openVideo(id)}
                      >
                        {i + 1}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </>
      )}
      {(web.length > 0 || direct) && (
        <>
          <h3>Lives e vídeos</h3>
          <div className="webItems">
            {direct && (
              <button onClick={() => openVideo(direct)}>
                Abrir no player · {liveSource(direct).provider}
              </button>
            )}
            {web.map((v) => (
              <button key={v.key} onClick={() => openVideo(v.key)}>
                <small>
                  {v.provider} {v.group}
                </small>
                {v.title}
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
