import { Star, Volume2, VolumeX } from "lucide-react";
import { getPlan, preparePlan } from "./playbackPlan";
import React, { memo, useEffect, useRef, useState } from "react";
import { mediaOrigin } from "./settings";

const origin = mediaOrigin(location.origin);
const SCENE_POINTS = [0.18, 0.38, 0.58, 0.78];

function sceneTime(duration, index, customScenes) {
  if (Array.isArray(customScenes) && customScenes.length > 0) {
    const t = Number(customScenes[index % customScenes.length]);
    if (Number.isFinite(t) && t >= 0) {
      return Number.isFinite(duration) && duration > 0
        ? Math.min(Math.max(0, duration - 5), t)
        : t;
    }
  }
  if (!Number.isFinite(duration) || duration <= 0) return 0;
  const target = duration * SCENE_POINTS[index % SCENE_POINTS.length];
  if (duration < 60) return Math.min(duration * 0.5, target);
  return Math.max(30, Math.min(duration - 30, target));
}

function getDirectPreviewUrl(movie) {
  const url = movie.previewUrl || movie.extra?.previewUrl;
  return typeof url === "string" && /^(https?:\/\/|\/)/.test(url) ? url : "";
}

function getCustomScenes(movie) {
  const scenes = movie.previewScenes || movie.extra?.previewScenes;
  return Array.isArray(scenes) && scenes.length > 0 ? scenes : null;
}

