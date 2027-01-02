import React, { useEffect, useLayoutEffect, useRef, useState } from "react";

// A reprodução principal tem prioridade sobre a prévia sem storyboard.
function canProbe(video) {
  const net = navigator.connection;
  if (
    document.hidden ||
    net?.saveData ||
    ["slow-2g", "2g"].includes(net?.effectiveType) ||
    video.error ||
    video.seeking ||
    video.cinePlanPending ||
    video.cineAudioPending ||
    video.readyState < 2
  )
    return false;
  if (video.paused) return true;
  const required = Math.min(2.5, Math.max(0, video.duration - video.currentTime));
  const ranges = video.buffered;
  for (let i = 0; i < ranges.length; i++) {
    if (
      ranges.start(i) <= video.currentTime + 0.05 &&
      ranges.end(i) >= video.currentTime + required - 0.05
    )
      return true;
  }
  return false;
}

function useFrame(videoRef, bucket) {
  const cache = useRef(new Map());
  const [frame, setFrame] = useState(null);
  const active = bucket !== null;
  const schedule = useRef(null);
  useEffect(() => {
    const main = videoRef?.current;
    if (!active || !main) return;
    const net = navigator.connection;
    const small =
      navigator.deviceMemory <= 4 || navigator.hardwareConcurrency <= 4;
    const limit = small ? 16 : 48;
    let probe,
      timer,
      expiry,
      wanted,
      pending = null;
    let failed = false;
    function release() {
      clearTimeout(timer);
      clearTimeout(expiry);
      timer = expiry = pending = null;
      if (!probe) return;
      probe.onloadedmetadata = probe.onseeked = probe.onerror = null;
      probe.removeAttribute("src");
      probe.load();
      probe = null;
    }
    function seekFrame() {
      if (!canProbe(main) || !Number.isFinite(probe.duration)) return release();
      try {
        probe.currentTime = Math.min(
          Math.max(0, probe.duration - 0.001),
          pending * 5 + 0.1,
        );
      } catch {
        fail();
      }
    }
    function capture() {
      if (!canProbe(main)) return release();
      if (
        probe.seeking ||
        pending === null ||
        Math.floor(probe.currentTime / 5) !== pending ||
        !probe.videoWidth ||
        !probe.videoHeight
      )
        return;
      const snap = document.createElement("canvas");
      snap.width = small ? 128 : 192;
      snap.height = Math.max(
        48,
        Math.min(
          288,
          Math.round((snap.width * probe.videoHeight) / probe.videoWidth),
        ),
      );
      try {
        snap.getContext("2d").drawImage(probe, 0, 0, snap.width, snap.height);
      } catch {
        fail();
        return;
      }
      const frames = cache.current;
      if (frames.size >= limit) frames.delete(frames.keys().next().value);
      frames.set(pending, snap);
      if (pending === wanted) setFrame({ bucket: wanted, snap });
      pending = null;
      clearTimeout(expiry);
      expiry = setTimeout(release, 1200);
    }
    function fail() {
      release();
    }
    function start() {
      timer = null;
      const url = main.currentSrc || main.getAttribute("src");
      if (!canProbe(main) || !/^https?:\/\//.test(url)) return release();
      clearTimeout(expiry);
      expiry = setTimeout(fail, 12000);
      pending = wanted;
      if (probe) {
        if (probe.readyState >= 1) seekFrame();
        return;
      }
      probe = document.createElement("video");
      probe.muted = true;
      probe.playsInline = true;
      probe.preload = "auto";
      probe.crossOrigin = "anonymous";
      probe.onloadedmetadata = seekFrame;
      probe.onseeked = capture;
      probe.onerror = fail;
      probe.src = url;
    }
    function check() {
      if (failed || !canProbe(main)) return release();
      if (
        wanted != null &&
        pending !== wanted &&
        !cache.current.has(wanted) &&
        !timer
      )
        timer = setTimeout(start, small ? 280 : 120);
    }
    schedule.current = (next) => {
      clearTimeout(timer);
      timer = null;
      wanted = next;
      const snap = cache.current.get(next);
      if (snap) {
        setFrame({ bucket: next, snap });
        return;
      }
      // Reutiliza o mesmo elemento <video> probe ao mover o mouse na barra!
      if (probe && probe.readyState >= 1 && !probe.seeking && canProbe(main)) {
        pending = next;
        clearTimeout(expiry);
        expiry = setTimeout(fail, 12000);
        seekFrame();
      } else {
        check();
      }
    };
    const stop = ["waiting", "seeking", "emptied", "error"];
    const monitor = ["canplay", "progress", "timeupdate"];
    for (const e of stop) main.addEventListener(e, release);
    for (const e of monitor) main.addEventListener(e, check);
    net?.addEventListener?.("change", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      schedule.current = null;
      for (const e of stop) main.removeEventListener(e, release);
      for (const e of monitor) main.removeEventListener(e, check);
      net?.removeEventListener?.("change", check);
      document.removeEventListener("visibilitychange", check);
      release();
    };
  }, [active, videoRef]);
  useEffect(() => {
    if (active) schedule.current?.(bucket);
  }, [active, bucket]);
  return active && frame?.bucket === bucket ? frame.snap : null;
}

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
  const [requested, request] = useState(false);
  const visible = ratio !== null;
  const tile = grid
    ? Math.min(grid.count - 1, Math.floor(ratio * grid.count))
    : 0;
  const canvas = useRef(null);
  const live = useFrame(
    videoRef,
    visible && fallback && !grid && Number.isFinite(duration) && duration > 0
      ? Math.floor(Math.min(Math.max(0, duration - 0.5), ratio * duration) / 5)
      : null,
  );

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

  useLayoutEffect(() => {
    const ctx = visible && canvas.current?.getContext("2d");
    if (!ctx) return;
    if (grid) {
      const { image, w, h, cols } = grid;
      ctx.drawImage(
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
    } else if (live) ctx.drawImage(live, 0, 0);
  }, [visible, grid, tile, live]);

  function hide() {
    move(null);
    preview(false);
  }
  useEffect(() => {
    if (!visible) return;
    const leave = () => {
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
          {(grid || live) && (
            <canvas
              width={grid ? grid.w : live.width}
              height={grid ? grid.h : live.height}
              ref={canvas}
            />
          )}
          <span>{clock(ratio * duration)}</span>
        </div>
      )}
    </div>
  );
}
