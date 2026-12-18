import Trailer, { trailerId } from "./Trailer";
import { Star } from "lucide-react";
import { getPlan } from "./playbackPlan";
import React, { useEffect, useRef, useState } from "react";
import { mediaOrigin } from "./settings";
const origin = mediaOrigin(location.origin);

export default function Preview({
  movie,
  open,
  children,
  disabled,
  favorite,
  toggleFavorite,
}) {
  const [clip, setClip] = useState(false);
  const video = useRef();
  const [failed, mark] = useState([]);
  const art = [movie.poster, movie.backdrop].find(
    (url) => url && !failed.includes(url),
  );
  const [active, set] = useState(false);
  const [loading, load] = useState(false);
  const [ready, show] = useState(false);
  const stop = () => {
    setClip(false);
    load(false);
    set(false);
    show(false);
  };
  useEffect(() => {
    if (!active || disabled) return;
    const el = video.current,
      abort = new AbortController();
    const route = "/api/play/" + movie.id;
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
        el.src = origin + route + (plan.compat ? "/compat.mp4" : "");
      } catch {
        if (!abort.signal.aborted) stop();
      }
    }, 550);
    const hide = () => {
      if (document.hidden) stop();
    };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("blur", stop);
    return () => {
      clearTimeout(timer);
      abort.abort();
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("blur", stop);
      if (!el) return;
      el.pause();
      el.removeAttribute("src");
      el.load();
    };
  }, [active, disabled, movie.id, movie.extra?.trailer]);
  return (
    <article
      className={"card" + (ready && !disabled ? " previewing" : "")}

      onPointerEnter={(e) => {
        if (
          !disabled &&
          e.pointerType === "mouse" &&
          !navigator.connection?.saveData &&
          matchMedia(
            "(hover: hover) and (prefers-reduced-motion: no-preference)",
          ).matches
        )
          set(true);
      }}
      onPointerLeave={stop}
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
        {active && !disabled && clip && (
          <Trailer movie={movie} preview onFail={stop} />
        )}
        {active && !disabled && !trailerId(movie) && (
          <video
            ref={video}
            muted
            playsInline
            aria-hidden="true"
            onLoadedMetadata={(e) => {
              const v = e.currentTarget;
              v.currentTime = Math.min(120, v.duration * 0.12);
              v.play().catch(stop);
            }}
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

        {loading && !ready && !disabled && (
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
    </article>
  );
}
