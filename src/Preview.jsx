import {
  Star,
  Play,
  Check,
  Plus,
  ChevronDown,
  Volume2,
  VolumeX,
} from "lucide-react";
import { getPlan, preparePlan } from "./playbackPlan";
import React, { memo, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { mediaOrigin } from "./settings";

const origin = mediaOrigin(location.origin);
const fmtDuration = (m) =>
  m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}min` : `${m} min`;
const SCENE_POINTS = [0.18, 0.38, 0.58, 0.78];
function sceneTime(duration, index) {
  if (!Number.isFinite(duration) || duration <= 0) return 0;
  const target = duration * SCENE_POINTS[index % SCENE_POINTS.length];
  if (duration < 60) return Math.min(duration * 0.5, target);
  return Math.max(30, Math.min(duration - 30, target));
}
const previewHandoff = new Map();
function savePreviewHandoff(id, sceneIdx, video) {
  const currentTime =
    video && Number.isFinite(video.currentTime) && video.currentTime > 0
      ? video.currentTime
      : 0;
  previewHandoff.set(id, { sceneIdx, currentTime, updatedAt: Date.now() });
}
function takePreviewHandoff(id) {
  const entry = previewHandoff.get(id);
  previewHandoff.delete(id);
  if (!entry || Date.now() - entry.updatedAt > 30000) return null;
  return entry;
}
function canSeekScene(v) {
  return (
    !!v &&
    Number.isFinite(v.duration) &&
    v.duration > 30 &&
    !v.seeking &&
    v.seekable?.length > 0
  );
}

function Preview({
  movie,
  open,
  children,
  disabled,
  favorite,
  toggleFavorite,
}) {
  const cardRef = useRef();
  const closeTimer = useRef();
  const exitTimer = useRef();
  const portalVideo = useRef();
  const initialSeekRef = useRef(false);
  const scrollAnchor = useRef({ y: 0, x: 0 });
  const [failed, mark] = useState([]);
  const art = [movie.poster, movie.backdrop].find(
    (url) => url && !failed.includes(url),
  );
  const [active, set] = useState(false);
  const [rect, setRect] = useState(null);
  const [closing, setClosing] = useState(false);
  const [loading, load] = useState(false);
  const [ready, show] = useState(false);
  const [sceneIdx, setSceneIdx] = useState(0);
  const expanded = !!(active && rect && !disabled);

  useEffect(() => {
    if (!expanded || !ready) {
      setSceneIdx(0);
      return;
    }
    const id = setInterval(() => {
      setSceneIdx((i) => {
        const next = (i + 1) % SCENE_POINTS.length;
        const v = portalVideo.current;
        if (canSeekScene(v)) {
          try {
            v.currentTime = sceneTime(v.duration, next);
          } catch {}
        }
        return next;
      });
    }, 3500);
    return () => clearInterval(id);
  }, [expanded, ready]);

  const hardStop = () => {
    clearTimeout(closeTimer.current);
    clearTimeout(exitTimer.current);
    initialSeekRef.current = false;
    load(false);
    show(false);
    setClosing(false);
    set(false);
    setRect(null);
  };
  const openWithHandoff = (target) => {
    if (ready) savePreviewHandoff(movie.id, sceneIdx, portalVideo.current);
    hardStop();
    open(target, movie);
  };

  const stop = (immediate = false) => {
    clearTimeout(closeTimer.current);
    clearTimeout(exitTimer.current);
    initialSeekRef.current = false;
    load(false);
    show(false);
    const v = portalVideo.current;
    if (v) {
      v.pause();
      v.removeAttribute("src");
      v.load();
    }
    if (immediate || !rect) {
      hardStop();
      return;
    }
    setClosing(true);
    exitTimer.current = setTimeout(() => {
      setClosing(false);
      set(false);
      setRect(null);
    }, 150);
  };

  const scheduleStop = () => {
    clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => stop(false), 90);
  };

  const cancelStop = () => {
    clearTimeout(closeTimer.current);
    if (closing) {
      clearTimeout(exitTimer.current);
      setClosing(false);
    }
  };

  useEffect(
    () => () => {
      clearTimeout(closeTimer.current);
      clearTimeout(exitTimer.current);
    },
    [],
  );

  useEffect(() => {
    if (!active || disabled) return;
    const abort = new AbortController();
    const route = "/api/play/" + movie.id;
    let stallTimer;
    scrollAnchor.current = { y: window.scrollY, x: window.scrollX };

    const expandTimer = setTimeout(() => {
      const box = cardRef.current?.getBoundingClientRect();
      if (!box || box.width === 0) return;
      const w = Math.min(368, Math.max(300, Math.round(box.width * 1.58)));
      const h = Math.round((w * 9) / 16) + 96;
      const cx = box.left + box.width / 2;
      const cy = box.top + box.height * 0.44;
      const left = Math.max(
        16,
        Math.min(window.innerWidth - w - 16, cx - w / 2),
      );
      const top = Math.max(
        16,
        Math.min(window.innerHeight - h - 16, cy - h / 2),
      );
      const originX = Math.max(0, Math.min(w, cx - left));
      const originY = Math.max(0, Math.min(h, cy - top));
      scrollAnchor.current = { y: window.scrollY, x: window.scrollX };
      setClosing(false);
      setRect({
        left,
        top,
        width: w,
        origin: `${Math.round(originX)}px ${Math.round(originY)}px`,
      });
    }, 110);

    const timer = setTimeout(async () => {
      try {
        if (movie.avi || movie.roomDirect === false) return;
        load(true);
        // Se o stream não iniciar rápido, oculta o spinner e mantém a arte limpa.
        stallTimer = setTimeout(() => load(false), 4500);
        const plan = await getPlan(movie.id);
        if (abort.signal.aborted) return;
        if (plan.converting || plan.drivePending) return load(false);
        const target = portalVideo.current;
        if (target)
          target.src = origin + route + (plan.compat ? "/compat.mp4" : "");
      } catch {
        if (!abort.signal.aborted) load(false);
      }
    }, 140);

    const hide = () => {
      if (document.hidden) hardStop();
    };
    const onScroll = (e) => {
      if (e.target && e.target !== document && e.target !== window) {
        if (e.target.classList?.contains("rail")) {
          stop(false);
          return;
        }
      }
      const dy = Math.abs(window.scrollY - scrollAnchor.current.y);
      const dx = Math.abs(window.scrollX - scrollAnchor.current.x);
      if (dy > 14 || dx > 14) stop(false);
    };
    const onResize = () => hardStop();

    document.addEventListener("visibilitychange", hide);
    window.addEventListener("blur", hardStop);
    window.addEventListener("resize", onResize, { passive: true });
    window.addEventListener("scroll", onScroll, {
      passive: true,
      capture: true,
    });
    return () => {
      clearTimeout(expandTimer);
      clearTimeout(timer);
      clearTimeout(stallTimer);
      abort.abort();
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("blur", hardStop);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll, { capture: true });
      const el = portalVideo.current;
      if (el) {
        el.pause();
        el.removeAttribute("src");
        el.load();
      }
    };
  }, [active, disabled, movie.id, movie.avi, movie.roomDirect]);

  const handleEnter = (e) => {
    cancelStop();
    if (
      !disabled &&
      e.pointerType !== "touch" &&
      !navigator.connection?.saveData &&
      matchMedia("(hover: hover)").matches
    ) {
      preparePlan(movie);
      set(true);
    }
  };

  const playPreviewVideo = (e) => {
    const v = e.currentTarget;
    const target = sceneTime(v.duration, 0);
    if (target > 0) {
      initialSeekRef.current = true;
      try {
        v.currentTime = target;
      } catch {
        initialSeekRef.current = false;
      }
    } else {
      initialSeekRef.current = false;
    }
    v.play().catch(() => {
      initialSeekRef.current = false;
      load(false);
      show(false);
    });
  };

  const handleFavorite = (e) => {
    e.stopPropagation();
    toggleFavorite(movie.id);
  };

  return (
    <article
      ref={cardRef}
      className={
        "card" +
        (ready && !disabled ? " previewing" : "") +
        (expanded && !closing ? " expanded" : "")
      }
      onPointerEnter={handleEnter}
      onPointerLeave={scheduleStop}
      onPointerCancel={() => stop(true)}
    >
      <button
        className="cardOpen"
        aria-label={movie.title}
        onClick={() => openWithHandoff("info")}
      ></button>
      <div>
        {art ? (
          <img
            loading="lazy"
            decoding="async"
            src={art}
            onError={() => mark((prev) => [...prev, art])}
            alt={movie.title}
          />
        ) : (
          <span className="missing-cover">{movie.title}</span>
        )}
        {children}
      </div>
      <button
        className="quickStar"
        aria-label={
          (favorite ? "Remover dos favoritos: " : "Favoritar: ") + movie.title
        }
        aria-pressed={!!favorite}
        onClick={handleFavorite}
      >
        <Star size={21} fill={favorite ? "currentColor" : "none"} />
      </button>
      <b>{movie.title}</b>
      <small>
        {movie.year && movie.year + " · "}
        {movie.genres[0] || "Filme"}
      </small>
      {expanded &&
        createPortal(
          <div
            className={"nfCard" + (closing ? " closing" : "")}
            style={{
              left: rect.left + "px",
              top: rect.top + "px",
              width: rect.width + "px",
              transformOrigin: rect.origin,
            }}
            aria-label={"Prévia de " + movie.title}
            onPointerEnter={cancelStop}
            onPointerLeave={scheduleStop}
          >
            <div className="nfStage" onClick={() => openWithHandoff("info")}>
              {(movie.backdrop || art) && (
                <img alt="" decoding="async" src={movie.backdrop || art} />
              )}
              {!movie.avi && movie.roomDirect !== false && (
                <video
                  ref={portalVideo}
                  className={ready ? "ready" : ""}
                  muted
                  playsInline
                  preload="auto"
                  crossOrigin="anonymous"
                  aria-hidden="true"
                  onLoadedMetadata={playPreviewVideo}
                  onSeeked={(e) => {
                    if (initialSeekRef.current) {
                      initialSeekRef.current = false;
                      if (!e.currentTarget.paused) {
                        load(false);
                        show(true);
                      }
                    }
                  }}
                  onPlaying={() => {
                    if (!initialSeekRef.current) {
                      load(false);
                      show(true);
                    }
                  }}
                  onError={() => {
                    load(false);
                    show(false);
                  }}
                  onEnded={() => stop(false)}
                />
              )}
              {loading && !ready && (
                <span className="preview-wait" aria-hidden="true" />
              )}
              {ready && (
                <div className="sceneBars" aria-hidden="true">
                  {SCENE_POINTS.map((_, i) => (
                    <span key={i} className={i === sceneIdx ? "active" : ""} />
                  ))}
                </div>
              )}
              <span className="nfTitle">{movie.title}</span>
            </div>
            <div className="nfBody">
              <div className="nfActions">
                <button
                  type="button"
                  className="nfPlay"
                  aria-label={"Assistir " + movie.title}
                  onClick={(e) => {
                    e.stopPropagation();
                    hardStop();
                    open("play", movie);
                  }}
                >
                  <Play size={18} fill="currentColor" />
                </button>
                <button
                  type="button"
                  className="nfCircle"
                  aria-label={
                    (favorite ? "Remover dos favoritos: " : "Favoritar: ") +
                    movie.title
                  }
                  aria-pressed={!!favorite}
                  onClick={handleFavorite}
                >
                  {favorite ? <Check size={17} /> : <Plus size={17} />}
                </button>
                <button
                  type="button"
                  className="nfCircle nfMore"
                  aria-label={"Mais detalhes de " + movie.title}
                  onClick={(e) => {
                    e.stopPropagation();
                    openWithHandoff("info");
                  }}
                >
                  <ChevronDown size={18} />
                </button>
              </div>
              <div className="nfMeta">
                <span className="nfTag">Filme</span>
                {movie.rating && (
                  <strong>★ {String(movie.rating).replace(".", ",")}</strong>
                )}
                {movie.minutes > 0 && <span>{fmtDuration(movie.minutes)}</span>}
                {movie.qualityHeight > 0 && (
                  <span className="nfQuality">
                    {movie.qualityHeight >= 2160
                      ? "4K"
                      : movie.qualityHeight >= 1440
                        ? "2K"
                        : movie.qualityHeight >= 1080
                          ? "Full HD"
                          : "HD"}
                  </span>
                )}
              </div>
              {movie.genres?.length > 0 && (
                <small className="nfGenres">
                  {movie.genres.slice(0, 3).join(" • ")}
                </small>
              )}
            </div>
          </div>,
          document.body,
        )}
    </article>
  );
}

export function ModalPreview({ movie }) {
  const videoRef = useRef(null);
  const handoffRef = useRef(null);
  const initialSeekRef = useRef(false);
  const [failedArt, setFailedArt] = useState([]);
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [sound, setSound] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const [sceneIdx, setSceneIdx] = useState(() => {
    const h = takePreviewHandoff(movie.id);
    handoffRef.current = h;
    return h ? h.sceneIdx : 0;
  });
  const art = [movie.backdrop, movie.poster].find(
    (url) => url && !failedArt.includes(url),
  );
  const canStream =
    !movie.avi &&
    movie.roomDirect !== false &&
    !videoFailed &&
    !navigator.connection?.saveData &&
    !matchMedia("(prefers-reduced-motion: reduce)").matches;

  const jumpScene = (idx) => {
    setSceneIdx(idx);
    const v = videoRef.current;
    if (canSeekScene(v)) {
      try {
        v.currentTime = sceneTime(v.duration, idx);
      } catch {}
    }
  };

  const prevMovieId = useRef(movie.id);
  useEffect(() => {
    if (prevMovieId.current === movie.id) return;
    prevMovieId.current = movie.id;
    const h = takePreviewHandoff(movie.id);
    handoffRef.current = h;
    initialSeekRef.current = false;
    setReady(false);
    setLoading(false);
    setVideoFailed(false);
    setSound(false);
    setSceneIdx(h ? h.sceneIdx : 0);
    setFailedArt([]);
  }, [movie.id]);

  useEffect(() => {
    if (!ready) return;
    const id = setInterval(() => {
      setSceneIdx((i) => {
        const next = (i + 1) % SCENE_POINTS.length;
        const v = videoRef.current;
        if (canSeekScene(v)) {
          try {
            v.currentTime = sceneTime(v.duration, next);
          } catch {}
        }
        return next;
      });
    }, 5000);
    return () => clearInterval(id);
  }, [ready]);

  useEffect(() => {
    if (!canStream) return;
    const el = videoRef.current;
    if (!el) return;
    const abort = new AbortController();
    let stallTimer;
    setLoading(true);
    stallTimer = setTimeout(() => setLoading(false), 4500);
    getPlan(movie.id)
      .then((plan) => {
        if (abort.signal.aborted) return;
        if (plan.converting || plan.drivePending) {
          setLoading(false);
          return;
        }
        el.src =
          origin + "/api/play/" + movie.id + (plan.compat ? "/compat.mp4" : "");
      })
      .catch(() => {
        if (!abort.signal.aborted) {
          setLoading(false);
          setVideoFailed(true);
        }
      });
    return () => {
      abort.abort();
      clearTimeout(stallTimer);
      el.pause();
      el.removeAttribute("src");
      el.load();
    };
  }, [movie.id, canStream]);

  useEffect(() => {
    const el = videoRef.current;
    if (el) el.muted = !sound;
  }, [sound, ready]);

  return (
    <div className="modalPreview">
      {art ? (
        <img
          className="modalPreviewArt"
          src={art}
          alt=""
          decoding="async"
          onError={() => setFailedArt((prev) => [...prev, art])}
        />
      ) : null}
      {canStream && (
        <video
          ref={videoRef}
          className={ready ? "ready" : ""}
          muted={!sound}
          playsInline
          loop
          preload="auto"
          crossOrigin="anonymous"
          aria-hidden="true"
          onLoadedMetadata={(e) => {
            const v = e.currentTarget;
            const h = handoffRef.current;
            handoffRef.current = null;
            const target =
              h &&
              h.currentTime > 0 &&
              Number.isFinite(v.duration) &&
              h.currentTime < v.duration - 5
                ? h.currentTime
                : sceneTime(v.duration, h ? h.sceneIdx : sceneIdx);
            if (target > 0) {
              initialSeekRef.current = true;
              try {
                v.currentTime = target;
              } catch {
                initialSeekRef.current = false;
              }
            } else {
              initialSeekRef.current = false;
            }
            v.play().catch(() => {
              initialSeekRef.current = false;
              setLoading(false);
              setVideoFailed(true);
            });
          }}
          onSeeked={(e) => {
            if (initialSeekRef.current) {
              initialSeekRef.current = false;
              if (!e.currentTarget.paused) {
                setLoading(false);
                setReady(true);
              }
            }
          }}
          onPlaying={() => {
            if (!initialSeekRef.current) {
              setLoading(false);
              setReady(true);
            }
          }}
          onError={() => {
            setLoading(false);
            setVideoFailed(true);
          }}
        />
      )}
      {loading && !ready && (
        <span className="preview-wait" aria-hidden="true" />
      )}
      {ready && (
        <>
          <div
            className="sceneBars modal"
            role="tablist"
            aria-label="Cenas do filme"
          >
            {SCENE_POINTS.map((_, i) => (
              <button
                key={i}
                type="button"
                role="tab"
                aria-selected={i === sceneIdx}
                aria-label={`Cena ${i + 1}`}
                className={i === sceneIdx ? "active" : ""}
                onClick={() => jumpScene(i)}
              />
            ))}
          </div>
          <button
            type="button"
            className="modalPreviewSound"
            aria-label={sound ? "Silenciar prévia" : "Ativar som da prévia"}
            onClick={() => setSound((s) => !s)}
          >
            {sound ? <Volume2 size={18} /> : <VolumeX size={18} />}
          </button>
        </>
      )}
    </div>
  );
}

export default memo(Preview);
