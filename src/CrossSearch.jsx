import React, { useState } from "react";
import { filterSeries } from "./freeAnime";
import { liveKey, liveSource } from "./live";
import { webMatches } from "./listParser";
const extensions = import.meta.glob("./series/search.js", { eager: true });
export default function CrossSearch({ query, items, openVideo, openSeries }) {
  const [active, set] = useState("");
  const shows = filterSeries(query, "");
  const direct = liveKey(query);
  const web = webMatches(items, query);
  const series =
    extensions["./series/search.js"]
      ?.searchSeries(query)
      .filter((x) => x.kind === "series") || [];
  if (!shows.length && !web.length && !direct && !series.length) return null;
  return (
    <section className="webShelf" aria-label="Outros resultados">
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
      {!!series.length && (
        <>
          <h3>Séries · {series.length}</h3>
          {series.map((s) => (
            <button key={s.id} onClick={() => openSeries(s.title)}>
              {s.title}
            </button>
          ))}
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
