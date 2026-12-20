import Trailer, { trailerId } from "./Trailer";
import { Star, Play, Check, Plus, ChevronDown } from "lucide-react";
import { getPlan, preparePlan } from "./playbackPlan";
import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { mediaOrigin } from "./settings";
const origin = mediaOrigin(location.origin);
const fmtDuration = (m) =>
  m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}min` : `${m} min`;

export default function Preview({
  movie,
  open,
  children,
  disabled,
  favorite,
  toggleFavorite,
}) {
  const cardRef = useRef();
  const closeTimer = useRef();
  const [clip, setClip] = useState(false);
  const video = useRef();
  const portalVideo = useRef();
  const [failed, mark] = useState([]);
  const art = [movie.poster, movie.backdrop].find(
    (url) => url && !failed.includes(url),
  );
  const [active, set] = useState(false);
  const [rect, setRect] = useState(null);
  const [loading, load] = useState(false);
  const [ready, show] = useState(false);
  const expanded = !!(active && rect && !disabled);
  const stop = () => {
    clearTimeout(closeTimer.current);
    setClip(false);
    load(false);
    set(false);
    setRect(null);
    show(false);
  };
  const scheduleStop = () => {
    clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(stop, 80);
  };
  const cancelStop = () => {
    clearTimeout(closeTimer.current);
  };
  useEffect(() => () => clearTimeout(closeTimer.current), []);
  useEffect(() => {
    if (!active || disabled) return;
    const abort = new AbortController();
    const route = "/api/play/" + movie.id;
    const expandTimer = setTimeout(() => {
      const box = cardRef.current?.getBoundingClientRect();
      if (!box || box.width === 0) return;
      const w = Math.min(340, Math.max(280, Math.round(box.width * 1.48)));
      const h = Math.round((w * 9) / 16) + 108;
      const cx = box.left + box.width / 2;
      const cy = box.top + box.height * 0.46;
      const left = Math.max(
        16,
        Math.min(window.innerWidth - w - 16, cx - w / 2),
      );
      const top = Math.max(
        16,
        Math.min(window.innerHeight - h - 16, cy - h / 2),
      );
      setRect({ left, top, width: w });
    }, 220);
    const timer = setTimeout(async () => {
      try {
        if (trailerId(movie)) {
          setClip(true);
          return;
        }
        load(true);
        const plan = await getPlan(movie.id);
        if (abort.signal.aborted) return;
        if (plan.converting) return stop();
        const target = portalVideo.current || video.current;
        if (target)
          target.src = origin + route + (plan.compat ? "/compat.mp4" : "");
      } catch {
        if (!abort.signal.aborted) stop();
      }
    }, 480);
    const hide = () => {
      if (document.hidden) stop();
    };
    const onScroll = () => stop();
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("blur", stop);
    window.addEventListener("scroll", onScroll, {
      passive: true,
      capture: true,
    });
    return () => {
      clearTimeout(expandTimer);
      clearTimeout(timer);
      abort.abort();
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("blur", stop);
      window.removeEventListener("scroll", onScroll, { capture: true });
      for (const el of [video.current, portalVideo.current]) {
        if (!el) continue;
        el.pause();
        el.removeAttribute("src");
        el.load();
      }
    };
  }, [active, disabled, movie.id, movie.extra?.trailer]);
  const handleEnter = (e) => {
    cancelStop();
    if (
      !disabled &&
      e.pointerType === "mouse" &&
      !navigator.connection?.saveData &&
      matchMedia("(hover: hover) and (prefers-reduced-motion: no-preference)")
        .matches
    ) {
      preparePlan(movie);
      set(true);
    }
  };
  const playPreviewVideo = (e) => {
    const v = e.currentTarget;
    if (Number.isFinite(v.duration) && v.duration > 0)
      v.currentTime = Math.min(120, v.duration * 0.12);
    v.play().catch(stop);
  };
  return (
    <article
      ref={cardRef}
      className={
        "card" +
        (ready && !disabled ? " previewing" : "") +
        (expanded ? " expanded" : "")
      }
      onPointerEnter={handleEnter}
      onPointerLeave={scheduleStop}
      onPointerCancel={stop}
    >
      <button
        className="cardOpen"
        aria-label={movie.title}
        onClick={() => {
          stop();
          open("info", movie);
        }}
      ></button>
      <div>
        {art ? (
          <img
            loading="lazy"
            src={art}
            onError={() => mark((prev) => [...prev, art])}
            alt={movie.title}
          />
        ) : (
          <span className="missing-cover">{movie.title}</span>
        )}
        {active && !disabled && clip && !expanded && (
          <Trailer movie={movie} preview onFail={stop} />
        )}
        {active && !disabled && !trailerId(movie) && !expanded && (
          <video
            ref={video}
            muted
            playsInline
            aria-hidden="true"
            onLoadedMetadata={playPreviewVideo}
            onPlaying={() => show(true)}
            onError={stop}
            onEnded={stop}
            onTimeUpdate={(e) => {
              const v = e.currentTarget;
              if (v.currentTime >= Math.min(120, v.duration * 0.12) + 12)
                stop();
            }}
          />
        )}
        {(!clip || disabled) && children}

        {loading && !ready && !disabled && !expanded && (
          <span className="preview-wait" aria-hidden="true" />
        )}
      </div>
      <button
        className="quickStar"
        aria-label={
          (favorite ? "Remover dos favoritos: " : "Favoritar: ") + movie.title
        }
        aria-pressed={!!favorite}
        onClick={toggleFavorite}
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
            className="nfCard"
            style={{
              left: rect.left + "px",
              top: rect.top + "px",
              width: rect.width + "px",
            }}
            aria-label={"Prévia de " + movie.title}
            onPointerEnter={cancelStop}
            onPointerLeave={scheduleStop}
          >
            <div
              className="nfStage"
              onClick={() => {
                stop();
                open("info", movie);
              }}
            >
              {(movie.backdrop || art) && (
                <img alt="" src={movie.backdrop || art} />
              )}
              {clip && <Trailer movie={movie} preview onFail={stop} />}
              {!trailerId(movie) && (
                <video
                  ref={portalVideo}
                  className={ready ? "ready" : ""}
                  muted
                  playsInline
                  aria-hidden="true"
                  onLoadedMetadata={playPreviewVideo}
                  onPlaying={() => show(true)}
                  onError={stop}
                  onEnded={stop}
                  onTimeUpdate={(e) => {
                    const v = e.currentTarget;
                    if (v.currentTime >= Math.min(120, v.duration * 0.12) + 12)
                      stop();
                  }}
                />
              )}
              {loading && !ready && (
                <span className="preview-wait" aria-hidden="true" />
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
                    stop();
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
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleFavorite();
                  }}
                >
                  {favorite ? <Check size={17} /> : <Plus size={17} />}
                </button>
                <button
                  type="button"
                  className="nfCircle nfMore"
                  aria-label={"Mais detalhes de " + movie.title}
                  onClick={(e) => {
                    e.stopPropagation();
                    stop();
                    open("info", movie);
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
