import React, { useState, useEffect, useMemo, useCallback } from "react";
import ThemedSelect from "./ThemedSelect";
import {
  Play,
  UsersRound,
  Search,
  FolderPlus,
  RefreshCw,
  ArrowLeft,
  Trash2,
  X,
  ExternalLink,
  Clapperboard,
  Check,
} from "lucide-react";
import { request } from "./Control";
import { EpisodeBadge, useSeenEpisodes } from "./CollectionTools";
import "./series/driveSeries.css";
import "./animes.css";
import "./install/prompt";

const DRIVE_ANIMES_URL =
  "https://drive.google.com/drive/folders/1vcZh49MRN62DWjsUvCsoNU9nj2PalK7y";

const seasonName = (n) => (n === 0 ? "Especiais" : "Temporada " + n);
const epCode = (ep) =>
  "T" + (ep.season ?? 1) + " · E" + String(ep.episode).padStart(2, "0");
const amount = (n, noun) => n + " " + noun + (n === 1 ? "" : "s");

function epProgress(row, ep) {
  const pos = Number(row?.position) || 0;
  const dur = Number(row?.duration) || (ep?.minutes ? ep.minutes * 60 : 0);
  if (dur <= 0 || pos <= 5)
    return { pos: 0, dur, pct: 0, done: false, resume: false };
  const pct = Math.min(100, Math.round((pos / dur) * 100));
  const done = pct >= 90 || !!row?.done;
  return { pos, dur, pct: done ? 100 : pct, done, resume: !done && pct > 0 };
}

function animeSummary(anime, progressByEp) {
  const eps = anime?.episodes || [];
  let done = 0;
  let latestResume = null;
  for (const ep of eps) {
    const info = epProgress(progressByEp.get(ep.id), ep);
    if (info.done) done++;
    else if (info.resume) {
      const stamp = Number(progressByEp.get(ep.id)?.stamp) || 0;
      if (!latestResume || stamp > latestResume.stamp) {
        latestResume = { ep, info, stamp };
      }
    }
  }
  const suggested =
    latestResume?.ep ||
    eps.find((e) => !epProgress(progressByEp.get(e.id), e).done) ||
    eps[0] ||
    null;
  const partial = latestResume ? latestResume.info.pct / 100 : 0;
  const overallPct = eps.length
    ? Math.min(100, Math.round(((done + partial) / eps.length) * 100))
    : 0;
  return {
    done,
    total: eps.length,
    latestResume,
    suggested,
    overallPct,
    allDone: eps.length > 0 && done >= eps.length,
  };
}

function Art({ src, fallback, title, eager = false }) {
  const [bad, setBad] = useState("");
  useEffect(() => {
    setBad("");
  }, [src, fallback]);
  const url = bad === src ? fallback : src || fallback;
  return bad !== "*" && url && url !== bad ? (
    <img
      alt=""
      src={url}
      loading={eager ? "eager" : "lazy"}
      referrerPolicy="no-referrer"
      onError={() => setBad(url === fallback ? "*" : url)}
    />
  ) : (
    <span className="dsInitial">{String(title || "A").slice(0, 1)}</span>
  );
}

