import { Input, UrlSource, ALL_FORMATS, AudioBufferSink } from "mediabunny";
import { portugueseScore, originalAnimeScore } from "./audioChoice";

let ac3Decoder;
const dolby = (c) => c === "ac3" || c === "eac3";

function shortAnimeCode(track) {
  const code = String(track?.language || "").toLowerCase();
  const name = String(track?.label || "").toLowerCase();
  if (portugueseScore(track) > 0) return "PT";
  if (/^(ja|jp|jpn|japanese|japones)\b/.test(code) || /japanese|japones|nihongo/.test(name))
    return "JP";
  if (/^(zh|zho|chi|cmn|yue|chinese|chines|mandarin)\b/.test(code) || /chinese|chines|mandarin/.test(name))
    return "ZH";
  if (/^(ko|kor|korean|coreano)\b/.test(code) || /korean|coreano/.test(name))
    return "KO";
  return "";
}

// Robô dedicado EXCLUSIVAMENTE para animes.
// NÃO mexe no robô dos filmes (src/portuguese.js).
// Exibe APENAS Português (PT) e o idioma original do anime (JP / ZH / KO).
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
  let allOptions = [];
  let exposedTracks = []; // apenas PT + JP/ZH/KO
  let context = null;
  let gain = null;
  let sink = null;
  let epoch = 0;
  let switchEpoch = 0;
  let delay = 0;
  let playing = false;
  let timer = null;
  let prepared = null;
  let owned = false;
  let userMuted = false;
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
      video.muted = userMuted;
      delete video.cineDecoded;
      owned = false;
    }
  }

  function syncVolume() {
    if (!owned) {
      userMuted = video.muted;
    }
    // BUG FIX: quando owned=true, fomos NÓS que mutamos o <video> para silenciar
    // a faixa nativa (ex.: JP). O gain do Web Audio NÃO pode ser zerado por causa disso!
    if (gain) {
      gain.gain.value = userMuted ? 0 : Math.max(0, Math.min(1, video.volume));
    }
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
      while (
        when - context.currentTime > 1.5 &&
        seq === epoch &&
        !signal.aborted
      ) {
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
        report?.("Áudio PT carregando…");
      }
    }, 15000);
    pump(seq, ready).catch(() => {
      if (seq === epoch && !signal.aborted) {
        releaseAudioContext();
        report?.("Falha ao decodificar faixa. Tente novamente.");
      }
    });
  }

  function buildExposedTracks(list) {
    let bestPt = null,
      bestPtScore = 0;
    let bestOrig = null,
      bestOrigScore = 0;
    for (const t of list) {
      const ps = portugueseScore(t);
      if (ps > bestPtScore) {
        bestPtScore = ps;
        bestPt = t;
      }
      const os = originalAnimeScore(t);
      if (os > bestOrigScore) {
        bestOrigScore = os;
        bestOrig = t;
      }
    }
    const out = [];
    if (bestPt) {
      out.push({
        index: list.indexOf(bestPt),
        code: "PT",
        name: "PT",
        title: "Português (Dublado)",
        pref: "pt",
        trackObj: bestPt,
      });
    }
    if (bestOrig && bestOrig !== bestPt) {
      const c = shortAnimeCode(bestOrig) || "JP";
      out.push({
        index: list.indexOf(bestOrig),
        code: c,
        name: c,
        title:
          c === "ZH"
            ? "Chinês (Original)"
            : c === "KO"
              ? "Coreano (Original)"
              : "Japonês (Original)",
        pref: "original",
        trackObj: bestOrig,
      });
    }
    return out;
  }

  async function applyChoice(choiceObj) {
    if (signal.aborted || !choiceObj) return;
    const mySwitch = ++switchEpoch;
    const rawIdx = choiceObj.index;
    const chosen = choiceObj.trackObj;
    report?.(choiceObj.code);
    onTracks?.(
      exposedTracks.map(({ index, code, name, title, pref }) => ({
        index,
        code,
        name,
        title,
        pref,
      })),
      rawIdx,
    );

    const needsDecode =
      dolby(chosen.codec) || (allOptions.length > 1 && rawIdx !== 0);

    if (!needsDecode) {
      releaseAudioContext();
      const nativeTracks = Array.from(video.audioTracks || []);
      if (nativeTracks.length > 1 && nativeTracks[rawIdx]) {
        nativeTracks.forEach((t, i) => {
          t.enabled = i === rawIdx;
        });
      }
      return;
    }

    // Tenta troca nativa se o navegador suportar (Safari, etc.)
    const nativeTracks = Array.from(video.audioTracks || []);
    if (!dolby(chosen.codec) && nativeTracks.length === allOptions.length) {
      try {
        nativeTracks.forEach((t, i) => {
          t.enabled = i === rawIdx;
        });
        if (nativeTracks[rawIdx]?.enabled) {
          releaseAudioContext();
          return;
        }
      } catch {}
    }

    // Decodifica a faixa escolhida (ex.: PT em MKV onde JP é a faixa 0) via mediabunny + Web Audio
    releaseAudioContext();
    try {
      if (dolby(chosen.codec)) {
        ac3Decoder ??= import("@mediabunny/ac3").then((m) =>
          m.registerAc3Decoder(),
        );
        await ac3Decoder;
      }
      if (signal.aborted || mySwitch !== switchEpoch) return;
      userMuted = video.muted;
      owned = true;
      video.muted = true;
      video.cineDecoded = true;
      const nextSink = new AudioBufferSink(chosen.track);
      const nextContext = new AudioContext();
      if (nextContext.state === "suspended") {
        await nextContext.resume().catch(() => {});
      }
      if (signal.aborted || mySwitch !== switchEpoch) {
        nextContext.close().catch(() => {});
        return;
      }
      sink = nextSink;
      context = nextContext;
      gain = context.createGain();
      gain.gain.value = userMuted ? 0 : Math.max(0, Math.min(1, video.volume));
      gain.connect(context.destination);
      playing = !video.paused && !video.seeking && video.readyState >= 2;
      if (playing) startPlayback();
    } catch {
      if (mySwitch === switchEpoch) {
        releaseAudioContext();
        report?.("Faixa indisponível neste navegador.");
      }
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
  on("cine-user-mute", (e) => {
    userMuted = !!e.detail;
    if (gain) gain.gain.value = userMuted ? 0 : Math.max(0, Math.min(1, video.volume));
  });
  on("cine-delay", (e) => {
    if (Number.isFinite(e.detail)) {
      delay = Math.max(-3, Math.min(3, e.detail));
      startPlayback();
    }
  });
  on("cine-audio-pref", (e) => {
    const next = e.detail;
    if (!exposedTracks.length) return;
    if (next === "pt" || next === "original") {
      preferred = next;
      try {
        localStorage.setItem("cinecorp.animeAudioPref", next);
      } catch {}
      const pick =
        exposedTracks.find((t) => t.pref === next) || exposedTracks[0];
      applyChoice(pick);
    } else if (typeof next === "number") {
      const pick =
        exposedTracks.find((t) => t.index === next) || exposedTracks[0];
      preferred = pick.pref;
      try {
        localStorage.setItem("cinecorp.animeAudioPref", preferred);
      } catch {}
      applyChoice(pick);
    }
  });

  async function init() {
    if (!url) return;
    report?.("Carregando áudio…");
    input = new Input({
      formats: ALL_FORMATS,
      source: new UrlSource(url, {
        parallelism: 1,
        maxCacheSize: 12 * 1024 ** 2,
        getRetryDelay: () => null,
      }),
    });
    const tracks = await input.getAudioTracks();
    if (signal.aborted) return;
    allOptions = await Promise.all(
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
    exposedTracks = buildExposedTracks(allOptions);
    if (!exposedTracks.length) {
      report?.("Áudio");
      return;
    }
    const pick =
      exposedTracks.find((t) => t.pref === preferred) || exposedTracks[0];
    await applyChoice(pick);
  }

  init().catch(() => {
    if (!signal.aborted) report?.("Áudio");
  });

  return () => {
    controller.abort();
    releaseAudioContext();
    try {
      input?.dispose?.();
    } catch {}
  };
}
