import React from "react";
import { Play, ChevronRight, ChevronLeft } from "lucide-react";
import { filterSeries, series, total } from "./freeAnime";

export function SeriesGrid({ query, choose, language, filter }) {
  const found = filterSeries(query, language);
  return (
    <section className="freeAnime">
      <div className="seriesHeading">
        <div>
          <h3>Grátis para assistir junto</h3>
          <p>
            {series.length} séries · {total} episódios em canais oficiais do
            YouTube
          </p>
        </div>
        <div className="seriesFilters">
          {["", "Dublado", "Legendado"].map((l) => (
            <button
              key={l}
              aria-pressed={language === l}
              onClick={() => filter(l)}
            >
              {l || "Todos"}
            </button>
          ))}
        </div>
      </div>
      {!found.length && (
        <p role="status">
          Nenhuma série encontrada neste catálogo. Tente outro nome ou filtro.
        </p>
      )}
      <div className="animeGrid">
        {found.map((show) => (
          <button key={show.ids[0]} onClick={() => choose(show.ids[0])}>
            <div>
              <img
                alt=""
                loading="lazy"
                src={"https://i.ytimg.com/vi/" + show.ids[0] + "/hqdefault.jpg"}
              />
              <span>
                <Play size={16} fill="currentColor" />
              </span>
              <em>{show.ids.length} episódios</em>
            </div>
            <b>{show.title}</b>
            <small>
              {show.language} · {show.channel}
            </small>
          </button>
        ))}
      </div>
    </section>
  );
}
export function Episodes({ active, choose, guest }) {
  const { show, index } = active;
  return (
    <div className="seriesNav">
      <div>
        <b>{show.title}</b>
        <small>
          {show.language} · {show.channel}
        </small>
      </div>
      {!guest && (
        <>
          <button
            aria-label="Episódio anterior"
            disabled={!index}
            onClick={() => choose(show.ids[index - 1])}
          >
            <ChevronLeft size={18} />
          </button>
          <select
            aria-label="Escolher episódio"
            value={active.id}
            onChange={(e) => choose(e.target.value)}
          >
            {show.ids.map((id, i) => (
              <option key={id} value={id}>
                Episódio {i + 1}
              </option>
            ))}
          </select>
          <button
            aria-label="Próximo episódio"
            disabled={index === show.ids.length - 1}
            onClick={() => choose(show.ids[index + 1])}
          >
            <ChevronRight size={18} />
          </button>
        </>
      )}
    </div>
  );
}
