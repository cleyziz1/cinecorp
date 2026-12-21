import { Input, UrlSource, ALL_FORMATS, AudioBufferSink } from "mediabunny";
import { portugueseScore, originalAnimeScore } from "./audioChoice";

import { loadDolby, scheduleDecoded } from "./decodedAudio";
const dolby = (c) => c === "ac3" || c === "eac3";

function shortAnimeCode(track) {
  const code = String(track?.language || "").toLowerCase();
  const name = String(track?.label || "").toLowerCase();
  if (portugueseScore(track) > 0) return "PT";
  if (
    /^(ja|jp|jpn|japanese|japones)\b/.test(code) ||
    /japanese|japones|nihongo/.test(name)
  )
    return "JP";
  if (
    /^(zh|zho|chi|cmn|yue|chinese|chines|mandarin)\b/.test(code) ||
    /chinese|chines|mandarin/.test(name)
  )
    return "ZH";
  if (/^(ko|kor|korean|coreano)\b/.test(code) || /korean|coreano/.test(name))
    return "KO";
  return "";
}

// Robô dedicado EXCLUSIVAMENTE para animes.
// NÃO mexe no robô dos filmes (src/portuguese.js).
// Exibe APENAS Português (PT) e o idioma original do anime (JP / ZH / KO).
export function attachAnimeAudio(
  video,
  url,
  { report, onTracks, preference } = {},
) {
  const controller = new AbortController();
  const signal = controller.signal;
  const on = (event, fn) => video.addEventListener(event, fn, { signal });

  let preferred = "pt";
  try {
    const saved = localStorage.getItem("cinecorp.animeAudioPref");
    if (saved === "original" || saved === "pt") preferred = saved;
  } catch {}

  if (preference === "original" || preference === "pt") preferred = preference;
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
      delete video.cineGain;
      video.dispatchEvent(new Event("cine-audio-routing"));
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

  function failed(seq) {
    if (seq !== epoch || signal.aborted) return;
    releaseAudioContext();
    report?.("Falha na faixa selecionada. Usando o áudio do vídeo.");
  }

  async function pump(seq, ready) {
    if (context.state !== "running") await context.resume();
    if (seq !== epoch) {
      await ready?.iterator.return();
      return;
    }
    const position = () => video.currentTime - delay;
    await scheduleDecoded(
      video,
      context,
      gain,
      nodes,
      audioFrames(ready, position()),
      position,
      () => seq === epoch,
      () => {
        if (!owned) {
          owned = true;
          video.muted = true;
          video.cineDecoded = true;
        }
        clearTimeout(timer);
        timer = setTimeout(() => {
          if (!video.ended) failed(seq);
        }, 9500);
      },
    );
  }

  function startPlayback() {
    if (!sink || !context) return;
    if (video.paused || video.seeking || !playing || signal.aborted) return;
    const ready =
      prepared && Math.abs(prepared.at - (video.currentTime - delay)) < 0.35
        ? prepared
        : null;
    if (ready) prepared = null;
    clearQueue();
    const seq = epoch;
    timer = setTimeout(() => failed(seq), 15000);
    pump(seq, ready).catch(() => failed(seq));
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
    const turn = ++switchEpoch;
    video.cineAudioPending = true;
    const timeout = setTimeout(() => {
      if (signal.aborted || turn !== switchEpoch) return;
      switchEpoch++;
      delete video.cineAudioPending;
      releaseAudioContext();
      report?.("Faixa indisponível. Usando o áudio do vídeo.");
    }, 15000);
    try {
      await activate(choiceObj, turn);
    } catch {
      if (turn === switchEpoch) failed(epoch);
    } finally {
      clearTimeout(timeout);
      if (turn === switchEpoch) delete video.cineAudioPending;
    }
  }

  async function activate(choiceObj, mySwitch) {
    if (signal.aborted || !choiceObj) return;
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
      dolby(chosen.codec) ||
      (allOptions.length > 1 &&
        (rawIdx !== 0 || allOptions.slice(1).some((t) => t.main)));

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
      if (dolby(chosen.codec)) await loadDolby();
      if (signal.aborted || mySwitch !== switchEpoch) return;
      userMuted = video.muted;
      const nextSink = new AudioBufferSink(chosen.track);
      const nextContext = new AudioContext();
      sink = nextSink;
      context = nextContext;
      gain = context.createGain();
      gain.gain.value = userMuted ? 0 : Math.max(0, Math.min(1, video.volume));
      gain.connect(context.destination);
      video.cineGain = gain;
      video.dispatchEvent(new Event("cine-audio-routing"));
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
  on("volumechange", syncVolume);
  on("cine-user-mute", (e) => {
    userMuted = !!e.detail;
    if (gain)
      gain.gain.value = userMuted ? 0 : Math.max(0, Math.min(1, video.volume));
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
      const pick =
        exposedTracks.find((t) => t.pref === next) || exposedTracks[0];
      applyChoice(pick);
    } else if (typeof next === "number") {
      const pick =
        exposedTracks.find((t) => t.index === next) || exposedTracks[0];
      preferred = pick.pref;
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

  video.cineAudioPending = true;
  const startup = setTimeout(() => {
    if (!switchEpoch) delete video.cineAudioPending;
  }, 15000);
  init()
    .catch(() => {
      if (!signal.aborted) report?.("Áudio");
    })
    .finally(() => {
      clearTimeout(startup);
      if (!signal.aborted && !switchEpoch) delete video.cineAudioPending;
    });

  return () => {
    controller.abort();
    clearTimeout(startup);
    switchEpoch++;
    delete video.cineAudioPending;
    releaseAudioContext();
    try {
      input?.dispose?.();
    } catch {}
  };
}
