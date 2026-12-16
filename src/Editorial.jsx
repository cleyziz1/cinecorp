import React, { useState } from "react";
import { collection } from "./library";
import seed from "./films.json";
import covers from "../editorial/capas.json";
import data from "../editorial/filmes.json";
export function enrich(items) {
  return items.map((m) => {
    const fixed =
      ["860dd8e1ff6c", "bfb2c7d1b5e7"].includes(m.id) &&
      seed.find((f) => f.id === m.id);
    if (fixed && fixed.minutes === m.minutes) {
      const { year, genres, rating, poster, backdrop } = fixed;
      m = { ...m, year, genres, rating, poster, backdrop };
    }
    if (m.id === "92a053b1dd93" && m.minutes === 97) {
      m = {
        ...m,
        title: "Procurando Dory",
        originalTitle: "Finding Dory",
        year: "2016",
        genres: ["Animação", "Aventura", "Família"],
        overview:
          "Uma lembrança de infância leva Dory a procurar os pais. Com Marlin e Nemo, ela atravessa o oceano até a costa da Califórnia.",
      };
    }
    const art = covers[m.id];
    if (
      art &&
      ["/art/capas/" + m.id + ".jpg", "/art/capas/" + m.id + ".webp"].includes(
        art.poster,
      )
    ) {
      m = {
        ...m,
        poster: art.poster,
        backdrop:
          art.backdrop === "/art/capas/" + m.id + "-fundo.jpg"
            ? art.backdrop
            : m.backdrop || art.poster,
      };
    }
    return { ...m, extra: data[m.id] || {} };
  });
}
export function orderBySaga(a, b) {
  return a.extra?.order && b.extra?.order
    ? a.extra.order - b.extra.order
    : a.year - b.year;
}
export function Editorial({ film, films, open, entry, patch }) {
  const [note, set] = useState("");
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
      {director && <small>Direção · {director}</small>}
      {cast.length > 0 && <small>Elenco original · {cast.join(", ")}</small>}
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
      {/^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/.test(trailer) && (
        <a href={trailer} target="_blank" rel="noopener noreferrer">
          Trailer oficial ↗
        </a>
      )}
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
      ].map(
        ([title, list]) =>
          list?.length > 1 && (
            <details key={title}>
              <summary>
                {title} · {list.length} filmes ·{" "}
                {list.reduce((n, m) => n + (+m.minutes || 0), 0)} min
              </summary>
              {list.map((m) => (
                <button
                  key={m.id}
                  disabled={m.id === film.id}
                  onClick={() => open("info", m)}
                >
                  {m.title} · {m.year}
                </button>
              ))}
            </details>
          ),
      )}
    </section>
  );
}
