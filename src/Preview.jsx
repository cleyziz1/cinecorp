import { Star, Volume2, VolumeX } from "lucide-react";
import { getPlan, preparePlan } from "./playbackPlan";
import React, { memo, useEffect, useRef, useState } from "react";
import { mediaOrigin } from "./settings";
import { trailerId } from "./Trailer";
import { youtube } from "./Lives";

const origin = mediaOrigin(location.origin);
const TRAILER_START = 18;
const SCENE_POINTS = [0.18, 0.38, 0.58, 0.78];

function sceneTime(duration, index) {
  if (!Number.isFinite(duration) || duration <= 0) return 0;
  const target = duration * SCENE_POINTS[index % SCENE_POINTS.length];
  if (duration < 60) return Math.min(duration * 0.5, target);
  return Math.max(30, Math.min(duration - 30, target));
}

// Pré-aquece a API do YouTube uma única vez para acelerar o primeiro hover.
let ytWarmed = false;
function warmYoutube() {
  if (ytWarmed) return;
  ytWarmed = true;
  youtube().catch(() => {
    ytWarmed = false;
  });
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
  const ytHostRef = useRef(null);
  const initialSeekRef = useRef(false);
  const scrollAnchor = useRef({ y: 0, x: 0 });
  const [failed, mark] = useState([]);
  const art = [movie.poster, movie.backdrop].find(
    (url) => url && !failed.includes(url),
  );
  const [active, set] = useState(false);
  const [loading, load] = useState(false);
  const [ready, show] = useState(false);
  const [trailerReady, setTrailerReady] = useState(false);
  const [trailerFailed, setTrailerFailed] = useState(false);
  const [sceneIdx, setSceneIdx] = useState(0);

  const ytId = trailerId(movie);
  const canUseTrailer = !!ytId && !trailerFailed && !disabled;
  const canStreamDrive =
    (!ytId || trailerFailed) &&
    !movie.avi &&
    movie.roomDirect !== false &&
    !disabled;
  const canPreview = canUseTrailer || canStreamDrive;

  useEffect(() => {
    if (!active || !canStreamDrive || !ready || disabled) {
      setSceneIdx(0);
      return;
    }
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
    }, 3500);
    return () => clearInterval(id);
  }, [active, canStreamDrive, ready, disabled]);

  const stop = () => {
    initialSeekRef.current = false;
    load(false);
    show(false);
    setTrailerReady(false);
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
    if (ready && canStreamDrive) {
      savePreviewHandoff(movie.id, sceneIdx, videoRef.current);
    }
    stop();
    open(target, movie);
  };

  useEffect(() => {
    if (!active || !canPreview) return;
    scrollAnchor.current = { y: window.scrollY, x: window.scrollX };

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

    if (canUseTrailer) {
      let disposed = false;
      let player;
      const failTimer = setTimeout(() => {
        if (!disposed) setTrailerFailed(true);
      }, 9000);
      youtube()
        .then((YT) => {
          if (disposed || !ytHostRef.current) return;
          const node = document.createElement("div");
          ytHostRef.current.replaceChildren(node);
          player = new YT.Player(node, {
            host: "https://www.youtube-nocookie.com",
            videoId: ytId,
            width: "100%",
            height: "100%",
            playerVars: {
              origin: location.origin,
              autoplay: 1,
              mute: 1,
              playsinline: 1,
              controls: 0,
              rel: 0,
              modestbranding: 1,
              iv_load_policy: 3,
              disablekb: 1,
              fs: 0,
              start: TRAILER_START,
              end: 95,
              loop: 1,
              playlist: ytId,
            },
            events: {
              onReady: ({ target }) => {
                if (disposed) return;
                target.mute();
                target.playVideo();
                const frame = target.getIframe();
                if (frame) {
                  frame.tabIndex = -1;
                  frame.title = "";
                }
              },
              onStateChange: ({ data }) => {
                if (disposed) return;
                // Só revela o iframe quando o vídeo realmente começou a reproduzir (sem tela preta).
                if (data === 1) {
                  clearTimeout(failTimer);
                  setTrailerReady(true);
                }
              },
              onAutoplayBlocked: () => {
                if (!disposed) setTrailerFailed(true);
              },
              onError: () => {
                if (!disposed) setTrailerFailed(true);
              },
            },
          });
        })
        .catch(() => {
          if (!disposed) setTrailerFailed(true);
        });
      return () => {
        disposed = true;
        clearTimeout(failTimer);
        document.removeEventListener("visibilitychange", hide);
        window.removeEventListener("blur", stop);
        window.removeEventListener("resize", onResize);
        window.removeEventListener("scroll", onScroll, { capture: true });
        try {
          player?.destroy();
        } catch {}
      };
    }

    const abort = new AbortController();
    const route = "/api/play/" + movie.id;
    let stallTimer;

    const attach = (src) => {
      const target = videoRef.current;
      if (!target || abort.signal.aborted) return;
      target.src = src;
    };

    load(true);
    stallTimer = setTimeout(() => load(false), 4500);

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
  }, [active, canPreview, canUseTrailer, ytId, movie.id]);

  const handleEnter = (e) => {
    if (
      canPreview &&
      e.pointerType !== "touch" &&
      !navigator.connection?.saveData &&
      matchMedia("(hover: hover)").matches
    ) {
      if (canUseTrailer) warmYoutube();
      else preparePlan(movie);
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

  const isPreviewing = (ready || trailerReady) && !disabled;

  return (
    <article
      className={"card" + (isPreviewing ? " previewing" : "")}
      onPointerEnter={handleEnter}
      onPointerLeave={stop}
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
        {active && canUseTrailer && (
          <>
            {movie.backdrop && !failed.includes(movie.backdrop) && (
              <img
                className="coverBackdrop"
                src={movie.backdrop}
                alt=""
                decoding="async"
                aria-hidden="true"
              />
            )}
            <div
              ref={ytHostRef}
              className={"coverTrailer" + (trailerReady ? " ready" : "")}
              aria-hidden="true"
            />
          </>
        )}
        {active && canStreamDrive && (
          <video
            ref={videoRef}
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
              initialSeekRef.current = false;
              load(false);
              show(false);
            }}
            onEnded={stop}
          />
        )}
        {loading && !ready && !canUseTrailer && (
          <span className="preview-wait" aria-hidden="true" />
        )}
        {ready && canStreamDrive && !disabled && (
          <div className="sceneBars" aria-hidden="true">
            {SCENE_POINTS.map((_, i) => (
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
  const ytHostRef = useRef(null);
  const ytPlayerRef = useRef(null);
  const handoffRef = useRef(null);
  const initialSeekRef = useRef(false);
  const [failedArt, setFailedArt] = useState([]);
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [sound, setSound] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const [trailerFailed, setTrailerFailed] = useState(false);
  const [sceneIdx, setSceneIdx] = useState(() => {
    const h = takePreviewHandoff(movie.id);
    handoffRef.current = h;
    return h ? h.sceneIdx : 0;
  });

  const art = [movie.backdrop, movie.poster].find(
    (url) => url && !failedArt.includes(url),
  );
  const reduced =
    navigator.connection?.saveData ||
    matchMedia("(prefers-reduced-motion: reduce)").matches;
  const ytId = trailerId(movie);
  const useTrailer = !!ytId && !trailerFailed && !reduced;
  const canStream =
    !useTrailer &&
    !movie.avi &&
    movie.roomDirect !== false &&
    !videoFailed &&
    !reduced;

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
    setTrailerFailed(false);
    setSound(false);
    setSceneIdx(h ? h.sceneIdx : 0);
    setFailedArt([]);
  }, [movie.id]);

  // Trailer oficial via YouTube IFrame API (permite ativar/silenciar som)
  useEffect(() => {
    if (!useTrailer) return;
    let disposed = false;
    let player;
    const failTimer = setTimeout(() => {
      if (!disposed) setTrailerFailed(true);
    }, 10000);

    youtube()
      .then((YT) => {
        if (disposed || !ytHostRef.current) return;
        const node = document.createElement("div");
        ytHostRef.current.replaceChildren(node);
        player = new YT.Player(node, {
          host: "https://www.youtube-nocookie.com",
          videoId: ytId,
          width: "100%",
          height: "100%",
          playerVars: {
            origin: location.origin,
            autoplay: 1,
            mute: 1,
            playsinline: 1,
            controls: 0,
            rel: 0,
            modestbranding: 1,
            iv_load_policy: 3,
            start: TRAILER_START,
            loop: 1,
            playlist: ytId,
          },
          events: {
            onReady: ({ target }) => {
              if (disposed) return;
              ytPlayerRef.current = target;
              target.mute();
              target.playVideo();
            },
            onStateChange: ({ data }) => {
              if (disposed) return;
              if (data === 1) {
                clearTimeout(failTimer);
                setReady(true);
              }
            },
            onAutoplayBlocked: () => {
              if (!disposed) setTrailerFailed(true);
            },
            onError: () => {
              if (!disposed) setTrailerFailed(true);
            },
          },
        });
      })
      .catch(() => {
        if (!disposed) setTrailerFailed(true);
      });

    return () => {
      disposed = true;
      clearTimeout(failTimer);
      ytPlayerRef.current = null;
      try {
        player?.destroy();
      } catch {}
    };
  }, [useTrailer, ytId]);

  useEffect(() => {
    if (useTrailer) {
      const p = ytPlayerRef.current;
      if (!p) return;
      try {
        if (sound) p.unMute();
        else p.mute();
      } catch {}
      return;
    }
    const el = videoRef.current;
    if (el) el.muted = !sound;
  }, [sound, ready, useTrailer]);

  useEffect(() => {
    if (!canStream || !ready) return;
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
  }, [canStream, ready]);

  useEffect(() => {
    if (!canStream) return;
    const el = videoRef.current;
    if (!el) return;
    const abort = new AbortController();
    let stallTimer;
    setLoading(true);
    stallTimer = setTimeout(() => setLoading(false), 4500);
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
    return () => {
      abort.abort();
      clearTimeout(stallTimer);
      el.pause();
      el.removeAttribute("src");
      el.load();
    };
  }, [movie.id, canStream]);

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
      {useTrailer && (
        <div
          ref={ytHostRef}
          className={"modalTrailerWrap" + (ready ? " ready" : "")}
          aria-hidden="true"
        />
      )}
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
            initialSeekRef.current = false;
            setLoading(false);
            setVideoFailed(true);
          }}
        />
      )}
      {loading && !ready && canStream && (
        <span className="preview-wait" aria-hidden="true" />
      )}
      {ready && (
        <>
          {canStream && (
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
