import React, { useState } from "react";
import {
  ArrowLeft,
  Check,
  Clapperboard,
  Heart,
  Play,
  RefreshCw,
  Search,
  UsersRound,
} from "lucide-react";
import { matches } from "../library";
import "./driveSeries.css";
import { episodeChoice } from "../catalogSession";
import { EpisodeBadge, useSeenEpisodes } from "../CollectionTools";

const seasonName = (n) => (n === 0 ? "Especiais" : "Temporada " + n);
const code = (ep) =>
  "T" + ep.season + " · E" + String(ep.episode).padStart(2, "0");
const amount = (n, noun) => n + " " + noun + (n === 1 ? "" : "s");
const progress = (entry) =>
  entry.done
    ? 100
    : entry.duration > 0
      ? Math.min(100, Math.round((100 * entry.position) / entry.duration))
      : 0;
function Image({ src, fallback, title, eager = false }) {
  const [bad, failed] = useState("");
  const url = bad === src ? fallback : src || fallback;
  return bad !== "*" && url && url !== bad ? (
    <img
      alt=""
      src={url}
      loading={eager ? "eager" : "lazy"}
      referrerPolicy="no-referrer"
      onError={() => failed(url === fallback ? "*" : url)}
      style={bad === "*" ? { display: "none" } : undefined}
    />
  ) : (
    <span className="dsInitial">{title.slice(0, 1)}</span>
  );
}
const suggestion = (show, status) => episodeChoice(show.episodes, status);

