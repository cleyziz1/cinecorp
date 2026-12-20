import { Input, UrlSource, ALL_FORMATS, AudioBufferSink } from "mediabunny";
import {
  chooseAudioTrack,
  trackDisplayName,
  portugueseTrack,
  originalAnimeTrack,
} from "./audioChoice";

let ac3Decoder;
const dolby = (c) => c === "ac3" || c === "eac3";

// Robô dedicado EXCLUSIVAMENTE para animes.
// Não interfere no robô dos filmes (src/portuguese.js).
// Lê todas as faixas de áudio (Dublado PT-BR + Original JP/ZH/KO) via mediabunny
// e permite alternar entre elas em tempo real, mesmo dentro do Assistir junto.
export function attachAnimeAudio(video, url, { report, onTracks } = {}) {
  const controller = new AbortController();
  const signal = controller.signal;
  const on = (event, fn) => video.addEventListener(event, fn, { signal });

  let preferred = "pt";
  try {
    const saved = localStorage.getItem("cinecorp.animeAudioPref");
    if (saved === "original" || saved === "pt") preferred = saved;
  } catch {}

  let input = null;
  let options = [];
  let context = null;
  let gain = null;
  let sink = null;
  let epoch = 0;
  let delay = 0;
  let playing = false;
  let timer = null;
  let prepared = null;
  let activeIndex = 0;
  let owned = false;
  const nodes = new Set();

  function clearQueue() {
    epoch++;
    prepared?.iterator?.return?.().catch(() => {});
    prepared = null;
    clearTimeout(timer);
    for (const node of nodes) {
      node.onended = null;
      try {
        node.stop();
        node.disconnect();
      } catch {}
    }
    nodes.clear();
  }

  function releaseAudioContext() {
    clearQueue();
    sink = null;
    if (context) {
      context.close().catch(() => {});
      context = null;
      gain = null;
    }
    if (owned) {
      video.muted = false;
      delete video.cineDecoded;
      owned = false;
    }
  }

  function syncVolume() {
    if (gain) gain.gain.value = video.muted ? 0 : video.volume;
  }

  function prime() {
    playing = false;
    clearQueue();
    if (!sink || video.paused || signal.aborted) return;
    const at = Math.max(0, video.currentTime - delay);
    const iterator = sink.buffers(at);
    const first = iterator.next();
    first.catch(() => {});
    prepared = { iterator, first, at };
  }

  async function* audioFrames(ready, position) {
    if (!ready) {
      yield* sink.buffers(Math.max(0, position));
      return;
    }
    const { iterator, first } = ready;
    try {
      const step = await first;
      if (!step.done) {
        yield step.value;
        yield* iterator;
      }
    } finally {
      await iterator.return?.().catch(() => {});
    }
  }

  async function pump(seq, ready) {
    const base = context.currentTime + 0.08;
    const anchor = video.currentTime - delay;
    const rate = video.playbackRate || 1;
    let firstFrame = true;
    for await (const { buffer, timestamp } of audioFrames(ready, anchor)) {
      if (seq !== epoch || signal.aborted) break;
      const offset = (timestamp - anchor) / rate;
      if (offset < -0.5) continue;
      if (firstFrame) {
        clearTimeout(timer);
        firstFrame = false;
      }
      const when = base + Math.max(0, offset);
      const node = context.createBufferSource();
      node.buffer = buffer;
      node.playbackRate.value = rate;
      node.connect(gain);
      nodes.add(node);
      node.onended = () => nodes.delete(node);
      node.start(when);
      while (when - context.currentTime > 1.2 && seq === epoch && !signal.aborted) {
        await new Promise((r) => setTimeout(r, 120));
      }
    }
  }

  function startPlayback() {
    if (!sink || !context) return;
    if (video.paused || video.seeking || !playing || signal.aborted) return;
    if (context.state === "suspended") context.resume().catch(() => {});
    const ready =
      prepared && Math.abs(prepared.at - (video.currentTime - delay)) < 0.35
        ? prepared
        : null;
    if (ready) prepared = null;
    clearQueue();
    const seq = epoch;
    timer = setTimeout(() => {
      if (seq === epoch && !signal.aborted) {
        releaseAudioContext();
        report?.("Usando áudio padrão do vídeo.");
      }
    }, 16000);
    pump(seq, ready).catch(() => {
      if (seq === epoch && !signal.aborted) {
        releaseAudioContext();
        report?.("Usando áudio padrão do vídeo.");
      }
    });
  }

  async function applyTrack(indexOrPref) {
    if (signal.aborted || !options.length) return;
    const chosen =
      typeof indexOrPref === "number" && options[indexOrPref]
        ? options[indexOrPref]
        : chooseAudioTrack(options, indexOrPref);
    if (!chosen) return;

    const idx = options.indexOf(chosen);
    activeIndex = idx;
    const label = trackDisplayName(chosen, idx);
    report?.(label);
    onTracks?.(
      options.map((t, i) => ({
        index: i,
        name: trackDisplayName(t, i),
        language: t.language || "",
        codec: t.codec || "",
        isPortuguese: t === portugueseTrack([t]),
        isOriginal: t === originalAnimeTrack([t]),
      })),
      idx,
    );

    // Se há apenas 1 faixa e o codec não é Dolby, deixa o browser tocar direto
    const needsDecode =
      dolby(chosen.codec) ||
      (options.length > 1 && idx !== 0);

    if (!needsDecode) {
      releaseAudioContext();
      // Se o browser suportar audioTracks nativo, ativa a faixa 0
      const nativeTracks = Array.from(video.audioTracks || []);
      if (nativeTracks.length > 1 && nativeTracks[idx]) {
        nativeTracks.forEach((t, i) => {
          t.enabled = i === idx;
        });
      }
      return;
    }

    // Tenta troca nativa primeiro se o navegador suportar (Safari/alguns Chrome)
    const nativeTracks = Array.from(video.audioTracks || []);
    if (!dolby(chosen.codec) && nativeTracks.length === options.length) {
      try {
        nativeTracks.forEach((t, i) => {
          t.enabled = i === idx;
        });
        if (nativeTracks[idx]?.enabled) {
          releaseAudioContext();
          return;
        }
      } catch {}
    }

    // Caso contrário, decodifica a faixa escolhida via mediabunny + Web Audio
    releaseAudioContext();
    try {
      if (dolby(chosen.codec)) {
        ac3Decoder ??= import("@mediabunny/ac3").then((m) =>
          m.registerAc3Decoder(),
        );
        await ac3Decoder;
      }
      if (signal.aborted) return;
      owned = true;
      video.muted = true;
      video.cineDecoded = true;
      sink = new AudioBufferSink(chosen.track);
      context = new AudioContext();
      gain = context.createGain();
      gain.connect(context.destination);
      syncVolume();
      playing = !video.paused && !video.seeking && video.readyState >= 2;
      startPlayback();
    } catch {
      releaseAudioContext();
      report?.("Faixa indisponível neste navegador.");
    }
  }

  on("playing", () => {
    playing = true;
    startPlayback();
  });
  on("seeking", prime);
  for (const event of ["pause", "waiting", "ended"]) {
    on(event, () => {
      if (event === "waiting" && prepared) return;
      playing = false;
      clearQueue();
    });
  }
  on("ratechange", startPlayback);
  on("volumechange", syncVolume);
  on("cine-delay", (e) => {
    if (Number.isFinite(e.detail)) {
      delay = Math.max(-3, Math.min(3, e.detail));
      startPlayback();
    }
  });
  on("cine-audio-pref", (e) => {
    const next = e.detail;
    if (next === "pt" || next === "original") {
      preferred = next;
      try {
        localStorage.setItem("cinecorp.animeAudioPref", next);
      } catch {}
      applyTrack(next);
    } else if (typeof next === "number") {
      applyTrack(next);
    }
  });

  async function init() {
    if (!url) return;
    report?.("Lendo faixas de áudio…");
    input = new Input({
      formats: ALL_FORMATS,
      source: new UrlSource(url, {
        parallelism: 1,
        maxCacheSize: 8 * 1024 ** 2,
        getRetryDelay: () => null,
      }),
    });
    const tracks = await input.getAudioTracks();
    if (signal.aborted) return;
    options = await Promise.all(
      tracks.map(async (track) => {
        const disposition = await track.getDisposition();
        return {
          track,
          language: (await track.getLanguageCode()) || "",
          label: (await track.getName()) || "",
          codec: (await track.getCodec()) || "",
          main: !!disposition?.default,
          commentary: !!disposition?.commentary,
          description: !!disposition?.visuallyImpaired,
        };
      }),
    );
    if (signal.aborted) return;
    if (!options.length) {
      report?.("Áudio do vídeo");
      return;
    }
    await applyTrack(preferred);
  }

  init().catch(() => {
    if (!signal.aborted) report?.("Áudio do vídeo");
  });

  return () => {
    controller.abort();
    releaseAudioContext();
    try {
      input?.dispose?.();
    } catch {}
  };
}
