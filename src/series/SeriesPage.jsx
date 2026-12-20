import React, {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { ArrowLeft, Check, Heart, Play, Search, WifiOff } from "lucide-react";
import { readShelf, shelfKey } from "../library";
import { findShows, library, locate, nextEpisode } from "./library";
import {
  continueWatching,
  createStore,
  progressKey,
  setFavorite,
  setWatched,
} from "./progress";
import EpisodePlayer from "./EpisodePlayer";
import "../animes.css";
import "./series.css";

const kinds = [
  ["", "Tudo"],
  ["series", "Séries"],
  ["anime", "Animes"],
  ["favorites", "Favoritas"],
];
const network = (notify) => {
  window.addEventListener("online", notify);
  window.addEventListener("offline", notify);
  return () => {
    window.removeEventListener("online", notify);
    window.removeEventListener("offline", notify);
  };
};
const guest = (id) => id == null || id === "" || id === "guest";
const minutes = (s) => Math.max(1, Math.round(s / 60)) + " min";
const languageBadge = (show) => {
  const langs = show.seasons.map((s) => String(s.language || "").toLowerCase());
  const dub = langs.some((l) => l.includes("dub") || l.includes("portugu"));
  const leg = langs.some((l) => l.includes("leg"));
  if (dub && leg) return "DUB · LEG";
  if (dub) return "DUB";
  if (leg) return "LEG";
  return "";
};
const count = (show) => show.seasons.reduce((n, s) => n + s.episodes.length, 0);
const watchedInEpisodes = (episodes, data) =>
  episodes.filter((ep) => data.episodes[ep.id]?.done).length;
const watchedInShow = (show, data) =>
  show.seasons.reduce((n, s) => n + watchedInEpisodes(s.episodes, data), 0);
const only = (text) => {
  const found = text.trim() ? findShows(text) : [];
  return found.length === 1 ? found[0].id : null;
};

// O perfil entra na chave: a troca de conta descarta player e estado anteriores.
export default function SeriesPage(props) {
  return <Library key={progressKey(props.profileId)} {...props} />;
}

function Library({ profileId, query, onClose, markSource = null }) {
  const wanted = query || "";
  const store = useMemo(() => createStore(profileId), [profileId]);
  const data = useSyncExternalStore(store.subscribe, store.get);
  const issue = useSyncExternalStore(store.subscribe, store.issue);
  const online = useSyncExternalStore(network, () => navigator.onLine);
  useEffect(() => {
    const changed = (e) => {
      if (e.key === store.key || e.key === null) store.reload();
    };
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }, [store]);
  // Respeita o modo privado escolhido em Seu CineCorp.
  const isPrivate = () =>
    !!readShelf(shelfKey(guest(profileId) ? null : { id: profileId })).options
      ?.private;

  const [text, search] = useState(wanted);
  const [kind, filter] = useState("");
  const [sort, setSort] = useState("");
  const [opened, open] = useState(() => only(wanted));
  const [playing, play] = useState(null);
  const [asked, setAsked] = useState(wanted);
  if (asked !== wanted) {
    setAsked(wanted);
    search(wanted);
    filter("");
    open(only(wanted));
    play(null);
  }
  const heading = useRef(null);
  const origin = useRef("");
  const mounted = useRef(false);
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    const card =
      !opened && document.querySelector(`[data-show="${origin.current}"]`);
    if (!card) window.scrollTo(0, 0);
    (card || heading.current)?.focus();
  }, [opened]);
  const show = opened && library.find((s) => s.id === opened);
  function enter(id, episode = null) {
    origin.current = id;
    open(id);
    play(episode);
  }
  const notices = (
    <>
      {!online && (
        <p className="seriesNotice" role="status">
          <WifiOff size={18} aria-hidden="true" />
          Sem conexão. Os vídeos voltam quando a internet retornar. O progresso
          salvo neste aparelho continua disponível.
        </p>
      )}
      {issue && (
        <p className="seriesNotice" role="status">
          {issue === "version"
            ? "O progresso foi salvo por uma versão mais nova do CineCorp. Recarregue a página para usá-lo. Nada foi alterado."
            : "Este navegador não permite salvar dados. O progresso vale só até fechar a página."}
        </p>
      )}
      {isPrivate() && (
        <p className="seriesNotice" role="status">
          Modo privado ativo. O progresso das séries não será salvo.
        </p>
      )}
    </>
  );
  if (show)
    return (
      <main className="seriesPage">
        <button
          className="backLink"
          onClick={() => {
            origin.current = show.id;
            play(null);
            open(null);
          }}
        >
          <ArrowLeft size={18} aria-hidden="true" />
          Todas as séries
        </button>
        {notices}
        <Show
          key={show.id}
          {...{ show, data, store, playing, play, isPrivate, markSource }}
          heading={heading}
        />
      </main>
    );

  const totalShows = library.length;
  const totalEpisodes = library.reduce((n, s) => n + count(s), 0);
  const favoriteCount = library.filter((s) => data.favorites[s.id]).length;
  const found = findShows(text)
    .filter((s) =>
      kind === "favorites" ? data.favorites[s.id] : !kind || s.kind === kind,
    )
    .sort((a, b) => {
      if (sort === "az") return a.title.localeCompare(b.title, "pt-BR");
      if (sort === "episodes") return count(b) - count(a);
      if (sort === "progress")
        return watchedInShow(b, data) - watchedInShow(a, data);
      return 0;
    });
  const resume =
    text.trim() || kind ? [] : continueWatching(data, locate, nextEpisode);
  return (
    <main className="seriesPage">
      <div className="seriesTop">
        <div>
          <div className="eyebrow">
            <span aria-hidden="true">///</span> CINECORP
          </div>
          <h2 ref={heading} tabIndex={-1}>
            Séries
          </h2>
          <p className="showSubtitle">
            {totalShows} {totalShows === 1 ? "título" : "títulos"} ·{" "}
            {totalEpisodes} episódios
            {favoriteCount > 0 &&
              ` · ${favoriteCount} ${favoriteCount === 1 ? "favorita" : "favoritas"}`}
          </p>
        </div>
        {onClose && (
          <button className="secondary" onClick={onClose}>
            <ArrowLeft size={18} aria-hidden="true" />
            Voltar ao início
          </button>
        )}
      </div>
      {notices}
      <div className="seriesTools">
        <label>
          <Search size={20} aria-hidden="true" />
          <input
            type="search"
            name="series"
            autoComplete="off"
            aria-label="Buscar séries"
            placeholder="Buscar série ou canal…"
            value={text}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <div className="choiceRow" role="group" aria-label="Tipo">
          {kinds.map(([value, label]) => (
            <button
              key={value}
              aria-pressed={kind === value}
              onClick={() => filter(value)}
            >
              {label}
            </button>
          ))}
        </div>
        <select
          className="seriesSort"
          aria-label="Ordenar séries"
          value={sort}
          onChange={(e) => setSort(e.target.value)}
        >
          <option value="">Ordem padrão</option>
          <option value="az">A–Z</option>
          <option value="episodes">Mais episódios</option>
          <option value="progress">Mais assistidos</option>
        </select>
      </div>
      {resume.length > 0 && (
        <section aria-labelledby="series-resume">
          <h3 id="series-resume">Continuar assistindo</h3>
          <ul className="showGrid">
            {resume.slice(0, 6).map((item) => {
              const { episode, season } = locate(item.id);
              return (
                <li key={item.show.id}>
                  <button
                    className="showCard"
                    onClick={() => enter(item.show.id, item.id)}
                  >
                    <Cover image={episode.image} row={item.row} />
                    <b>{item.show.title}</b>
                    <small>
                      {item.resume ? "Retomar" : "Próximo"} ·{" "}
                      {item.show.seasons.length > 1 && season.label + " · "}
                      Episódio {episode.number}
                    </small>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <p className="srOnly" role="status">
        {found.length === 1
          ? "1 título encontrado"
          : found.length + " títulos encontrados"}
      </p>
      {!found.length && (
        <div className="seriesEmpty">
          <p>
            {kind === "favorites" && !text.trim()
              ? "Você ainda não tem favoritas. Abra uma série e use Favoritar."
              : "Nenhum título encontrado. Tente outro nome ou escolha Tudo."}
          </p>
          {(text.trim() || kind) && (
            <button
              className="secondary"
              onClick={() => {
                search("");
                filter("");
              }}
            >
              Limpar filtros
            </button>
          )}
        </div>
      )}
      {[
        ["series", "Séries"],
        ["anime", "Animes"],
      ].map(([type, label]) => {
        const items = found.filter((s) => s.kind === type);
        if (!items.length) return null;
        return (
          <section key={type} aria-labelledby={"group-" + type}>
            <div className="seasonHead">
              <h3 id={"group-" + type}>{label}</h3>
              <span className="sectionCount">{items.length}</span>
            </div>
            <ul className="showGrid">
              {items.map((s) => {
                const total = count(s);
                const seen = watchedInShow(s, data);
                const ratio = total > 0 ? Math.min(1, seen / total) : 0;
                return (
                  <li key={s.id}>
                    <button
                      className="showCard"
                      data-show={s.id}
                      onClick={() => enter(s.id)}
                    >
                      <Cover
                        image={s.seasons[0].episodes[0].image}
                        row={
                          ratio > 0 ? { position: seen, duration: total } : null
                        }
                      >
                        {languageBadge(s) && (
                          <span className="langBadge">{languageBadge(s)}</span>
                        )}
                        {data.favorites[s.id] && (
                          <Heart
                            className="favMark"
                            size={20}
                            fill="currentColor"
                            role="img"
                            aria-label="Favorita"
                          />
                        )}
                      </Cover>
                      <b>{s.title}</b>
                      <small>
                        {total} episódios · {s.seasons[0].language}
                        {seen > 0 &&
                          ` · ${seen} ${seen === 1 ? "visto" : "vistos"}`}
                      </small>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </main>
  );
}

function Cover({ image, row, children }) {
  return (
    <span className="showCover">
      <img
        alt=""
        width="320"
        height="180"
        loading="lazy"
        decoding="async"
        src={image}
        onError={(e) => (e.currentTarget.style.visibility = "hidden")}
      />
      {children}
      <span className="coverPlay" aria-hidden="true">
        <Play size={22} fill="currentColor" />
      </span>
      {row?.position > 0 && row.duration > 0 && (
        <i
          className="watchedBar"
          style={{
            transform: `scaleX(${Math.min(1, row.position / row.duration)})`,
          }}
        />
      )}
    </span>
  );
}

function Show({
  show,
  data,
  store,
  playing,
  play,
  heading,
  isPrivate,
  markSource,
}) {
  const suggestion = continueWatching(data, locate, nextEpisode).find(
    (r) => r.show.id === show.id,
  );
  const target = suggestion?.id || show.seasons[0].episodes[0].id;
  const place = locate(target);
  const [chosen, choose] = useState(() => locate(playing || target).si);
  const season = show.seasons[chosen];
  const player = useRef(null);
  const favorite = !!data.favorites[show.id];
  const totalEpisodes = count(show);
  const seenEpisodes = watchedInShow(show, data);
  const pct =
    totalEpisodes > 0 ? Math.round((seenEpisodes / totalEpisodes) * 100) : 0;
  function start(id) {
    choose(locate(id).si);
    play(id);
  }
  useEffect(() => {
    if (playing && !document.fullscreenElement)
      player.current?.scrollIntoView({ block: "start" });
  }, [playing]);
  return (
    <>
      <div className="showHead">
        <h2 ref={heading} tabIndex={-1}>
          {show.title}
        </h2>
        <p className="showMeta">
          {[
            show.kind === "anime" ? "Anime" : "Série · " + show.genre,
            show.year,
            show.credit,
            show.source,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        {show.overview && <p>{show.overview}</p>}
        <div className="showProgressWrap">
          <div className="showProgressTrack" aria-hidden="true">
            <i style={{ transform: `scaleX(${pct / 100})` }} />
          </div>
          <small>
            {seenEpisodes} de {totalEpisodes} episódios vistos ({pct}%)
          </small>
        </div>
        <div className="showActions">
          {!playing && (
            <button className="primary" onClick={() => start(target)}>
              <Play size={18} fill="currentColor" aria-hidden="true" />
              {suggestion?.resume ? "Retomar " : "Assistir ao "}
              {show.seasons.length > 1 && place.season.label + " · "}
              episódio {place.episode.number}
            </button>
          )}
          <button
            className="secondary"
            aria-pressed={favorite}
            onClick={() => setFavorite(store, show.id, !favorite)}
          >
            <Heart
              size={18}
              fill={favorite ? "currentColor" : "none"}
              aria-hidden="true"
            />
            Favoritar
          </button>
        </div>
      </div>
      <div ref={player} className="playerAnchor">
        {playing && (
          <EpisodePlayer
            id={playing}
            choose={start}
            {...{ store, data, isPrivate, markSource }}
          />
        )}
      </div>
      {show.seasons.length > 1 && (
        <div className="choiceRow" role="group" aria-label="Temporadas">
          {show.seasons.map((s, i) => (
            <button
              key={s.id}
              aria-pressed={i === chosen}
              onClick={() => choose(i)}
            >
              {s.label} · {s.language}
            </button>
          ))}
        </div>
      )}
      <div className="seasonHead">
        <h3>{season.label}</h3>
        <span className="sectionCount">
          {watchedInEpisodes(season.episodes, data)} de {season.episodes.length}{" "}
          vistos
        </span>
      </div>
      <ol className="episodeList">
        {season.episodes.map((episode) => {
          const row = data.episodes[episode.id];
          const name = "Episódio " + episode.number;
          const current = playing === episode.id || undefined;
          const length = episode.duration || row?.duration;
          return (
            <li key={episode.id} data-current={current}>
              <button
                className="episodeOpen"
                aria-current={current}
                onClick={() => start(episode.id)}
              >
                <Cover image={episode.image} row={row} />
                <span className="episodeText">
                  <b>{name}</b>
                  {episode.title && <span>{episode.title}</span>}
                  <small>
                    {[
                      length > 0 && minutes(length),
                      episode.license,
                      row?.position > 0 ? "Em andamento" : row?.done && "Visto",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                </span>
              </button>
              <button
                className="watchedToggle"
                aria-label={name + " visto"}
                aria-pressed={!!row?.done}
                title={
                  row?.done ? "Marcar como não visto" : "Marcar como visto"
                }
                onClick={() => setWatched(store, episode.id, !row?.done)}
              >
                <Check size={19} aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ol>
      {show.kind === "series" && (
        <p className="showCredit">
          Vídeos do Wikimedia Commons, sob a licença indicada em cada episódio.
          Durante a reprodução, abra “Página do arquivo” para ver a autoria e os
          termos completos.
        </p>
      )}
    </>
  );
}