export default function SeriesPage({
  data,
  busy,
  refresh,
  view,
  setView,
  status,
  user,
  patch,
  shelf,
  mark,
  login,
  play,
  together,
  onClose,
}) {
  const shows = data.shows;
  const selected = shows.find((s) => s.id === view.id);
  const change = (changes) => setView((v) => ({ ...v, ...changes }));
  const favorite = (s) => !!shelf[s.id]?.seriesFavorite;
  const visible = shows.filter(
    (s) => (!view.favorites || favorite(s)) && matches(s, view.query || ""),
  );
  const open = (id) => {
    change({ id, season: undefined });
    window.scrollTo(0, 0);
  };
  const known = useSeenEpisodes(
    shows,
    selected?.id,
    user,
    shelf,
    patch,
    "seenSeries",
  );
  const suggested = selected && suggestion(selected, status);
  const season = selected?.seasons.includes(view.season)
    ? view.season
    : suggested?.season;
  const episodes = selected?.episodes.filter((e) => e.season === season) || [];
  const next = episodeChoice(episodes, status) || suggested;
  const latest = data.checked
    ? new Date(data.checked).toLocaleTimeString("pt-BR", {
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";
  return (
    <main className="dsPage">
      <div className="dsToolbar">
        <button onClick={() => (selected ? open("") : onClose())}>
          <ArrowLeft size={17} />
          {selected ? "Todas as séries" : "Início"}
        </button>
        <div className="dsRow">
          <small role="status">
            {busy ? "Atualizando…" : latest && "Atualizado às " + latest}
          </small>
          <button
            disabled={busy}
            onClick={refresh}
            aria-label="Atualizar séries"
          >
            <RefreshCw size={16} />
          </button>
        </div>
      </div>
      {data.issues?.map((issue) => (
        <p role="status" key={issue}>
          {issue}
        </p>
      ))}
      {!selected ? (
        <>
          <div className="dsToolbar dsHead">
            <h1>Séries</h1>
            <div className="dsRow">
              <label className="dsSearch">
                <Search size={17} />
                <input
                  type="search"
                  aria-label="Buscar séries"
                  placeholder="Buscar séries"
                  value={view.query || ""}
                  onChange={(e) => change({ query: e.target.value })}
                />
              </label>
              {user && (
                <button
                  aria-pressed={!!view.favorites}
                  onClick={() => change({ favorites: !view.favorites })}
                >
                  <Heart size={16} /> Favoritas
                </button>
              )}
            </div>
          </div>
          {!shows.length ? (
            <section className="dsEmpty">
              <Clapperboard size={40} />
              <h2>
                {busy
                  ? "Buscando séries…"
                  : data.issues?.length
                    ? "Catálogo indisponível"
                    : "Sua coleção começa aqui"}
              </h2>
              {!busy && !data.issues?.length && (
                <p>
                  {user?.admin
                    ? "No Drive, coloque uma pasta por série dentro de Séries. Use subpastas como Temporada 1 ou nomes como S01E01.mkv."
                    : "Ainda não há séries disponíveis."}
                </p>
              )}
            </section>
          ) : !visible.length ? (
            <p>Nenhuma série encontrada com esses filtros.</p>
          ) : (
            <section className="dsGrid" aria-label="Catálogo de séries">
              {visible.map((s) => {
                const ep = suggestion(s, status);
                const epEntry = ep ? status(ep) : {};
                const done = s.episodes.filter((e) => status(e).done).length;
                const partial = epEntry.done ? 0 : progress(epEntry) / 100;
                const pct = s.episodes.length
                  ? Math.min(
                      100,
                      Math.round(((done + partial) / s.episodes.length) * 100),
                    )
                  : 0;
                return (
                  <button
                    className="dsCard"
                    key={s.id}
                    onClick={() => open(s.id)}
                  >
                    <div className="dsArt">
                      <EpisodeBadge show={s} known={known[s.id]} />
                      <Image
                        src={s.poster}
                        fallback={s.backdrop}
                        title={s.title}
                      />
                      {favorite(s) && <Heart size={18} fill="currentColor" />}
                      {epEntry.resume && (
                        <span>
                          Continuar · {code(ep)}
                          {progress(epEntry) > 0
                            ? ` · ${progress(epEntry)}%`
                            : ""}
                        </span>
                      )}
                      {pct > 0 && (
                        <div className="dsProgress" aria-hidden="true">
                          <i
                            className={
                              done >= s.episodes.length ? "isDone" : ""
                            }
                            style={{ width: pct + "%" }}
                          />
                        </div>
                      )}
                    </div>
                    <strong>{s.title}</strong>
                    <small>
                      {[
                        s.year,
                        amount(s.seasons.length, "temporada"),
                        s.episodes.length + " ep.",
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </small>
                  </button>
                );
              })}
            </section>
          )}
        </>
      ) : (
        <>
          <section className="dsHero">
            <div className="dsBackdrop">
              <Image
                key={selected.id}
                src={selected.backdrop}
                fallback={selected.poster}
                title={selected.title}
                eager
              />
            </div>
            <div className="dsCopy">
              <small>
                {[
                  selected.year,
                  amount(selected.seasons.length, "temporada"),
                  amount(selected.episodes.length, "episódio"),
                  selected.rating && "★ " + selected.rating,
                ]
                  .filter(Boolean)
                  .join("  ·  ")}
              </small>
              <h1>{selected.title}</h1>
              {selected.overview && <p>{selected.overview}</p>}
              <div className="dsRow">
                {next && (
                  <button className="dsMain" onClick={() => play(next)}>
                    <Play size={17} fill="currentColor" />
                    {status(next).resume
                      ? "Continuar"
                      : status(next).done
                        ? "Rever"
                        : "Assistir"}{" "}
                    · {code(next)}
                  </button>
                )}
                <button
                  aria-pressed={favorite(selected)}
                  onClick={() =>
                    user
                      ? patch(selected.id, {
                          seriesFavorite: !favorite(selected),
                        })
                      : login()
                  }
                >
                  <Heart
                    size={17}
                    fill={favorite(selected) ? "currentColor" : "none"}
                  />
                  {favorite(selected) ? "Favorita" : "Favoritar"}
                </button>
              </div>
            </div>
          </section>
          <div className="dsToolbar dsSeason">
            <h2>Episódios</h2>
            {next && (
              <select
                aria-label="Temporada"
                value={season}
                onChange={(e) => change({ season: Number(e.target.value) })}
              >
                {selected.seasons.map((n) => (
                  <option key={n} value={n}>
                    {seasonName(n)}
                  </option>
                ))}
              </select>
            )}
          </div>
          {!episodes.length && (
            <p role="status">
              Nenhum episódio disponível nesta temporada ainda.
            </p>
          )}
          {episodes.map((ep) => {
            const entry = status(ep);
            const details = [
              code(ep),
              ep.minutes && ep.minutes + " min",
              ep.quality > 0 && ep.quality + "p",
              ep.date && ep.date.split("-").reverse().join("/"),
              ep.subtitleCount > 0 && "CC",
            ];
            return (
              <article className="dsEpisode" key={ep.id}>
                <button
                  className="dsStill"
                  aria-label={"Reproduzir " + code(ep)}
                  onClick={() => play(ep)}
                >
                  <Image
                    src={ep.still}
                    fallback={selected.poster}
                    title={ep.title}
                  />
                  <Play size={20} fill="currentColor" />
                  {progress(entry) > 0 && (
                    <div className="dsProgress" aria-hidden="true">
                      <i
                        className={entry.done ? "isDone" : ""}
                        style={{ width: progress(entry) + "%" }}
                      />
                    </div>
                  )}
                </button>
                <div className="dsInfo">
                  <small>{details.filter(Boolean).join(" · ")}</small>
                  <h3>{ep.title}</h3>
                  {ep.overview && <p>{ep.overview}</p>}
                  <div className="dsRow">
                    <button onClick={() => play(ep)}>
                      <Play size={15} />
                      {entry.resume ? "Continuar" : "Assistir"}
                    </button>
                    <button onClick={() => together(ep)}>
                      <UsersRound size={16} />
                      Assistir junto
                    </button>
                    {user && (
                      <button
                        aria-pressed={entry.done}
                        onClick={() => mark(ep, !entry.done)}
                      >
                        <Check size={15} />
                        {entry.done ? "Assistido" : "Marcar como visto"}
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </>
      )}
    </main>
  );
}
