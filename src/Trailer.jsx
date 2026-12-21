import React, { useEffect, useRef, useState } from "react";
import { youtube } from "./youtube";
export function trailerId(movie) {
  return /^https:\/\/www\.youtube\.com\/watch\?v=([\w-]{11})$/.exec(
    movie.extra?.trailer,
  )?.[1];
}
export default function Trailer({ movie, preview = false, onFail }) {
  const id = trailerId(movie),
    host = useRef(),
    fail = useRef(onFail);
  fail.current = onFail;
  const [error, setError] = useState(false);
  useEffect(() => {
    let disposed = false,
      player;
    const failed = () => {
      if (!disposed) {
        setError(true);
        fail.current?.();
      }
    };
    const timer = setTimeout(failed, 16000);
    youtube()
      .then((YT) => {
        if (disposed || !host.current) return;
        const node = document.createElement("div");
        host.current.replaceChildren(node);
        player = new YT.Player(node, {
          host: "https://www.youtube-nocookie.com",
          videoId: id,
          width: "100%",
          height: "100%",
          playerVars: {
            origin: location.origin,
            autoplay: 1,
            mute: 1,
            playsinline: 1,
            controls: preview ? 0 : 1,
            rel: 0,
          },
          events: {
            onReady: ({ target }) => {
              if (disposed) return;
              target.mute();
              target.playVideo();
              const frame = target.getIframe();
              frame.title =
                (movie.extra?.trailerKind || "Trailer") + " de " + movie.title;
              if (preview) frame.tabIndex = -1;
            },
            onStateChange: ({ data }) => {
              if (data === 1 || (!preview && data === 5)) clearTimeout(timer);
              if (data === 0 && preview) failed();
            },
            onAutoplayBlocked: () => {
              if (preview) failed();
              else clearTimeout(timer);
            },
            onError: failed,
          },
        });
      })
      .catch(failed);
    return () => {
      disposed = true;
      clearTimeout(timer);
      player?.destroy();
    };
  }, [id, preview, movie.title]);
  return error ? (
    preview ? null : (
      <p role="status">Trailer indisponível no momento.</p>
    )
  ) : (
    <div ref={host} className={preview ? "clipPreview" : "clipDetail"} />
  );
}
