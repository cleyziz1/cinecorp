import React, { useEffect, useState } from "react";
import {
  diagnostics,
  usage,
  newEpisodes,
  resumeProgress,
} from "./catalogSession";
import { matches } from "./library";
export function LibraryHealth({ films, health }) {
  const [term, search] = useState("");
  const rows = films
    .map((f) => ({ f, issues: diagnostics(f, health?.get(f.id)) }))
    .filter((row) => row.issues.length);
  const critical = rows.filter(
    ({ f }) =>
      ["silent", "missing"].includes(f.audioCheck) ||
      health?.get(f.id)?.failures,
  );
  const list = rows.filter((row) => matches(row.f, term));
  return (
    <details className="libraryHealth">
      <summary>
        Pendências por título · {rows.length} ({critical.length} críticas)
      </summary>
      <p>
        Consultas desta página · filmes {usage.catalog} · séries {usage.series}{" "}
        · animes {usage.animes} · reutilizadas {usage.reused} · erros{" "}
        {usage.errors}
      </p>
      <p>
        {(usage.bytes / 1048576).toFixed(2).replace(".", ",")} MB de JSON
        descomprimido. Contagem local dos três catálogos. Não mede a cota nem a
        cobrança do provedor.
      </p>
      <input
        type="search"
        placeholder="Filtrar pendências"
        aria-label="Filtrar pendências"
        value={term}
        onChange={(e) => search(e.target.value)}
      />
      <ul>
        {[...list]
          .sort(
            (a, b) =>
              Number(critical.includes(b)) - Number(critical.includes(a)) ||
              a.f.title.localeCompare(b.f.title, "pt-BR"),
          )
          .map((row) => (
            <li key={row.f.id}>
              <strong>{row.f.title}</strong> · {row.issues.join(" · ")}
            </li>
          ))}
      </ul>
      {!list.length && <p>Nenhuma pendência para este filtro.</p>}
    </details>
  );
}
export function EpisodeBadge({ show, known }) {
  const n = newEpisodes(show, known);
  return n > 0 ? (
    <strong className="episodeNews">
      +{n} {n === 1 ? "episódio" : "episódios"}
    </strong>
  ) : null;
}
export function useSeenEpisodes(shows, selected, user, shelf, patch, kind) {
  const id = user?.id;
  useEffect(() => {
    if (!id || !shows.length) return;
    const seen = shelf[kind] || {};
    const updates = {};
    for (const s of shows) {
      if (!s.episodes.length || (seen[s.id] && s.id !== selected)) continue;
      const ids = s.episodes.map((e) => e.id);
      if (JSON.stringify(seen[s.id]) !== JSON.stringify(ids))
        updates[s.id] = ids;
    }
    if (Object.keys(updates).length) patch(kind, updates);
  }, [shows, selected, id, shelf, patch, kind]);
  return shelf[kind] || {};
}
export function ResumeCard({ movie, entry, play }) {
  const [bad, fail] = useState(false);
  const progress = resumeProgress(entry);
  const name = movie.animeTitle || movie.seriesTitle;
  return (
    <article className="card resumeEpisode">
      <button
        className="cardOpen"
        aria-label={"Continuar " + movie.title}
        onClick={() => play(movie)}
      />
      <div>
        {movie.poster && !bad ? (
          <img
            loading="lazy"
            alt=""
            src={movie.poster}
            onError={() => fail(true)}
          />
        ) : (
          <span className="missing-cover">{name}</span>
        )}
        <span className="episodeTag">
          T{movie.season ?? 1} · E{movie.episode}
        </span>
        {progress && (
          <progress value={progress.value} max={progress.duration} />
        )}
      </div>
      <strong>{name}</strong>
      {progress && (
        <small>
          {progress.minutes} min{" "}
          {progress.minutes === 1 ? "restante" : "restantes"}
        </small>
      )}
    </article>
  );
}
