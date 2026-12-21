import React, { useState, useEffect, useRef } from "react";

// Keep each filter in the same AudioContext as its input. The decoder owns
// its context and its gain, including mute and volume.
function route(input, mode, filters) {
  const context = input.context;
  let chain = filters.get(input);
  if (mode === "normal" && !chain) return;
  if (!chain) {
    const eq = context.createBiquadFilter();
    const compressor = context.createDynamicsCompressor();
    eq.type = "peaking";
    eq.frequency.value = 2200;
    eq.Q.value = 0.85;
    compressor.threshold.value = -26;
    compressor.knee.value = 18;
    compressor.ratio.value = 5;
    compressor.attack.value = 0.005;
    compressor.release.value = 0.22;
    eq.connect(compressor).connect(context.destination);
    chain = { eq };
    filters.set(input, chain);
  }
  chain.eq.gain.value = mode === "dialog" ? 5 : 0;
  input.disconnect();
  try {
    input.connect(mode === "normal" ? context.destination : chain.eq);
  } catch (error) {
    input.connect(context.destination);
    throw error;
  }
}

function soundRouter(video, note) {
  const sources = new WeakMap();
  const filters = new WeakMap();
  let nativeContext;
  let revision = 0;
  return {
    async apply(mode) {
      const token = ++revision;
      const source = video.cineGain || video.cineAudio || video;
      try {
        note("");
        let input = video.cineGain || sources.get(source);
        if (mode === "normal" && (!input || !filters.has(input))) return;
        const ctx = input?.context || (nativeContext ??= new AudioContext());
        if (ctx.state === "suspended") await ctx.resume();
        if (token !== revision) return;
        if (ctx.state !== "running") throw Error("AudioContext");
        if (!input) {
          input = ctx.createMediaElementSource(source);
          input.connect(ctx.destination);
          sources.set(source, input);
        }
        route(input, mode, filters);
      } catch {
        if (token === revision) note("Efeito indisponível nesta faixa.");
      }
    },
    dispose() {
      revision++;
      nativeContext?.close().catch(() => {});
    },
  };
}

export function useSound(
  video,
  isAnime = false,
  extras = {},
  save = () => {},
  source,
) {
  const initialMode = ["compress", "dialog"].includes(extras.soundMode)
    ? extras.soundMode
    : "normal";
  const initialDelay = Number.isFinite(extras.soundDelay)
    ? Math.max(-3, Math.min(3, extras.soundDelay))
    : 0;
  const [offset, set] = useState(initialDelay),
    [mode, select] = useState(initialMode),
    [error, note] = useState(""),
    [decoded, setDecoded] = useState(null),
    [native, setNative] = useState([]),
    [adjustable, setAdjustable] = useState(false);
  const router = useRef(null);
  const selected = useRef(initialMode);
  const delay = useRef(initialDelay);

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    const graph = soundRouter(v, note);
    router.current = graph;
    function refresh() {
      setNative(Array.from(v.audioTracks || []));
    }
    function routing() {
      const separate = !!(v.cineAudio || v.cineGain);
      setAdjustable(separate);
      graph.apply(selected.current);
      if (separate && delay.current) {
        queueMicrotask(() => {
          if (router.current === graph)
            v.dispatchEvent(
              new CustomEvent("cine-delay", { detail: delay.current }),
            );
        });
      }
    }
    const update = (event) => setDecoded(event.detail);
    const reset = () => {
      setDecoded(null);
      refresh();
    };
    const changes = ["change", "addtrack", "removetrack"];
    for (const name of changes) v.audioTracks?.addEventListener(name, refresh);
    v.addEventListener("cine-audio-tracks", update);
    v.addEventListener("cine-audio-routing", routing);
    v.addEventListener("emptied", reset);
    v.addEventListener("loadedmetadata", refresh);
    refresh();
    routing();
    return () => {
      router.current = null;
      graph.dispose();
      for (const name of changes)
        v.audioTracks?.removeEventListener(name, refresh);
      v.removeEventListener("cine-audio-tracks", update);
      v.removeEventListener("cine-audio-routing", routing);
      v.removeEventListener("emptied", reset);
      v.removeEventListener("loadedmetadata", refresh);
    };
  }, [video]);

  const viaDecoder = decoded?.tracks?.length > 1;
  const tracks = viaDecoder ? decoded.tracks : native;
  return (
    <>
      {!isAnime && !video.current?.cineAudio && tracks.length > 1 && (
        <label>
          Faixa de áudio
          <select
            value={
              viaDecoder
                ? decoded.activeIndex
                : native.findIndex((t) => t.enabled)
            }
            onChange={(e) => {
              const index = Number(e.target.value);
              if (viaDecoder) {
                save({ trackIndex: index, trackSource: source });
                video.current.dispatchEvent(
                  new CustomEvent("cine-audio-pref", { detail: index }),
                );
              } else {
                const previous = native.find((t) => t.enabled);
                try {
                  native[index].enabled = true;
                  native.forEach((track, i) => {
                    if (i !== index) track.enabled = false;
                  });
                  if (!native[index].enabled) throw Error("AudioTrack");
                  setNative([...native]);
                } catch {
                  try {
                    if (previous) previous.enabled = true;
                  } catch {}
                  note("Não foi possível trocar a faixa neste navegador.");
                }
              }
            }}
          >
            {tracks.map((track, i) => (
              <option key={i} value={viaDecoder ? track.index : i}>
                {track.name ||
                  track.label ||
                  track.language ||
                  "Faixa " + (i + 1)}
              </option>
            ))}
          </select>
        </label>
      )}
      {adjustable && (
        <label>
          Sincronia do áudio · {offset.toFixed(2)} s
          <input
            type="range"
            min="-3"
            max="3"
            step=".05"
            value={offset}
            onChange={(e) => {
              delay.current = Number(e.target.value);
              set(delay.current);
              save({ soundDelay: delay.current });
              video.current.dispatchEvent(
                new CustomEvent("cine-delay", { detail: delay.current }),
              );
            }}
          />
        </label>
      )}
      {typeof AudioContext !== "undefined" && (
        <label>
          Som
          <select
            value={mode}
            onChange={(e) => {
              selected.current = e.target.value;
              select(selected.current);
              save({ soundMode: selected.current });
              router.current?.apply(selected.current);
            }}
          >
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
