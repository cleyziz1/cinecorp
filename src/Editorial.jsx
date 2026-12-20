import React from "react";
import { collection } from "./library";
export { enrich } from "../curated.mjs";
export function orderBySaga(a, b) {
  return a.extra?.order && b.extra?.order
    ? a.extra.order - b.extra.order
    : a.year - b.year;
}
export function Editorial({ film, films, open }) {
  const saga =
    collection(film) &&
    films.filter((m) => collection(m) === collection(film)).sort(orderBySaga);
  if (!saga || saga.length <= 1) return null;
  const currentIndex = saga.findIndex((x) => x.id === film.id);
  return (
    <section className="utility">
      <details open>
        <summary>
          Maratona · {saga.length} filmes ·{" "}
          {saga.reduce((n, m) => n + (+m.minutes || 0), 0)} min
        </summary>
        {saga.map((m, i) => {
          const isCurrent = m.id === film.id;
          const isNext = currentIndex >= 0 && i === currentIndex + 1;
          return (
            <button
              key={m.id}
              disabled={isCurrent}
              onClick={() => open("info", m)}
            >
              {`${i + 1}. ${m.title} · ${m.year}`}
              {isCurrent ? " (Este filme)" : isNext ? " · Próximo" : ""}
            </button>
          );
        })}
      </details>
    </section>
  );
}
