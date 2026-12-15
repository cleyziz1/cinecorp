import React, { useEffect, useRef, useState } from "react";
import { mediaOrigin } from "./settings";
const origin = mediaOrigin(location.origin);

export default function Preview({ movie, open, children, disabled }) {
  const video = useRef();
  const [failed, mark] = useState([]);
  const art = [movie.poster, movie.backdrop].find(
    (url) => url && !failed.includes(url),
  );
  const [active, set] = useState(false);
  const [loading, load] = useState(false);
  const [ready, show] = useState(false);
  const stop = () => {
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
        load(true);
        const r = await fetch(route + "/plan", { signal: abort.signal });
        const plan = r.ok ? await r.json() : {};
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
      el.pause();
      el.removeAttribute("src");
      el.load();
    };
  }, [active, disabled, movie.id]);
  return (
    <button
      className={"card" + (ready && !disabled ? " previewing" : "")}
      aria-label={movie.title}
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
      onClick={() => {
        stop();
        open("info", movie);
      }}
    >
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
        {active && !disabled && (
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
        {children}
        {loading && !ready && !disabled && (
          <span className="preview-wait" aria-hidden="true" />
        )}
      </div>
      <b>{movie.title}</b>
      <small>
        {movie.year && movie.year + " · "}
        {movie.genres[0] || "Filme"}
      </small>
    </button>
  );
}
