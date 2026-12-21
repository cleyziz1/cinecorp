import { warmRoomVideo } from "./filmSync.js";
import { getPlan } from "./playbackPlan.js";
import { nativePortuguese } from "./audioChoice";
import hints from "./audioHints.json";
const labels = {
  native: "Português",
  prepared: "Português",
  absent: "Sem faixa em português no arquivo",
  pending: "Português em processamento",
  unknown: "",
};

export function attachAudio(video, url, report, retry) {
  const audio = new Audio(),
    abort = new AbortController();
  const listen = (el, type, fn) =>
    el.addEventListener(type, fn, { signal: abort.signal });
  audio.preload = "auto";
  audio.crossOrigin = "anonymous";
  video.cineAudio = audio;
  const wasMuted = video.muted;
  audio.muted = wasMuted;
  video.dispatchEvent(new Event("cine-audio-routing"));
  let delay = 0;
  let watchdog = setTimeout(fallback, 18000);
  listen(video, "cine-delay", (e) => {
    if (Number.isFinite(e.detail)) {
      delay = Math.min(3, Math.max(-3, e.detail));
      align(true);
    }
  });
  let hls,
    running = false,
    starting = false;
  function stop() {
    if (abort.signal.aborted) return;
    abort.abort();
    hls?.destroy();
    delete video.cineAudio;
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
    clearTimeout(watchdog);
    video.muted = wasMuted;
    video.dispatchEvent(new Event("cine-audio-routing"));
  }
  function fallback() {
    if (abort.signal.aborted) return;
    stop();
    report("Falha na faixa separada. Verificando o áudio do vídeo.");
    retry();
  }
  function align(force) {
    if (!audio.readyState || (video.seeking && force !== true)) return;
    const target = Math.max(0, video.currentTime - delay);
    if (
      (force === true || Math.abs(audio.currentTime - target) > 0.35) &&
      (force === true || !audio.seeking)
    )
      audio.currentTime = target;
  }
  function follow() {
    if (!running || video.paused || video.seeking || abort.signal.aborted)
      return;
    align();
    if (
      audio.ended &&
      video.duration - video.currentTime <= Math.max(1, -delay + 0.5)
    )
      return;
    if (!starting && audio.paused && audio.readyState) {
      starting = true;
      audio
        .play()
        .catch((e) => {
          if (abort.signal.aborted || e.name === "AbortError") return;
          if (e.name === "NotAllowedError") {
            video.pause();
            report("Toque em reproduzir para ativar o áudio em português.");
          } else fallback();
        })
        .finally(() => {
          starting = false;
        });
    }
  }
  const settings = () => {
    audio.volume = video.volume;
    audio.playbackRate = video.playbackRate;
  };
  settings();
  for (const event of ["volumechange", "ratechange"])
    listen(video, event, settings);
  for (const event of ["pause", "waiting", "seeking", "ended"])
    listen(video, event, () => {
      running = false;
      clearTimeout(watchdog);
      if (
        event !== "ended" &&
        (audio.readyState < 3 || audio.seeking || event === "seeking")
      )
        watchdog = setTimeout(fallback, 18000);
      audio.pause();
      if (event === "seeking") align(true);
    });
  listen(video, "playing", () => {
    running = true;
    clearTimeout(watchdog);
    if (audio.paused || audio.readyState < 3)
      watchdog = setTimeout(fallback, 18000);
    follow();
  });
  listen(video, "timeupdate", follow);
  listen(video, "seeked", align);
  listen(audio, "loadedmetadata", align);
  listen(audio, "canplay", () => {
    if (!running || !audio.paused) clearTimeout(watchdog);
    follow();
  });
  listen(audio, "waiting", () => {
    clearTimeout(watchdog);
    watchdog = setTimeout(fallback, 12000);
  });
  listen(audio, "playing", () => {
    clearTimeout(watchdog);
    video.muted = true;
    report(labels.prepared);
  });
  listen(audio, "seeked", () => {
    if (!running && audio.readyState >= 3) clearTimeout(watchdog);
  });
  listen(audio, "ended", () => {
    if (
      !video.ended &&
      video.duration - video.currentTime > Math.max(1, -delay + 0.5)
    )
      fallback();
  });
  listen(audio, "error", fallback);
  if (
    url.endsWith(".m3u8") &&
    !audio.canPlayType("application/vnd.apple.mpegurl")
  ) {
    import("hls.js/dist/hls.light.mjs")
      .then(({ default: Hls }) => {
        if (abort.signal.aborted) return;
        if (!Hls.isSupported()) return fallback();
        hls = new Hls();
        hls.on(Hls.Events.ERROR, (_, e) => {
          if (e.fatal) fallback();
        });
        hls.loadSource(url);
        hls.attachMedia(audio);
      })
      .catch(fallback);
  } else audio.src = url;
  if (!video.paused && video.readyState >= 3) {
    running = true;
    follow();
  }
  return stop;
}

