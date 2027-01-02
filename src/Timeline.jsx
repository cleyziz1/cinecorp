import React, { useEffect, useLayoutEffect, useRef, useState } from "react";

// A reprodução principal tem prioridade, mas não mata a prévia em micro-oscilações de buffer.
function canProbe(video) {
  const net = navigator.connection;
  if (
    !video ||
    document.hidden ||
    net?.saveData ||
    ["slow-2g", "2g"].includes(net?.effectiveType) ||
    video.error ||
    video.cinePlanPending ||
    video.readyState < 1
  )
    return false;
  return true;
}

function captureElement(el, small) {
  const w = el.videoWidth;
  const h = el.videoHeight;
  if (!w || !h) return null;
  const snap = document.createElement("canvas");
  snap.width = small ? 128 : 192;
  snap.height = Math.max(48, Math.min(288, Math.round((snap.width * h) / w)));
  try {
    snap.getContext("2d").drawImage(el, 0, 0, snap.width, snap.height);
    return snap;
  } catch {
    return null;
  }
}

function useFrame(videoRef, targetSec, enabled) {
  const cache = useRef(new Map());
  const [frame, setFrame] = useState(null);
  const bucket =
    enabled && Number.isFinite(targetSec) && targetSec >= 0
      ? Math.floor(targetSec / 5)
      : null;
  const schedule = useRef(null);
  const sourceRef = useRef("");

  useEffect(() => {
    const main = videoRef?.current;
    if (!enabled || !main) return undefined;
    const net = navigator.connection;
    const small =
      navigator.deviceMemory <= 4 || navigator.hardwareConcurrency <= 4;
    const limit = small ? 24 : 64;
    let probe = null;
    let timer = null;
    let idleTimer = null;
    let seekTimer = null;
    let wantedBucket = null;
    let wantedSec = 0;
    let pendingBucket = null;
    let pendingSec = 0;

    function release() {
      clearTimeout(timer);
      clearTimeout(idleTimer);
      clearTimeout(seekTimer);
      timer = idleTimer = seekTimer = pendingBucket = null;
      if (!probe) return;
      probe.onloadedmetadata = probe.onloadeddata = probe.onseeked = probe.onerror = null;
      probe.removeAttribute("src");
      probe.load();
      probe.remove();
      probe = null;
    }

    function scheduleIdleRelease() {
      clearTimeout(idleTimer);
      idleTimer = setTimeout(release, 15000);
    }

    function storeFrame(b, snap) {
      if (!snap) return;
      const frames = cache.current;
      if (frames.size >= limit) frames.delete(frames.keys().next().value);
      frames.set(b, snap);
      // Sempre exibe o frame recém-decodificado para nunca ficar sem imagem ao arrastar o mouse.
      setFrame({ bucket: b, snap });
    }

    function nearestCached(b) {
      const frames = cache.current;
      if (frames.has(b)) return frames.get(b);
      let best = null;
      let bestDist = 4;
      for (const [k, snap] of frames.entries()) {
        const d = Math.abs(k - b);
        if (d < bestDist) {
          bestDist = d;
          best = snap;
        }
      }
      return best;
    }

    function seekFrame() {
      if (!probe || !canProbe(main) || !Number.isFinite(probe.duration)) {
        return;
      }
      if (pendingBucket === null) return;
      clearTimeout(seekTimer);
      seekTimer = setTimeout(() => {
        pendingBucket = null;
      }, 15000);
      try {
        probe.currentTime = Math.min(
          Math.max(0, probe.duration - 0.5),
          Math.max(0, pendingSec),
        );
      } catch {
        release();
      }
    }

    function capture() {
      if (!probe || pendingBucket === null || probe.seeking) return;
      if (!probe.videoWidth || !probe.videoHeight || probe.readyState < 2) return;
      clearTimeout(seekTimer);
      const snap = captureElement(probe, small);
      const capturedBucket = pendingBucket;
      pendingBucket = null;
      if (snap) storeFrame(capturedBucket, snap);
      // Se o usuário moveu o mouse enquanto buscava, já dispara o próximo seek.
      if (
        wantedBucket !== null &&
        wantedBucket !== capturedBucket &&
        !cache.current.has(wantedBucket)
      ) {
        pendingBucket = wantedBucket;
        pendingSec = wantedSec;
        seekFrame();
      } else {
        scheduleIdleRelease();
      }
    }

    function ensureProbe() {
      timer = null;
      const url = main.currentSrc || main.getAttribute("src") || "";
      if (!canProbe(main) || !/^https?:\/\//.test(url)) return;
      if (sourceRef.current && sourceRef.current !== url) {
        cache.current.clear();
        release();
      }
      sourceRef.current = url;
      pendingBucket = wantedBucket;
      pendingSec = wantedSec;
      if (probe) {
        if (probe.readyState >= 1) seekFrame();
        return;
      }
      probe = document.createElement("video");
      probe.muted = true;
      probe.playsInline = true;
      probe.preload = "auto";
      probe.crossOrigin = "anonymous";
      probe.setAttribute("aria-hidden", "true");
      probe.style.cssText =
        "position:fixed;width:2px;height:2px;opacity:0;pointer-events:none;bottom:0;left:0;z-index:-1;";
      probe.onloadedmetadata = seekFrame;
      probe.onloadeddata = capture;
      probe.onseeked = capture;
      probe.onerror = release;
      document.body.appendChild(probe);
      probe.src = url;
    }

    schedule.current = (nextBucket, nextSec) => {
      clearTimeout(timer);
      clearTimeout(idleTimer);
      timer = null;
      wantedBucket = nextBucket;
      wantedSec = nextSec;
      if (nextBucket === null) {
        scheduleIdleRelease();
        return;
      }

      // Captura instantânea do próprio <video> principal se o hover estiver perto do tempo atual.
      if (
        main.readyState >= 2 &&
        main.videoWidth > 0 &&
        Math.abs((main.currentTime || 0) - nextSec) <= 4
      ) {
        const direct = captureElement(main, small);
        if (direct) {
          storeFrame(nextBucket, direct);
          scheduleIdleRelease();
          return;
        }
      }

      const exact = cache.current.get(nextBucket);
      if (exact) {
        setFrame({ bucket: nextBucket, snap: exact });
        scheduleIdleRelease();
        return;
      }

      const approx = nearestCached(nextBucket);
      if (approx) {
        setFrame({ bucket: nextBucket, snap: approx });
      }

      if (probe && probe.readyState >= 1 && !probe.seeking && canProbe(main)) {
        pendingBucket = nextBucket;
        pendingSec = nextSec;
        seekFrame();
      } else if (!probe) {
        // Inicia o probe imediatamente no primeiro hover sem atraso desnecessário.
        ensureProbe();
      } else {
        timer = setTimeout(ensureProbe, small ? 120 : 60);
      }
    };

    const onVisibility = () => {
      if (document.hidden) release();
    };
    const onNetChange = () => {
      if (net?.saveData) release();
    };
    main.addEventListener("emptied", release);
    main.addEventListener("error", release);
    net?.addEventListener?.("change", onNetChange);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      schedule.current = null;
      main.removeEventListener("emptied", release);
      main.removeEventListener("error", release);
      net?.removeEventListener?.("change", onNetChange);
      document.removeEventListener("visibilitychange", onVisibility);
      release();
    };
  }, [enabled, videoRef]);

  useEffect(() => {
    schedule.current?.(bucket, bucket !== null ? targetSec : 0);
  }, [bucket, targetSec]);

  return bucket !== null ? frame?.snap || null : null;
}

export default function Timeline({
  src,
  skipStoryboard = false,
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
  const [fallback, setFallback] = useState(skipStoryboard);
  const [requested, request] = useState(false);
  const visible = ratio !== null;
  const tile = grid
    ? Math.min(grid.count - 1, Math.floor(ratio * grid.count))
    : 0;
  const canvas = useRef(null);
  const hoveredSec =
    visible && Number.isFinite(duration) && duration > 0
      ? Math.min(Math.max(0, duration - 0.5), ratio * duration)
      : null;
  const live = useFrame(videoRef, hoveredSec, fallback && !grid);

  useEffect(() => {
    setFallback(skipStoryboard);
    setGrid(null);
  }, [src, skipStoryboard]);

  // Uma única transferência para todos os pontos da barra, só após interação.
  useEffect(() => {
    if (skipStoryboard || !requested) return;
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
  }, [requested, src, skipStoryboard]);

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
    } else if (live) {
      ctx.drawImage(live, 0, 0);
    }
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
    if (!skipStoryboard) request(true);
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
