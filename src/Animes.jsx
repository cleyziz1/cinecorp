import React, { useState, useEffect, useMemo, useCallback } from "react";
import {
  Play,
  UsersRound,
  Search,
  FolderPlus,
  RefreshCw,
  ArrowLeft,
  Subtitles,
  Trash2,
  X,
  ExternalLink,
  TvMinimalPlay,
  Sparkles,
} from "lucide-react";
import { request } from "./Control";
import { mediaOrigin } from "./settings";
import "./animes.css";
import "./install/prompt";

const DRIVE_ANIMES_URL =
  "https://drive.google.com/drive/folders/1vcZh49MRN62DWjsUvCsoNU9nj2PalK7y";

function formatDuration(minutes) {
  if (!minutes) return "";
  if (minutes >= 60) {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return m ? `${h}h ${m}min` : `${h}h`;
  }
  return `${minutes} min`;
}

function initials(title) {
  return String(title || "A")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || "")
    .join("");
}

function Poster({ anime, className = "" }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => {
    setBroken(false);
  }, [anime.poster]);
  if (anime.poster && !broken) {
    return (
      <img
        src={anime.poster}
        alt={`Capa de ${anime.title}`}
        loading="lazy"
        className={className}
        onError={() => setBroken(true)}
      />
    );
  }
  return (
    <div className={`animePosterFallback ${className}`} aria-hidden="true">
      <TvMinimalPlay size={34} />
      <span>{initials(anime.title)}</span>
    </div>
  );
}