export default function Animes({
  user,
  onWatch,
  onWatchTogether,
  onRequireLogin,
  animesData,
  onAnimesChange,
  initialId,
  refresh,
  shelf,
  patch,
  mark,
  onClose,
}) {
  const isAdmin = !!user?.admin;
  const [localData, setLocalData] = useState(
    () => animesData || { animes: [], checked: 0, issues: [] },
  );
  const data = animesData || localData;
  const updateData = useCallback(
    (next) => {
      if (onAnimesChange) onAnimesChange(next);
      else setLocalData(next);
    },
    [onAnimesChange],
  );

  const [loading, setLoading] = useState(!data.checked);
  const [syncing, setSyncing] = useState(false);
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState(initialId || null);
  const [season, setSeason] = useState(null);
  const [showImport, setShowImport] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const [folderUrl, setFolderUrl] = useState("");
  const [customTitle, setCustomTitle] = useState("");
  const [customYear, setCustomYear] = useState("");
  const [customLanguage, setCustomLanguage] = useState("Legendado");
  const [customPoster, setCustomPoster] = useState("");
  const [customOverview, setCustomOverview] = useState("");

  useEffect(() => {
    let active = true;
    refresh()
      .catch(() => {
        if (active)
          setError("Não foi possível carregar os animes do Drive agora.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refresh]);

  const animes = useMemo(() => data.animes || [], [data.animes]);
  const known = useSeenEpisodes(
    animes,
    selectedId,
    user,
    shelf,
    patch,
    "seenAnime",
  );
  const progressByEp = useMemo(() => {
    const map = new Map();
    for (const row of user?.library || []) {
      if (row?.movie) map.set(row.movie, row);
    }
    return map;
  }, [user?.library]);

  const selected = useMemo(
    () => animes.find((a) => a.id === selectedId) || null,
    [animes, selectedId],
  );

  useEffect(() => {
    if (selected?.episodes?.length) {
      const summary = animeSummary(selected, progressByEp);
      const preferredSeason =
        summary.suggested?.season ?? selected.seasons?.[0] ?? 1;
      setSeason((prev) =>
        selected.seasons?.includes(prev) ? prev : preferredSeason,
      );
    }
  }, [selected, progressByEp]);

  const filteredAnimes = useMemo(() => {
    const q = query
      .trim()
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .toLowerCase();
    if (!q) return animes;
    return animes.filter((a) =>
      String(a.title || "")
        .normalize("NFD")
        .replace(/\p{M}/gu, "")
        .toLowerCase()
        .includes(q),
    );
  }, [animes, query]);

  const visibleEpisodes = useMemo(() => {
    if (!selected) return [];
    const list = selected.episodes || [];
    if ((selected.seasons?.length || 0) <= 1) return list;
    return list.filter((ep) => ep.season === season);
  }, [selected, season]);

  const latest = data.checked
    ? new Date(data.checked).toLocaleTimeString("pt-BR", {
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";

  async function handleSync() {
    if (syncing) return;
    setSyncing(true);
    setError("");
    setStatus("Sincronizando pasta Animes do Drive…");
    try {
      if (isAdmin) {
        const res = await request({ action: "syncAnimes" });
        if (res.error) throw Error(res.error);
        updateData(res);
      } else {
        await refresh(true);
      }
      setStatus("Catálogo de animes atualizado.");
    } catch (e) {
      setError(e.message || "Falha ao sincronizar animes.");
      setStatus("");
    } finally {
      setSyncing(false);
    }
  }

  async function handleImport(e) {
    e.preventDefault();
    if (busy || !folderUrl.trim()) return;
    setBusy(true);
    setError("");
    setStatus("Lendo pasta do Drive e organizando episódios…");
    try {
      const res = await request({
        action: "importAnimeFolder",
        folder: folderUrl.trim(),
        title: customTitle.trim(),
        year: customYear.trim(),
        language: customLanguage,
        poster: customPoster.trim(),
        overview: customOverview.trim(),
      });
      if (res.error) throw Error(res.error);
      updateData({
        animes: res.animes || [],
        checked: res.checked || Date.now(),
        issues: res.issues || [],
      });
      const count = res.imported?.episodeCount ?? 0;
      setStatus(
        `"${res.imported?.title}" adicionado com ${count} ${
          count === 1 ? "episódio" : "episódios"
        }.`,
      );
      setFolderUrl("");
      setCustomTitle("");
      setCustomYear("");
      setCustomPoster("");
      setCustomOverview("");
      setShowImport(false);
      if (res.imported?.id) setSelectedId(res.imported.id);
    } catch (e) {
      setError(e.message || "Não foi possível importar esta pasta.");
      setStatus("");
    } finally {
      setBusy(false);
    }
  }

  async function handleRemove(anime) {
    if (busy) return;
    if (
      !window.confirm(
        `Remover "${anime.title}" da aba Animes? Os arquivos no Google Drive não serão apagados.`,
      )
    )
      return;
    setBusy(true);
    setError("");
    try {
      const res = await request({
        action: "removeAnime",
        folderId: anime.folderId,
      });
      if (res.error) throw Error(res.error);
      updateData({
        animes: res.animes || [],
        checked: res.checked || Date.now(),
        issues: res.issues || [],
      });
      setSelectedId(null);
      setStatus(`"${anime.title}" removido da lista.`);
    } catch (e) {
      setError(e.message || "Falha ao remover anime.");
    } finally {
      setBusy(false);
    }
  }

  function playEpisode(episode, anime, together = false) {
    if (!user) {
      onRequireLogin?.();
      return;
    }
    if (together) onWatchTogether?.(episode, anime);
    else onWatch?.(episode, anime);
  }

  const openAnime = (id) => {
    setSeason(null);
    setSelectedId(id);
    setError("");
    window.scrollTo(0, 0);
  };

  if (selected) {
    const summary = animeSummary(selected, progressByEp);
    const next = visibleEpisodes.length
      ? animeSummary({ ...selected, episodes: visibleEpisodes }, progressByEp)
          .suggested
      : summary.suggested;
    const nextInfo = next ? epProgress(progressByEp.get(next.id), next) : null;
    const metaLine = [
      selected.year,
      selected.language,
      (selected.seasons?.length || 0) > 1 &&
        amount(selected.seasons.length, "temporada"),
      amount(selected.episodeCount || summary.total, "episódio"),
      selected.rating && "★ " + selected.rating,
    ]
      .filter(Boolean)
      .join("  ·  ");

    return (
      <main className="dsPage">
        <div className="dsToolbar">
          <button onClick={() => openAnime(null)}>
            <ArrowLeft size={17} />
            Todos os animes
          </button>
          <div className="dsRow">
            <small role="status">
              {syncing ? "Atualizando…" : latest && "Atualizado às " + latest}
            </small>
            <button
              disabled={syncing}
              onClick={handleSync}
              aria-label="Atualizar animes"
            >
              <RefreshCw size={16} className={syncing ? "spin" : ""} />
            </button>
          </div>
        </div>

        <section className="dsHero">
          <div className="dsBackdrop">
            <Art
              key={selected.id}
              src={selected.backdrop}
              fallback={selected.poster}
              title={selected.title}
              eager
            />
          </div>
          <div className="dsCopy">
            <small>{metaLine}</small>
            <h1>{selected.title}</h1>
            {selected.overview && <p>{selected.overview}</p>}
            <div className="dsRow">
              {next && (
                <button
                  className="dsMain"
                  onClick={() => playEpisode(next, selected, false)}
                >
                  <Play size={17} fill="currentColor" />
                  {nextInfo?.resume
                    ? "Continuar"
                    : nextInfo?.done
                      ? "Rever"
                      : "Assistir"}{" "}
                  · {epCode(next)}
                </button>
              )}
              {next && (
                <button onClick={() => playEpisode(next, selected, true)}>
                  <UsersRound size={17} />
                  Assistir junto
                </button>
              )}
              {isAdmin && (
                <button
                  disabled={busy}
                  onClick={() => handleRemove(selected)}
                  title="Remover da aba Animes (não apaga do Drive)"
                >
                  <Trash2 size={16} />
                  Remover
                </button>
              )}
              {isAdmin && selected.folderId && (
                <a
                  href={`https://drive.google.com/drive/folders/${selected.folderId}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="animeDriveLink"
                >
                  Pasta no Drive <ExternalLink size={14} />
                </a>
              )}
            </div>
          </div>
        </section>

        <div className="dsToolbar dsSeason">
          <h2>Episódios</h2>
          {(selected.seasons?.length || 0) > 1 && (
            <ThemedSelect
              ariaLabel="Temporada"
              value={season ?? selected.seasons[0]}
              onChange={(val) => setSeason(Number(val))}
              options={selected.seasons.map((n) => ({
                value: n,
                label: seasonName(n),
              }))}
            />
          )}
        </div>

        {!visibleEpisodes.length ? (
          <p role="status">Nenhum episódio disponível nesta temporada ainda.</p>
        ) : (
          visibleEpisodes.map((ep) => {
            const info = epProgress(progressByEp.get(ep.id), ep);
            const details = [
              epCode(ep),
              ep.minutes && ep.minutes + " min",
              ep.quality > 0 && ep.quality + "p",
              ep.subtitles?.length > 0 && "CC",
              ep.avi && "AVI",
            ]
              .filter(Boolean)
              .join(" · ");
            return (
              <article className="dsEpisode" key={ep.id}>
                <button
                  className="dsStill"
                  aria-label={"Reproduzir " + epCode(ep)}
                  onClick={() => playEpisode(ep, selected, false)}
                >
                  <Art
                    src={ep.still}
                    fallback={selected.backdrop || selected.poster}
                    title={ep.title}
                  />
                  <Play size={20} fill="currentColor" />
                  {info.pct > 0 && (
                    <div
                      className="dsProgress"
                      aria-hidden="true"
                      title={
                        info.done
                          ? "Episódio assistido"
                          : `Parou em ${Math.floor(info.pos / 60)}:${String(
                              Math.floor(info.pos % 60),
                            ).padStart(2, "0")} (${info.pct}%)`
                      }
                    >
                      <i
                        className={info.done ? "isDone" : ""}
                        style={{ width: info.pct + "%" }}
                      />
                    </div>
                  )}
                </button>
                <div className="dsInfo">
                  <small>{details}</small>
                  <h3>{ep.title}</h3>
                  {ep.overview && <p>{ep.overview}</p>}
                  <div className="dsRow">
                    <button onClick={() => playEpisode(ep, selected, false)}>
                      <Play size={15} />
                      {info.resume ? "Continuar" : "Assistir"}
                    </button>
                    <button onClick={() => playEpisode(ep, selected, true)}>
                      <UsersRound size={16} />
                      Assistir junto
                    </button>
                    {user && mark && (
                      <button
                        aria-pressed={info.done}
                        onClick={() => mark(ep, !info.done)}
                      >
                        <Check size={15} />
                        {info.done ? "Assistido" : "Marcar como visto"}
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })
        )}
      </main>
    );
  }

  return (
    <main className="dsPage">
      <div className="dsToolbar">
        <button onClick={() => (onClose ? onClose() : history.back())}>
          <ArrowLeft size={17} />
          Início
        </button>
        <div className="dsRow">
          <small role="status">
            {syncing ? "Atualizando…" : latest && "Atualizado às " + latest}
          </small>
          {isAdmin && (
            <button
              onClick={() => {
                setShowImport((v) => !v);
                setError("");
              }}
            >
              <FolderPlus size={16} />
              Adicionar pasta
            </button>
          )}
          <button
            disabled={syncing}
            onClick={handleSync}
            aria-label="Atualizar animes"
          >
            <RefreshCw size={16} className={syncing ? "spin" : ""} />
          </button>
        </div>
      </div>

      {error && <p role="status">{error}</p>}
      {status && !error && <p role="status">{status}</p>}
      {data.issues?.map((issue) => (
        <p role="status" key={issue}>
          {issue}
        </p>
      ))}

      {showImport && isAdmin && (
        <form className="animeImportCard" onSubmit={handleImport}>
          <div className="animeImportHead">
            <div>
              <strong>Importar anime inteiro por pasta do Drive</strong>
              <p>
                Cole o link de uma pasta com os episódios. O sistema detecta
                temporadas, capa, fundo e legendas automaticamente.
              </p>
            </div>
            <button
              type="button"
              aria-label="Fechar importação"
              onClick={() => setShowImport(false)}
            >
              <X size={18} />
            </button>
          </div>
          <label className="animeFieldFull">
            Link ou ID da pasta no Google Drive *
            <input
              required
              value={folderUrl}
              onChange={(e) => setFolderUrl(e.target.value)}
              placeholder="https://drive.google.com/drive/folders/..."
            />
          </label>
          <div className="animeImportGrid">
            <label>
              Título (opcional)
              <input
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder="Ex.: Frieren e a Jornada para o Além"
                maxLength={120}
              />
            </label>
            <label>
              Ano (opcional)
              <input
                value={customYear}
                onChange={(e) => setCustomYear(e.target.value)}
                placeholder="Ex.: 2023"
                pattern="\d{4}"
                maxLength={4}
              />
            </label>
            <label>
              Áudio / Legenda
              <ThemedSelect
                ariaLabel="Áudio / Legenda"
                align="left"
                value={customLanguage}
                onChange={(val) => setCustomLanguage(val)}
                options={[
                  { value: "Legendado", label: "Legendado" },
                  { value: "Dublado", label: "Dublado" },
                  { value: "Dual Áudio", label: "Dual Áudio" },
                ]}
              />
            </label>
            <label>
              URL da capa (opcional)
              <input
                type="url"
                value={customPoster}
                onChange={(e) => setCustomPoster(e.target.value)}
                placeholder="https://..."
              />
            </label>
          </div>
          <label className="animeFieldFull">
            Sinopse (opcional)
            <textarea
              rows={2}
              value={customOverview}
              onChange={(e) => setCustomOverview(e.target.value)}
              placeholder="Breve descrição do anime..."
              maxLength={500}
            />
          </label>
          <div className="animeImportActions">
            <button type="submit" className="dsMain" disabled={busy}>
              {busy ? "Importando…" : "Importar pasta"}
            </button>
            <button
              type="button"
              onClick={() => setShowImport(false)}
              disabled={busy}
            >
              Cancelar
            </button>
          </div>
        </form>
      )}

      <div className="dsToolbar dsHead">
        <h1>Animes</h1>
        <div className="dsRow">
          <label className="dsSearch">
            <Search size={17} />
            <input
              type="search"
              aria-label="Buscar animes"
              placeholder="Buscar animes"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
        </div>
      </div>

      {loading && !animes.length ? (
        <section className="dsEmpty">
          <Clapperboard size={40} />
          <h2>Buscando animes…</h2>
        </section>
      ) : !animes.length ? (
        <section className="dsEmpty">
          <Clapperboard size={40} />
          <h2>Sua coleção começa aqui</h2>
          <p>
            {isAdmin
              ? "No Drive, coloque uma pasta por anime dentro de Cine pompeia / Animes ou use o botão Adicionar pasta."
              : "Ainda não há animes disponíveis."}
          </p>
          <a
            href={DRIVE_ANIMES_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="animeDriveLink"
          >
            Abrir pasta Animes no Drive <ExternalLink size={14} />
          </a>
        </section>
      ) : !filteredAnimes.length ? (
        <p role="status">Nenhum anime encontrado para “{query}”.</p>
      ) : (
        <section className="dsGrid" aria-label="Catálogo de animes">
          {filteredAnimes.map((anime) => {
            const summary = animeSummary(anime, progressByEp);
            const sub = [
              anime.year,
              (anime.seasons?.length || 0) > 1 &&
                amount(anime.seasons.length, "temporada"),
              (anime.episodeCount || summary.total) + " ep.",
            ]
              .filter(Boolean)
              .join(" · ");
            return (
              <button
                className="dsCard"
                key={anime.id}
                onClick={() => openAnime(anime.id)}
              >
                <div className="dsArt">
                  <EpisodeBadge show={anime} known={known[anime.id]} />
                  <Art
                    src={anime.poster}
                    fallback={anime.backdrop}
                    title={anime.title}
                  />
                  {summary.latestResume && (
                    <span>
                      Continuar · {epCode(summary.latestResume.ep)} ·{" "}
                      {summary.latestResume.info.pct}%
                    </span>
                  )}
                  {summary.overallPct > 0 && (
                    <div className="dsProgress" aria-hidden="true">
                      <i
                        className={summary.allDone ? "isDone" : ""}
                        style={{ width: summary.overallPct + "%" }}
                      />
                    </div>
                  )}
                </div>
                <strong>{anime.title}</strong>
                <small>{sub}</small>
              </button>
            );
          })}
        </section>
      )}
    </main>
  );
}
