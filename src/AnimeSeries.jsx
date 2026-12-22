import { findShorts, shorts } from "./otherAnime";
import React from "react";
import ThemedSelect from "./ThemedSelect";
import { Play, ChevronRight, ChevronLeft } from "lucide-react";
import { filterSeries, series, total } from "./freeAnime";

export function SeriesGrid({
  query,
  choose,
  language,
  filter,
  collection,
  showCollection,
}) {
  const found =
    collection && collection !== "YouTube" ? [] : filterSeries(query, language);
  const [expanded, expand] = React.useState(false);
  const films =
    language || collection === "YouTube"
      ? []
      : findShorts(query).filter(
          (item) =>
            !collection || collection === (item.src ? "Wikimedia" : "Vimeo"),
        );
  return (
    <section className="freeAnime">
      <div className="seriesHeading">
        <div>
          <h3>Grátis para assistir junto</h3>
          <p>
            {series.length} séries · {total} episódios no YouTube ·{" "}
            {shorts.length} curtas no Vimeo e na Wikimedia
          </p>
        </div>
        <div className="seriesFilters">
          <ThemedSelect
            ariaLabel="Fonte dos animes"
            align="left"
            value={collection}
            onChange={(val) => {
              filter("");
              showCollection(val);
            }}
            options={[
              { value: "", label: "Todas as fontes" },
              { value: "Vimeo", label: "Vimeo" },
              { value: "Wikimedia", label: "Wikimedia Commons" },
              { value: "YouTube", label: "YouTube" },
            ]}
          />
          {(!collection || collection === "YouTube") &&
            ["", "Dublado", "Legendado"].map((l) => (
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
      {!found.length && !films.length && (
        <p role="status">
          {/kusuriya|hitorigoto|apotec.ria|apothecary/i.test(query)
            ? "Diários de uma Apotecária não está disponível nestas fontes. Se ambos tiverem o mesmo episódio em arquivo, usem Escolher arquivo local."
            : "Nenhum resultado. Tente outro nome ou filtro."}
        </p>
      )}
      {films.length > 0 && (
        <>
          <div className="shortsHeading">
            <b>Curtas e clássicos</b>
            <small>Áudio original · Legendas em português não garantidas</small>
            {films.length > 3 && !collection && (
              <button onClick={() => expand(!expanded)}>
                {expanded ? "Ver menos" : "Ver todos os curtas"}
              </button>
            )}
          </div>
          <div className="animeGrid">
            {(expanded || collection ? films : films.slice(0, 3)).map(
              (item) => (
                <button key={item.id} onClick={() => choose(item.id)}>
                  <div>
                    <img src={item.image} alt="" loading="lazy" />
                    <span>
                      <Play size={16} fill="currentColor" />
                    </span>
                    <em>{item.src ? "Wikimedia" : "Vimeo"}</em>
                  </div>
                  <b>{item.title}</b>
                  <small>{item.author || "Wikimedia Commons"}</small>
                </button>
              ),
            )}
          </div>
        </>
      )}
      {found.length > 0 && films.length > 0 && (
        <div className="shortsHeading">
          <b>Séries do YouTube</b>
        </div>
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