export function prepareMovie(
  video,
  endpoint,
  id,
  report,
  reset,
  pending,
  addedAt,
  warm = false,
  savedTrack,
) {
  const route = "/api/play/" + id,
    url = endpoint + route;
  let cancelled = false,
    timer,
    detach,
    attempted = false;
  const hint = hints[id]?.[0] === addedAt ? hints[id]?.[1] : null;
  let release,
    generation = 0;
  const cancelLocal = () => {
    generation++;
    release?.();
    release = null;
    delete video.cineAudioPending;
  };
  const native = () => {
    if (preferredAudio === "pt" && !detach && nativePortuguese(video)) {
      cancelLocal();
      report(labels.native);
      return true;
    }
    return false;
  };
  let preferredAudio = "pt";
  try {
    const saved = localStorage.getItem("cinecorp.audioPref");
    if (saved === "original" || saved === "pt") preferredAudio = saved;
  } catch {}
  if (Number.isInteger(savedTrack) && savedTrack >= 0)
    preferredAudio = savedTrack;
  const onAudioPref = (e) => {
    const next = e.detail;
    if (next === "pt" || next === "original" || typeof next === "number") {
      if (detach && next !== "pt") {
        detach();
        detach = null;
      }
      if (detach) return;
      preferredAudio = next;
      inspect(true);
    }
  };
  video.addEventListener("cine-audio-pref", onAudioPref);
  const inspect = async (force = false) => {
    if (
      cancelled ||
      (!force && preferredAudio === "pt" && native()) ||
      !video.src
    )
      return;
    if (!force && hint === "native" && preferredAudio === "pt") {
      report(labels.native);
      return;
    }
    if (!force && hint === "single") return;
    cancelLocal();
    const seq = generation;
    video.cineAudioPending = true;
    try {
      const { localAudio } = await import("./decodedAudio");
      if (seq !== generation || cancelled || detach) return;
      release = localAudio(video, video.src, report, hint === "decode", {
        preferred: preferredAudio,
        onTracks: (tracks, activeIndex) => {
          video.dispatchEvent(
            new CustomEvent("cine-audio-tracks", {
              detail: { tracks, activeIndex },
            }),
          );
        },
      });
    } catch {
      if (!cancelled && seq === generation) {
        cancelLocal();
        report("Usando o áudio do vídeo.");
      }
    }
  };
  video.addEventListener("loadedmetadata", native);
  video.audioTracks?.addEventListener("addtrack", native);
  let warming = warm && warmRoomVideo(video, url);
  if (warming && !detach && (hint === "decode" || !hint)) inspect();
  async function check() {
    let plan;
    try {
      plan = await getPlan(id);
    } catch {
      plan = { status: "unknown", retry: true };
    }
    if (cancelled) return;
    pending(
      plan.drivePending
        ? "Aguardando conexão do CineCorp com o Drive."
        : plan.converting
          ? "Preparando a versão MP4. O filme será carregado automaticamente quando estiver pronto."
          : "",
    );
    if (plan.converting) {
      report("Conversão para MP4 compatível");
      timer = setTimeout(check, 60000);
      return;
    }
    if (!detach)
      report(
        plan.videoPending
          ? "Vídeo compatível em processamento"
          : labels[plan.status],
      );
    if (plan.audio && !detach && preferredAudio === "pt") {
      cancelLocal();
      detach = attachAudio(video, url + "/" + plan.audio, report, () => {
        detach = null;
        inspect(true);
      });
    }
    if (
      !video.hasAttribute("src") ||
      ((warming || video.error) && plan.compat && !attempted)
    ) {
      attempted = plan.compat;
      reset();
      video.src = attempted ? url + "/compat.mp4" : url;
      if (!detach) inspect();
    } else if (warming && !detach && !release) inspect();
    if (warming) {
      warming = false;
      delete video.cinePlanPending;
      video.dispatchEvent(new Event("cine-plan"));
    }
    if (plan.videoPending || plan.status === "pending" || plan.retry)
      timer = setTimeout(check, 60000);
  }
  check();
  return () => {
    cancelled = true;
    if (warming) delete video.cinePlanPending;
    cancelLocal();
    clearTimeout(timer);
    video.removeEventListener("loadedmetadata", native);
    video.removeEventListener("cine-audio-pref", onAudioPref);
    video.audioTracks?.removeEventListener("addtrack", native);
    detach?.();
  };
}