export default function Animes({
  user,
  onWatch,
  onWatchTogether,
  onRequireLogin,
  animesData,
  onAnimesChange,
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
  const [selectedId, setSelectedId] = useState(null);
  const [season, setSeason] = useState(null);
  const [showImport, setShowImport] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Form fields for folder import
  const [folderUrl, setFolderUrl] = useState("");
  const [customTitle, setCustomTitle] = useState("");
  const [customYear, setCustomYear] = useState("");
  const [customLanguage, setCustomLanguage] = useState("Legendado");
  const [customPoster, setCustomPoster] = useState("");
  const [customOverview, setCustomOverview] = useState("");

  const fetchAnimes = useCallback(async () => {
    try {
      const res = await fetch(mediaOrigin(location.origin) + "/api/animes", {
        cache: "no-store",
      });
      if (!res.ok) throw Error("Falha ao carregar animes.");
      const json = await res.json();
      updateData(json);
      setError("");
    } catch {
      setError("Não foi possível carregar os animes do Drive agora.");
    } finally {
      setLoading(false);
    }
  }, [updateData]);

  useEffect(() => {
    fetchAnimes();
  }, [fetchAnimes]);

  const animes = useMemo(() => data.animes || [], [data.animes]);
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
    if (selected) {
      const firstSeason = selected.seasons?.[0] ?? 1;
      setSeason((prev) =>
        selected.seasons?.includes(prev) ? prev : firstSeason,
      );
    }
  }, [selected]);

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
        await fetchAnimes();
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

  // Tela de detalhes do anime selecionado + lista de episódios
  if (selected) {
    const firstEp = selected.episodes?.[0];
    return (
      <main className="animePage animeDetailPage">
        <button
          className="animeBackBtn"
          onClick={() => {
            setSelectedId(null);
            setError("");
          }}
        >
          <ArrowLeft size={18} />
          Voltar aos animes
        </button>

        <section className="animeHero">
          {selected.backdrop && (
            <img
              className="animeHeroBg"
              src={selected.backdrop}
              alt=""
              aria-hidden="true"
            />
          )}
          <div className="animeHeroShade" aria-hidden="true" />
          <div className="animeHeroContent">
            <div className="animeHeroPoster">
              <Poster anime={selected} />
            </div>
            <div className="animeHeroMeta">
              <div className="eyebrow">
                <span>///</span> ANIME · CINE POMPEIA
              </div>
              <h2>{selected.title}</h2>
              <div className="animeBadges">
                {selected.year && <span>{selected.year}</span>}
                {selected.language && <span>{selected.language}</span>}
                <span>
                  {selected.episodeCount}{" "}
                  {selected.episodeCount === 1 ? "episódio" : "episódios"}
                </span>
                {(selected.seasons?.length || 0) > 1 && (
                  <span>{selected.seasons.length} temporadas</span>
                )}
                {selected.subtitleCount > 0 && (
                  <span className="animeSubBadge">
                    <Subtitles size={14} /> Legendas disponíveis
                  </span>
                )}
              </div>
              {selected.overview && (
                <p className="animeOverview">{selected.overview}</p>
              )}
              {firstEp && (
                <div className="animeHeroActions">
                  <button
                    className="primary"
                    onClick={() => playEpisode(firstEp, selected, false)}
                  >
                    <Play size={18} fill="currentColor" />
                    Assistir Episódio {firstEp.episode}
                  </button>
                  <button
                    className="secondary"
                    onClick={() => playEpisode(firstEp, selected, true)}
                  >
                    <UsersRound size={18} />
                    Assistir junto
                  </button>
                </div>
              )}
              {isAdmin && (
                <div className="animeAdminRow">
                  <button
                    className="animeDangerBtn"
                    disabled={busy}
                    onClick={() => handleRemove(selected)}
                  >
                    <Trash2 size={15} />
                    Remover da lista
                  </button>
                  <a
                    href={`https://drive.google.com/drive/folders/${selected.folderId}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="animeDriveLink"
                  >
                    Abrir pasta no Drive <ExternalLink size={14} />
                  </a>
                </div>
              )}
            </div>
          </div>
        </section>

        {(selected.seasons?.length || 0) > 0 && (
          <div className="animeSeasonTabs" role="tablist" aria-label="Temporadas">
            {selected.seasons.map((s) => {
              const count = (selected.episodes || []).filter(
                (ep) => ep.season === s,
              ).length;
              return (
                <button
                  key={s}
                  role="tab"
                  aria-selected={season === s}
                  className={season === s ? "active" : ""}
                  onClick={() => setSeason(s)}
                >
                  Temporada {s} · {count} {count === 1 ? "ep." : "eps."}
                </button>
              );
            })}
          </div>
        )}

        <section className="animeEpisodeSection">
          <div className="animeEpisodeHeader">
            <h3>
              Episódios{" "}
              <small>
                ({visibleEpisodes.length}{" "}
                {visibleEpisodes.length === 1 ? "disponível" : "disponíveis"})
              </small>
            </h3>
          </div>

          {!visibleEpisodes.length ? (
            <p className="animeEmptyHint">
              Nenhum arquivo de vídeo encontrado nesta pasta ainda. Adicione os
              episódios no Google Drive e clique em Sincronizar.
            </p>
          ) : (
            <ol className="animeEpisodeList">
              {visibleEpisodes.map((ep) => {
                const prog = progressByEp.get(ep.id);
                const pos = Number(prog?.position) || 0;
                const dur =
                  Number(prog?.duration) || (ep.minutes ? ep.minutes * 60 : 0);
                const pct =
                  dur > 0 && pos > 5
                    ? Math.min(100, Math.round((pos / dur) * 100))
                    : 0;
                const done = pct >= 90;
                const resume = pct > 0 && !done;
                const thumb = ep.still || selected.backdrop || selected.poster;
                return (
                  <li key={ep.id} className="animeEpisodeRow">
                    <div
                      className="animeEpThumb"
                      onClick={() => playEpisode(ep, selected, false)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          playEpisode(ep, selected, false);
                        }
                      }}
                    >
                      {thumb ? (
                        <img src={thumb} alt="" loading="lazy" />
                      ) : (
                        <div className="animeEpThumbFallback" />
                      )}
                      <span className="animeEpThumbNum">
                        {String(ep.episode).padStart(2, "0")}
                      </span>
                      <span className="animeEpThumbPlay" aria-hidden="true">
                        <Play size={16} fill="currentColor" />
                      </span>
                      {pct > 0 && (
                        <div
                          className="animeEpProgress"
                          title={
                            done
                              ? "Episódio assistido"
                              : `Parou em ${Math.floor(pos / 60)}:${String(
                                  Math.floor(pos % 60),
                                ).padStart(2, "0")} (${pct}%)`
                          }
                        >
                          <div
                            className={`animeEpProgressBar${
                              done ? " isDone" : ""
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      )}
                    </div>
                    <div className="animeEpInfo">
                      <strong>{ep.title}</strong>
                      <div className="animeEpMeta">
                        {ep.quality > 0 && <span>{ep.quality}p</span>}
                        {ep.minutes > 0 && (
                          <span>{formatDuration(ep.minutes)}</span>
                        )}
                        {done && (
                          <span className="animeDoneBadge">Assistido</span>
                        )}
                        {resume && (
                          <span className="animeResumeBadge">{pct}% visto</span>
                        )}
                        {ep.subtitles?.length > 0 && (
                          <span className="animeSubBadge">
                            <Subtitles size={13} />{" "}
                            {ep.subtitles.map((s) => s.label).join(" · ")}
                          </span>
                        )}
                        {ep.avi && <span className="animeWarnBadge">AVI</span>}
                      </div>
                    </div>
                    <div className="animeEpActions">
                      <button
                        className="primary"
                        onClick={() => playEpisode(ep, selected, false)}
                      >
                        <Play size={15} fill="currentColor" />
                        {resume ? "Continuar" : "Assistir"}
                      </button>
                      <button
                        className="secondary"
                        onClick={() => playEpisode(ep, selected, true)}
                        title="Abrir sala sincronizada para assistir junto"
                      >
                        <UsersRound size={15} />
                        <span>Junto</span>
                      </button>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      </main>
    );
  }

  return (
    <main className="animePage">
      <div className="animeIntro">
        <div>
          <div className="eyebrow">
            <span>///</span> CINE POMPEIA
          </div>
          <h2>Animes</h2>
        </div>
        <div className="animeHeaderActions">
          {isAdmin && (
            <button
              className="primary"
              onClick={() => {
                setShowImport((v) => !v);
                setError("");
              }}
            >
              <FolderPlus size={18} />
              Adicionar pasta do Drive
            </button>
          )}
          <button
            className="secondary"
            disabled={syncing}
            onClick={handleSync}
          >
            <RefreshCw size={17} className={syncing ? "spin" : ""} />
            {syncing
              ? "Sincronizando…"
              : isAdmin
                ? "Sincronizar Drive"
                : "Atualizar"}
          </button>
        </div>
      </div>

      {showImport && isAdmin && (
        <form className="animeImportCard" onSubmit={handleImport}>
          <div className="animeImportHead">
            <div>
              <strong>Importar anime inteiro por pasta do Drive</strong>
              <p>
                Cole o link de uma pasta com os episódios. O sistema detecta
                temporadas, capa (<code>capa.jpg</code> / <code>poster.png</code>),
                fundo (<code>fundo.jpg</code>) e legendas (<code>.srt</code> /{" "}
                <code>.vtt</code>) automaticamente.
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
              Título (opcional — usa o nome da pasta)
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
              <select
                value={customLanguage}
                onChange={(e) => setCustomLanguage(e.target.value)}
              >
                <option value="Legendado">Legendado</option>
                <option value="Dublado">Dublado</option>
                <option value="Dual Áudio">Dual Áudio</option>
              </select>
            </label>
            <label>
              URL da capa (opcional — se não houver capa.jpg na pasta)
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
              placeholder="Resumo curto do anime…"
              maxLength={600}
            />
          </label>
          <div className="animeImportFoot">
            <a
              href={DRIVE_ANIMES_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="animeDriveLink"
            >
              Abrir pasta Animes no Drive <ExternalLink size={14} />
            </a>
            <button className="primary" disabled={busy || !folderUrl.trim()}>
              {busy ? "Importando…" : "Importar pasta inteira"}
            </button>
          </div>
        </form>
      )}

      {animes.length > 0 && (
        <div className="animeForm">
          <label>
            <Search size={19} />
            <input
              aria-label="Pesquisar anime"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Pesquisar nos seus animes…"
            />
            {query && (
              <button
                type="button"
                className="animeClearSearch"
                aria-label="Limpar busca"
                onClick={() => setQuery("")}
              >
                <X size={16} />
              </button>
            )}
          </label>
        </div>
      )}

      {status && (
        <p className="animeStatusMsg" role="status">
          {status}
        </p>
      )}
      {error && <p role="alert">{error}</p>}

      {loading ? (
        <div className="animeStreamingGrid">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="animeCardSkeleton" aria-hidden="true" />
          ))}
        </div>
      ) : filteredAnimes.length > 0 ? (
        <section aria-label="Catálogo de animes">
          <div className="animeStreamingGrid">
            {filteredAnimes.map((anime) => {
              const eps = anime.episodes || [];
              let doneCount = 0;
              let latestResume = null;
              for (const ep of eps) {
                const row = progressByEp.get(ep.id);
                if (!row || !row.duration) continue;
                const pctEp = row.position / row.duration;
                if (pctEp >= 0.9 || row.done) {
                  doneCount++;
                } else if (row.position >= 10) {
                  if (!latestResume || (row.stamp || 0) > (latestResume.row.stamp || 0)) {
                    latestResume = { ep, row, pct: Math.min(99, Math.round(pctEp * 100)) };
                  }
                }
              }
              const overallPct = eps.length
                ? Math.min(
                    100,
                    Math.round(
                      ((doneCount + (latestResume ? latestResume.pct / 100 : 0)) /
                        eps.length) *
                        100,
                    ),
                  )
                : 0;
              return (
              <button
                key={anime.id}
                className="animePosterCard"
                onClick={() => setSelectedId(anime.id)}
              >
                <div className="animePosterWrap">
                  <Poster anime={anime} />
                  {anime.language && (
                    <span
                      className={`animeLangBadge ${
                        anime.language === "Dublado"
                          ? "isDub"
                          : anime.language === "Legendado"
                            ? "isLeg"
                            : ""
                      }`}
                    >
                      {anime.language === "Dublado"
                        ? "DUB"
                        : anime.language === "Legendado"
                          ? "LEG"
                          : anime.language}
                    </span>
                  )}
                  <span className="animeEpBadge">
                    {anime.episodeCount}{" "}
                    {anime.episodeCount === 1 ? "ep." : "eps."}
                  </span>
                  {(anime.seasons?.length || 0) > 1 && (
                    <span className="animeSeasonBadge">
                      {anime.seasons.length}T
                    </span>
                  )}
                  {latestResume && (
                    <span className="animeContinueBadge">
                      Continuar · E{String(latestResume.ep.episode).padStart(2, "0")} · {latestResume.pct}%
                    </span>
                  )}
                  {overallPct > 0 && (
                    <div className="animeEpProgress" aria-hidden="true">
                      <div
                        className={`animeEpProgressBar${
                          eps.length > 0 && doneCount >= eps.length ? " isDone" : ""
                        }`}
                        style={{ width: `${overallPct}%` }}
                      />
                    </div>
                  )}
                  <div className="animeCardOverlay" aria-hidden="true">
                    <span>
                      <Play size={22} fill="currentColor" />
                    </span>
                  </div>
                </div>
                <strong className="animeCardTitle">{anime.title}</strong>
                <small className="animeCardSub">
                  {[anime.year, anime.language].filter(Boolean).join(" · ") ||
                    "Ver episódios"}
                </small>
              </button>
              );
            })}
          </div>
        </section>
      ) : animes.length > 0 ? (
        <p className="animeEmptyHint" role="status">
          Nenhum anime encontrado para “{query}”.
        </p>
      ) : (
        <section className="animeEmptyState">
          <Sparkles size={32} />
          <h3>Seus animes selecionados aparecem aqui</h3>
          <p>
            Coloque cada anime em sua própria pasta dentro de{" "}
            <strong>Cine pompeia / Animes</strong> no Google Drive — ou clique
            em <strong>Adicionar pasta do Drive</strong> para importar tudo de
            uma vez, com episódios, capas e legendas organizados.
          </p>
          <div className="animeHeroActions">
            {isAdmin && (
              <button
                className="primary"
                onClick={() => setShowImport(true)}
              >
                <FolderPlus size={18} />
                Adicionar pasta do Drive
              </button>
            )}
            <a
              href={DRIVE_ANIMES_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="secondary animeLinkBtn"
            >
              Abrir pasta Animes no Drive <ExternalLink size={16} />
            </a>
          </div>
        </section>
      )}
    </main>
  );
}
