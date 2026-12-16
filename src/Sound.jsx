import React, { useState, useEffect, useRef } from "react";
export function useSound(video) {
  const [offset, set] = useState(0),
    [mode, select] = useState("normal"),
    [error, note] = useState("");
  const graph = useRef(null);
  useEffect(
    () => () => {
      graph.current?.context.close().catch(() => {});
      graph.current = null;
    },
    [],
  );
  async function apply(next) {
    const v = video.current,
      source = v.cineAudio || v;
    try {
      note("");
      if (!graph.current) {
        const context = new AudioContext();
        const eq = context.createBiquadFilter(),
          compressor = context.createDynamicsCompressor();
        eq.type = "peaking";
        eq.frequency.value = 2200;
        eq.Q.value = 0.85;
        compressor.threshold.value = -26;
        compressor.knee.value = 18;
        compressor.ratio.value = 5;
        compressor.attack.value = 0.005;
        compressor.release.value = 0.22;
        graph.current = { context, eq, compressor, nodes: new Map() };
      }
      const { context, eq, compressor, nodes } = graph.current;
      await context.resume();
      if (context.state !== "running" || !video.current) return;
      if (!nodes.has(source))
        nodes.set(source, context.createMediaElementSource(source));
      const input = nodes.get(source);
      input.disconnect();
      eq.disconnect();
      compressor.disconnect();
      if (next === "normal") input.connect(context.destination);
      else {
        eq.gain.value = next === "dialog" ? 5 : 0;
        input.connect(eq).connect(compressor).connect(context.destination);
      }
      select(next);
    } catch {
      note("Efeito indisponível neste navegador.");
    }
  }
  return (
    <>
      {video.current?.cineAudio && (
        <label>
          Sincronia do áudio separado · {offset.toFixed(2)} s
          <input
            type="range"
            min="-3"
            max="3"
            step=".05"
            value={offset}
            onChange={(e) => {
              set(+e.target.value);
              video.current.dispatchEvent(
                new CustomEvent("cine-delay", { detail: +e.target.value }),
              );
            }}
          />
        </label>
      )}
      {typeof AudioContext !== "undefined" && (
        <label>
          Som
          <select value={mode} onChange={(e) => apply(e.target.value)}>
            <option value="normal">Original</option>
            <option value="compress">Equilibrar volume</option>
            <option value="dialog">Realçar diálogos</option>
          </select>
        </label>
      )}
      {error && <small>{error}</small>}
    </>
  );
}
