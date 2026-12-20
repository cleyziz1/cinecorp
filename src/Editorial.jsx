import Trailer from "./Trailer";
import React, { useState } from "react";
import { collection } from "./library";
export { enrich } from "../curated.mjs";
export function orderBySaga(a, b) {
  return a.extra?.order && b.extra?.order
    ? a.extra.order - b.extra.order
    : a.year - b.year;
}
function trailerLabel(extra) {
  if (extra.trailerKind) return extra.trailerKind;
  if (extra.unverified) return "Trailer";
  const code = extra.trailerLanguage;
  if (!code || code === "pt" || !/^[a-z]{2,3}$/.test(code))
    return "Trailer oficial";
  return (
    "Trailer oficial · " +
    new Intl.DisplayNames(["pt-BR"], { type: "language" }).of(code)
  );
}
export function Editorial({ film, films, open, entry, patch }) {
  const [watch, start] = useState(false);
  const [note, set] = useState("");
  const [person, selectPerson] = useState(null);
  const {
    director,
    cast = [],
    country,
    certificate,
    trailer,
  } = film.extra || {};
  const same = films.filter(
    (m) =>
      m.id !== film.id &&
      ((director && director === m.extra.director) ||
        cast.some((c) => m.extra.cast?.includes(c))),
  );
  const similar = films
    .filter((m) => m.id !== film.id)
    .map((m) => ({
      m,
      n: m.genres.filter((g) => film.genres.includes(g)).length,
    }))
    .filter((v) => v.n > 0)
    .sort(
      (a, b) =>
        b.n - a.n ||
        Math.abs(a.m.year - film.year) - Math.abs(b.m.year - film.year),
    )
    .slice(0, 6)
    .map((v) => v.m);
  const saga =
    collection(film) &&
    films.filter((m) => collection(m) === collection(film)).sort(orderBySaga);
  return (
    <section className="utility">
      {film.qualityHeight > 0 && (
        <small>
          Arquivo selecionado · {film.qualityHeight}p
          {film.dimensions ? " · " + film.dimensions : " (pelo nome)"}
        </small>
      )}
      {director && (
        <small>
          Direção ·{" "}
          <button
            type="button"
            className="personLink"
            onClick={() => selectPerson(person === director ? null : director)}
          >
            {director}
          </button>
        </small>
      )}
      {cast.length > 0 && (
        <small>
          Elenco ·{" "}
          {cast.map((name, i) => (
            <React.Fragment key={name}>
              {i > 0 && ", "}
              <button
                type="button"
                className="personLink"
                onClick={() => selectPerson(person === name ? null : name)}
              >
                {name}
              </button>
            </React.Fragment>
          ))}
        </small>
      )}
      {person &&
        (() => {
          const works = films.filter(
            (m) =>
              m.extra?.director === person || m.extra?.cast?.includes(person),
          );
          return (
            <div className="personPanel" role="region" aria-label={person}>
              <div className="personHead">
                <b>
                  {person} · {works.length}{" "}
                  {works.length === 1 ? "título" : "títulos"} na biblioteca
                </b>
                <button type="button" onClick={() => selectPerson(null)}>
                  Fechar
                </button>
              </div>
              <div className="personWorks">
                {works.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    disabled={m.id === film.id}
                    onClick={() => open("info", m)}
                  >
                    {m.title} · {m.year}
                  </button>
                ))}
              </div>
            </div>
          );
        })()}
      {country && <small>{country}</small>}
      {/^https:\/\/(?:en\.wikipedia\.org|www\.dc\.com|awn\.com|www\.adorocinema\.com|www\.boxofficemojo\.com)\//.test(
        film.extra?.source,
      ) && (
        <a
          href={film.extra.source}
          target="_blank"
          rel="noopener noreferrer"
          style={{ color: "#ffb291" }}
        >
          Fonte da ficha ↗
        </a>
      )}
      {certificate && <small>Classificação · {certificate}</small>}
      {/^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/.test(trailer) &&
        (navigator.connection?.saveData ||
          matchMedia("(prefers-reduced-motion: reduce)").matches) &&
        (watch ? (
          <Trailer movie={film} />
        ) : (
          <button onClick={() => start(true)}>
            {trailerLabel(film.extra)}
          </button>
        ))}
      <button
        onClick={async () => {
          const link = location.origin + "/?filme=" + film.id;
          try {
            await navigator.clipboard.writeText(link);
            set("Link copiado");
          } catch {
            set(link);
          }
        }}
      >
        Copiar link
      </button>
      <button onClick={() => patch(film.id, { dismiss: !entry.dismiss })}>
        {entry.dismiss ? "Voltar a recomendar" : "Não recomendar"}
      </button>
      <button onClick={() => patch(film.id, { hideHome: !entry.hideHome })}>
        {entry.hideHome ? "Mostrar no início" : "Ocultar do início"}
      </button>
      {entry.resume && (
        <button onClick={() => patch(film.id, { hide: !entry.hide })}>
          {entry.hide ? "Mostrar em Continuar" : "Ocultar de Continuar"}
        </button>
      )}
      {note && <small>{note}</small>}
      {[
        ["Maratona", saga],
        ["Mesmo elenco ou direção", same],
        ["Filmes semelhantes", similar],
      ].map(
        ([title, list]) =>
          list?.length > (title === "Maratona" ? 1 : 0) && (
            <details key={title} open={title === "Maratona"}>
              <summary>
                {title} · {list.length} filmes ·{" "}
                {list.reduce((n, m) => n + (+m.minutes || 0), 0)} min
              </summary>
              {list.map((m, i) => {
                const currentIndex =
                  title === "Maratona"
                    ? list.findIndex((x) => x.id === film.id)
                    : -1;
                const isCurrent = m.id === film.id;
                const isNext =
                  title === "Maratona" &&
                  currentIndex >= 0 &&
                  i === currentIndex + 1;
                return (
                  <button
                    key={m.id}
                    disabled={isCurrent}
                    onClick={() => open("info", m)}
                  >
                    {title === "Maratona" ? `${i + 1}. ` : ""}
                    {m.title} · {m.year}
                    {isCurrent ? " (Este filme)" : isNext ? " · Próximo" : ""}
                  </button>
                );
              })}
            </details>
          ),
      )}
    </section>
  );
}
