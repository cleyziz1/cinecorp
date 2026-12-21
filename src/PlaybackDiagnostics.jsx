import React, { useEffect, useRef, useState } from "react";

function bufferSeconds(v) {
  const t = v.currentTime;
  for (let i = 0; i < v.buffered.length; i++)
    if (v.buffered.start(i) <= t && t <= v.buffered.end(i))
      return v.buffered.end(i) - t;
  return 0;
}

function dropRate(previous, sample) {
  if (!previous || !sample) return null;
  const frames = sample.totalVideoFrames - previous.totalVideoFrames;
  const dropped = sample.droppedVideoFrames - previous.droppedVideoFrames;
  if (frames < 24 || dropped < 0 || dropped > frames) return null;
  return Number.isFinite(dropped / frames) ? dropped / frames : null;
}

const ms = (value) =>
  Number.isFinite(value) ? Math.round(1000 * value) + " ms" : "—";

export default function PlaybackDiagnostics({
  video,
  room,
  latency,
  drift,
  language,
  source,
  quality,
  onDegrade,
}) {
  const [open, setOpen] = useState(false);
  const [stats, setStats] = useState(null);
  const degrade = useRef(onDegrade);
  const mode = quality?.ai ? "IA" : quality?.strength ? "Detalhe" : "";
  const reduced = useRef(false);
  useEffect(() => {
    degrade.current = onDegrade;
  }, [onDegrade]);

  useEffect(() => {
    const toggle = (event) => {
      if (
        event.code !== "KeyD" ||
        !event.ctrlKey ||
        !event.shiftKey ||
        event.altKey ||
        event.metaKey ||
        event.target?.closest?.("input, textarea, select, [contenteditable]")
      )
        return;
      event.preventDefault();
      if (!event.repeat) setOpen((wasOpen) => !wasOpen);
    };
    window.addEventListener("keydown", toggle);
    return () => window.removeEventListener("keydown", toggle);
  }, []);

  useEffect(() => {
    reduced.current = false;
    setStats(null);
  }, [source, mode]);

  useEffect(() => {
    const v = video.current;
    if (!v || (!open && !mode)) return;
    let previous = null;
    let streak = 0;
    const reset = () => {
      previous = null;
      streak = 0;
    };
    const sample = () => {
      if (document.hidden) return reset();
      const q = v.getVideoPlaybackQuality?.();
      if (v.seeking || v.paused || v.readyState < 3) reset();
      const rate = dropRate(previous, q);
      if (!v.seeking && !v.paused && v.readyState >= 3) previous = q;
      streak = rate > 0.08 ? streak + 1 : 0;
      if (mode && streak >= 3 && !reduced.current && degrade.current) {
        reduced.current = true;
        degrade.current();
      }
      if (!open) return;
      const a = v.cineAudio;
      setStats({
        dimensions: v.videoWidth ? v.videoWidth + " × " + v.videoHeight : "—",
        buffer: bufferSeconds(v).toFixed(1) + " s",
        speed: v.playbackRate.toFixed(3) + "×",
        loss: rate === null ? "—" : (100 * rate).toFixed(1) + "%",
        audio: v.cineAudioPending
          ? "Preparando"
          : a
            ? "Separado"
            : v.cineDecoded
              ? "Web Audio"
              : "Nativo",
        offset: a ? ms(a.currentTime - v.currentTime) : null,
        latency: ms(latency.current?.seconds),
        drift: ms(drift.current),
      });
    };
    const events = ["waiting", "seeking", "pause", "emptied"];
    for (const event of events) v.addEventListener(event, reset);
    document.addEventListener("visibilitychange", reset);
    sample();
    const timer = setInterval(sample, 2000);
    return () => {
      clearInterval(timer);
      for (const event of events) v.removeEventListener(event, reset);
      document.removeEventListener("visibilitychange", reset);
    };
  }, [open, source, mode, video, drift, latency]);

  if (!open || !stats) return null;
  const rows = [
    ["Vídeo", stats.dimensions],
    ["Processamento", mode || (quality ? "Limite" : "Original")],
    ["Quadros perdidos", stats.loss],
    ["Buffer", stats.buffer],
    ["Velocidade", stats.speed],
    ["Áudio", stats.audio],
    ["Faixa", language || "—"],
    ...(stats.offset ? [["Áudio − vídeo", stats.offset]] : []),
    ...(room
      ? [
          ["Latência estimada", stats.latency],
          ["Sala − vídeo", stats.drift],
        ]
      : []),
  ];
  return (
    <aside
      aria-label="Diagnóstico da reprodução"
      style={{
        position: "absolute",
        zIndex: 80,
        top: "12%",
        left: "3%",
        width: "min(320px, 90%)",
        maxHeight: "68%",
        overflow: "auto",
        padding: 14,
        background: "rgba(12,16,24,.94)",
        borderRadius: 12,
        color: "white",
        fontSize: 14,
        fontVariantNumeric: "tabular-nums",
        cursor: "auto",
        pointerEvents: "auto",
        textAlign: "left",
      }}
    >
      <button
        type="button"
        aria-keyshortcuts="Control+Shift+D"
        style={{ float: "right", color: "white" }}
        onClick={() => setOpen(false)}
      >
        Fechar
      </button>
      <strong>Diagnóstico</strong>
      <dl
        style={{
          display: "grid",
          gridTemplateColumns: "auto 1fr",
          gap: 8,
          clear: "both",
          paddingTop: 8,
        }}
      >
        {rows.map(([key, value]) => (
          <React.Fragment key={key}>
            <dt>{key}</dt>
            <dd
              style={{
                margin: 0,
                textAlign: "right",
                overflowWrap: "anywhere",
              }}
            >
              {value}
            </dd>
          </React.Fragment>
        ))}
      </dl>
      <small>Atualização a cada 2 s · Ctrl + Shift + D</small>
    </aside>
  );
}
