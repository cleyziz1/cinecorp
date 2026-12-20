import React, { useEffect, useRef, useState } from "react";

export default function Timeline({
  src,
  videoRef,
  time,
  duration,
  disabled,
  seek,
  clock,
  preview,
}) {
  const dragging = useRef(false);
  const [target, setTarget] = useState(null);
  const [ratio, move] = useState(null);
  const [grid, setGrid] = useState(null);
  const [fallback, setFallback] = useState(false);
  const [liveReady, setLiveReady] = useState(false);
  const [liveSize, setLiveSize] = useState({ w: 192, h: 108 });
  const [requested, request] = useState(false);
  const visible = ratio !== null;
  const tile = grid
    ? Math.min(grid.count - 1, Math.floor(ratio * grid.count))
    : 0;
  const canvas = useRef(null);
  const probeRef = useRef(null);
  const frameCacheRef = useRef(new Map());
  const seekTimerRef = useRef(null);
  const pendingTimeRef = useRef(null);

  // Uma única transferência para todos os pontos da barra, só após interação.
  useEffect(() => {
    if (!requested) return;
    const controller = new AbortController();
    let image;
    async function load() {
      const response = await fetch(src, { signal: controller.signal });
      if (!response.ok) {
        if (!controller.signal.aborted) setFallback(true);
        return;
      }
      const [cols, rows, count] = (response.headers.get("x-storyboard") || "")
        .split(",")
        .map(Number);
      if (
        ![cols, rows, count].every((n) => Number.isInteger(n) && n > 0) ||
        count > cols * rows
      ) {
        if (!controller.signal.aborted) setFallback(true);
        return;
      }
      image = await createImageBitmap(await response.blob());
      if (
        controller.signal.aborted ||
        image.width % cols ||
        image.height % rows
      ) {
        image.close();
        if (!controller.signal.aborted) setFallback(true);
        return;
      }
      setGrid({
        image,
        cols,
        count,
        w: image.width / cols,
        h: image.height / rows,
      });
    }
    load().catch(() => {
      if (!controller.signal.aborted) setFallback(true);
    });
    return () => {
      controller.abort();
      image?.close();
    };
  }, [requested, src]);

  // Fallback ao vivo: quando o filme ainda não tem storyboard.jpg no Drive,
  // captura quadros reais do próprio stream sob demanda com cache em blocos de 5 s.
  useEffect(() => {
    if (!fallback || !requested || grid) return;
    const mainVideo = videoRef?.current;
    const mediaUrl = mainVideo?.currentSrc || mainVideo?.getAttribute("src");
    if (!mediaUrl || !/^https?:\/\//.test(mediaUrl)) return;

    const v = document.createElement("video");
    v.muted = true;
    v.playsInline = true;
    v.preload = "metadata";
    v.crossOrigin = "anonymous";
    v.src = mediaUrl;
    probeRef.current = v;

    const onMeta = () => {
      if (v.videoWidth > 0 && v.videoHeight > 0) {
        const w = 192;
        const h = Math.max(80, Math.round((w * v.videoHeight) / v.videoWidth));
        setLiveSize({ w, h });
      }
      if (pendingTimeRef.current != null && Number.isFinite(v.duration)) {
        try {
          v.currentTime = Math.min(
            Math.max(0, v.duration - 0.5),
            pendingTimeRef.current,
          );
        } catch {}
      }
    };
    const onSeeked = () => {
      if (!v.videoWidth || !v.videoHeight) return;
      const w = 192;
      const h = Math.max(80, Math.round((w * v.videoHeight) / v.videoWidth));
      const snap = document.createElement("canvas");
      snap.width = w;
      snap.height = h;
      try {
        snap.getContext("2d").drawImage(v, 0, 0, w, h);
      } catch {
        return;
      }
      const bucket = Math.floor((v.currentTime || 0) / 5);
      const cache = frameCacheRef.current;
      if (cache.size >= 48) cache.delete(cache.keys().next().value);
      cache.set(bucket, snap);
      setLiveSize({ w, h });
      setLiveReady(true);
      const ctx = canvas.current?.getContext("2d");
      if (ctx) {
        ctx.drawImage(snap, 0, 0, w, h);
      }
    };
    v.addEventListener("loadedmetadata", onMeta);
    v.addEventListener("seeked", onSeeked);
    return () => {
      clearTimeout(seekTimerRef.current);
      v.removeEventListener("loadedmetadata", onMeta);
      v.removeEventListener("seeked", onSeeked);
      v.pause();
      v.removeAttribute("src");
      v.load();
      probeRef.current = null;
      frameCacheRef.current.clear();
      setLiveReady(false);
    };
  }, [fallback, requested, grid, videoRef]);

  useEffect(() => {
    if (!visible) return;
    if (grid) {
      const { image, w, h, cols } = grid;
      canvas.current
        ?.getContext("2d")
        ?.drawImage(
          image,
          (tile % cols) * w,
          Math.floor(tile / cols) * h,
          w,
          h,
          0,
          0,
          w,
          h,
        );
      return;
    }
    if (!fallback || !duration) return;
    const targetSec = Math.min(Math.max(0, duration - 0.5), ratio * duration);
    const bucket = Math.floor(targetSec / 5);
    const cached = frameCacheRef.current.get(bucket);
    if (cached && canvas.current) {
      setLiveReady(true);
      canvas.current
        .getContext("2d")
        ?.drawImage(cached, 0, 0, cached.width, cached.height);
      return;
    }
    pendingTimeRef.current = targetSec;
    clearTimeout(seekTimerRef.current);
    seekTimerRef.current = setTimeout(() => {
      const v = probeRef.current;
      if (!v || v.readyState < 1 || !Number.isFinite(v.duration)) return;
      try {
        v.currentTime = Math.min(Math.max(0, v.duration - 0.5), targetSec);
      } catch {}
    }, 140);
  }, [visible, grid, tile, fallback, ratio, duration]);

  function hide() {
    clearTimeout(seekTimerRef.current);
    move(null);
    preview(false);
  }
  useEffect(() => {
    if (!visible) return;
    const leave = () => {
      clearTimeout(seekTimerRef.current);
      move(null);
      preview(false);
    };
    window.addEventListener("blur", leave);
    return () => window.removeEventListener("blur", leave);
  }, [visible, preview]);
  function show(e) {
    if (!Number.isFinite(duration) || duration <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width) return;
    request(true);
    preview(true);
    move(Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)));
  }
  return (
    <div
      className="movieTimeline"
      onPointerEnter={show}
      onPointerMove={show}
      onPointerDown={show}
      onPointerLeave={hide}
      onPointerCancel={hide}
      onPointerUp={(e) => {
        if (e.pointerType !== "mouse") hide();
      }}
    >
      <input
        aria-label="Posição"
        type="range"
        min={0}
        max={duration || 1}
        value={target ?? time}
        onPointerDown={(e) => {
          dragging.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onLostPointerCapture={(e) => {
          if (dragging.current && target !== null) seek(+e.currentTarget.value);
          dragging.current = false;
          setTarget(null);
        }}
        onPointerCancel={() => {
          dragging.current = false;
          setTarget(null);
        }}
        step=".1"
        disabled={disabled}
        onChange={(e) =>
          dragging.current ? setTarget(+e.target.value) : seek(+e.target.value)
        }
      />
      {visible && (
        <div
          className="seekPreview"
          aria-hidden="true"
          style={{ "--cursor": ratio * 100 + "%" }}
        >
          {(grid || (fallback && liveReady)) && (
            <canvas
              width={grid ? grid.w : liveSize.w}
              height={grid ? grid.h : liveSize.h}
              ref={canvas}
            />
          )}
          <span>{clock(ratio * duration)}</span>
        </div>
      )}
    </div>
  );
}