const previewUrlCache = new Map();
function cachePreviewUrl(id, url) {
  if (previewUrlCache.size >= 96) {
    previewUrlCache.delete(previewUrlCache.keys().next().value);
  }
  previewUrlCache.set(id, { url, until: Date.now() + 120000 });
}
function getCachedPreviewUrl(id) {
  const entry = previewUrlCache.get(id);
  if (!entry) return "";
  if (entry.until <= Date.now()) {
    previewUrlCache.delete(id);
    return "";
  }
  return entry.url;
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
  const videoRef = useRef(null);
  const initialSeekRef = useRef(false);
  const scrollAnchor = useRef({ y: 0, x: 0 });
  const [failed, mark] = useState([]);
  const art = [movie.poster, movie.backdrop].find(
    (url) => url && !failed.includes(url),
  );
  const [active, set] = useState(false);
  const [loading, load] = useState(false);
  const [ready, show] = useState(false);
  const [sceneIdx, setSceneIdx] = useState(0);

  const directPreviewUrl = getDirectPreviewUrl(movie);
  const customScenes = getCustomScenes(movie);
  const sceneCount = customScenes ? customScenes.length : SCENE_POINTS.length;
  const canStream =
    (!!directPreviewUrl || (!movie.avi && movie.roomDirect !== false)) &&
    !disabled;

  useEffect(() => {
    if (!active || !ready || disabled || directPreviewUrl) {
      setSceneIdx(0);
      return;
    }
    const id = setInterval(() => {
      setSceneIdx((i) => {
        const next = (i + 1) % sceneCount;
        const v = videoRef.current;
        if (canSeekScene(v)) {
          try {
            v.currentTime = sceneTime(v.duration, next, customScenes);
          } catch {}
        }
        return next;
      });
    }, 3500);
    return () => clearInterval(id);
  }, [active, ready, disabled, directPreviewUrl, sceneCount, customScenes]);

  const stop = () => {
    initialSeekRef.current = false;
    load(false);
    show(false);
    setSceneIdx(0);
    set(false);
    const v = videoRef.current;
    if (v) {
      v.pause();
      v.removeAttribute("src");
      v.load();
    }
  };

  const openWithHandoff = (target) => {
    if (ready) savePreviewHandoff(movie.id, sceneIdx, videoRef.current);
    stop();
    open(target, movie);
  };

  useEffect(() => {
    if (!active || !canStream) return;
    const abort = new AbortController();
    const route = "/api/play/" + movie.id;
    let stallTimer;
    scrollAnchor.current = { y: window.scrollY, x: window.scrollX };

    const attach = (src) => {
      const target = videoRef.current;
      if (!target || abort.signal.aborted) return;
      target.src = src;
    };

    load(true);
    stallTimer = setTimeout(() => load(false), 4500);

    if (directPreviewUrl) {
      attach(directPreviewUrl);
    } else {
      const cached = getCachedPreviewUrl(movie.id);
      if (cached) {
        attach(cached);
      } else {
        getPlan(movie.id)
          .then((plan) => {
            if (abort.signal.aborted) return;
            if (plan.converting || plan.drivePending) return load(false);
            const url = origin + route + (plan.compat ? "/compat.mp4" : "");
            cachePreviewUrl(movie.id, url);
            attach(url);
          })
          .catch(() => {
            if (!abort.signal.aborted) load(false);
          });
      }
    }

    const hide = () => {
      if (document.hidden) stop();
    };
    const onScroll = (e) => {
      if (e.target && e.target !== document && e.target !== window) {
        if (e.target.classList?.contains("rail")) {
          stop();
          return;
        }
      }
      const dy = Math.abs(window.scrollY - scrollAnchor.current.y);
      const dx = Math.abs(window.scrollX - scrollAnchor.current.x);
      if (dy > 20 || dx > 20) stop();
    };
    const onResize = () => stop();

    document.addEventListener("visibilitychange", hide);
    window.addEventListener("blur", stop);
    window.addEventListener("resize", onResize, { passive: true });
    window.addEventListener("scroll", onScroll, {
      passive: true,
      capture: true,
    });
    return () => {
      clearTimeout(stallTimer);
      abort.abort();
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("blur", stop);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll, { capture: true });
      const el = videoRef.current;
      if (el) {
        el.pause();
        el.removeAttribute("src");
        el.load();
      }
    };
  }, [active, canStream, directPreviewUrl, movie.id]);

  const handleEnter = (e) => {
    if (
      canStream &&
      e.pointerType !== "touch" &&
      !navigator.connection?.saveData &&
      matchMedia("(hover: hover)").matches
    ) {
      if (!directPreviewUrl) preparePlan(movie);
      set(true);
    }
  };

  const playPreviewVideo = (e) => {
    const v = e.currentTarget;
    if (directPreviewUrl) {
      initialSeekRef.current = false;
    } else {
      const target = sceneTime(v.duration, 0, customScenes);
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
      className={"card" + (ready && !disabled ? " previewing" : "")}
      onPointerEnter={handleEnter}
      onPointerLeave={stop}
      onMouseLeave={stop}
      onPointerCancel={stop}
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
        {active && movie.backdrop && !failed.includes(movie.backdrop) && (
          <img
            className="coverBackdrop"
            src={movie.backdrop}
            alt=""
            decoding="async"
            aria-hidden="true"
          />
        )}
        {active && canStream && (
          <video
            ref={videoRef}
            muted
            loop={!!directPreviewUrl}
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
              initialSeekRef.current = false;
              load(false);
              show(false);
            }}
            onEnded={stop}
          />
        )}
        {loading && !ready && (
          <span className="preview-wait" aria-hidden="true" />
        )}
        {ready && !directPreviewUrl && !disabled && (
          <div className="sceneBars" aria-hidden="true">
            {Array.from({ length: sceneCount }, (_, i) => (
              <span key={i} className={i === sceneIdx ? "active" : ""} />
            ))}
          </div>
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

  const directPreviewUrl = getDirectPreviewUrl(movie);
  const customScenes = getCustomScenes(movie);
  const sceneCount = customScenes ? customScenes.length : SCENE_POINTS.length;
  const art = [movie.backdrop, movie.poster].find(
    (url) => url && !failedArt.includes(url),
  );
  const canStream =
    (!!directPreviewUrl || (!movie.avi && movie.roomDirect !== false)) &&
    !videoFailed &&
    !navigator.connection?.saveData &&
    !matchMedia("(prefers-reduced-motion: reduce)").matches;

  const jumpScene = (idx) => {
    setSceneIdx(idx);
    const v = videoRef.current;
    if (canSeekScene(v)) {
      try {
        v.currentTime = sceneTime(v.duration, idx, customScenes);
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
    if (!ready || directPreviewUrl) return;
    const id = setInterval(() => {
      setSceneIdx((i) => {
        const next = (i + 1) % sceneCount;
        const v = videoRef.current;
        if (canSeekScene(v)) {
          try {
            v.currentTime = sceneTime(v.duration, next, customScenes);
          } catch {}
        }
        return next;
      });
    }, 5000);
    return () => clearInterval(id);
  }, [ready, directPreviewUrl, sceneCount, customScenes]);

  useEffect(() => {
    if (!canStream) return;
    const el = videoRef.current;
    if (!el) return;
    const abort = new AbortController();
    let stallTimer;
    setLoading(true);
    stallTimer = setTimeout(() => setLoading(false), 4500);
    if (directPreviewUrl) {
      el.src = directPreviewUrl;
    } else {
      const cached = getCachedPreviewUrl(movie.id);
      if (cached) {
        el.src = cached;
      } else {
        getPlan(movie.id)
          .then((plan) => {
            if (abort.signal.aborted) return;
            if (plan.converting || plan.drivePending) {
              setLoading(false);
              return;
            }
            const url =
              origin +
              "/api/play/" +
              movie.id +
              (plan.compat ? "/compat.mp4" : "");
            cachePreviewUrl(movie.id, url);
            el.src = url;
          })
          .catch(() => {
            if (!abort.signal.aborted) {
              setLoading(false);
              setVideoFailed(true);
            }
          });
      }
    }
    return () => {
      abort.abort();
      clearTimeout(stallTimer);
      el.pause();
      el.removeAttribute("src");
      el.load();
    };
  }, [movie.id, canStream, directPreviewUrl]);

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
            if (directPreviewUrl) {
              initialSeekRef.current = false;
            } else {
              const target =
                h &&
                h.currentTime > 0 &&
                Number.isFinite(v.duration) &&
                h.currentTime < v.duration - 5
                  ? h.currentTime
                  : sceneTime(
                      v.duration,
                      h ? h.sceneIdx : sceneIdx,
                      customScenes,
                    );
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
            initialSeekRef.current = false;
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
          {!directPreviewUrl && (
            <div
              className="sceneBars modal"
              role="tablist"
              aria-label="Cenas do filme"
            >
              {Array.from({ length: sceneCount }, (_, i) => (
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
          )}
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
