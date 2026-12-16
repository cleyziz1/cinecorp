import React, { useEffect, useRef, useState } from "react";

export default function Timeline({
  src,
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
  const [requested, request] = useState(false);
  const visible = ratio !== null;
  const tile = grid
    ? Math.min(grid.count - 1, Math.floor(ratio * grid.count))
    : 0;
  const canvas = useRef(null);

  // Uma única transferência para todos os pontos da barra, só após interação.
  useEffect(() => {
    if (!requested) return;
    const controller = new AbortController();
    let image;
    async function load() {
      const response = await fetch(src, { signal: controller.signal });
      if (!response.ok) return;
      const [cols, rows, count] = (response.headers.get("x-storyboard") || "")
        .split(",")
        .map(Number);
      if (
        ![cols, rows, count].every((n) => Number.isInteger(n) && n > 0) ||
        count > cols * rows
      )
        return;
      image = await createImageBitmap(await response.blob());
      if (
        controller.signal.aborted ||
        image.width % cols ||
        image.height % rows
      ) {
        image.close();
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
    load().catch(() => {}); // O horário continua disponível sem miniaturas.
    return () => {
      controller.abort();
      image?.close();
    };
  }, [requested, src]);

  useEffect(() => {
    if (!visible || !grid) return;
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
  }, [visible, grid, tile]);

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
          {grid && <canvas width={grid.w} height={grid.h} ref={canvas} />}
          <span>{clock(ratio * duration)}</span>
        </div>
      )}
    </div>
  );
}
