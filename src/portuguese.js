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
  let delay = 0;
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
    video.muted = false;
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
  video.muted = true;
  settings();
  for (const event of ["volumechange", "ratechange"])
    listen(video, event, settings);
  for (const event of ["pause", "waiting", "seeking", "ended"])
    listen(video, event, () => {
      running = false;
      audio.pause();
      if (event === "seeking") align(true);
    });
  listen(video, "playing", () => {
    running = true;
    follow();
  });
  listen(video, "timeupdate", follow);
  listen(video, "seeked", align);
  listen(audio, "loadedmetadata", align);
  listen(audio, "canplay", follow);
  listen(audio, "playing", () => report(labels.prepared));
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
  };
  const native = () => {
    if (!detach && nativePortuguese(video)) {
      cancelLocal();
      report(labels.native);
      return true;
    }
    return false;
  };
  const inspect = async (force = false) => {
    if (cancelled || native() || !video.src) return;
    if (!force && hint === "native") {
      report(labels.native);
      return;
    }
    if (!force && hint === "single") return;
    cancelLocal();
    const seq = generation;
    if (hint === "decode") {
      video.muted = true;
      release = () => {
        video.muted = false;
      };
    }
    try {
      const { localAudio } = await import("./decodedAudio");
      if (seq !== generation || cancelled || detach) return;
      release = localAudio(video, video.src, report, hint === "decode");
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
  if (warming && (hint === "sidecar" || hint === "decode")) video.muted = true;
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
    if (plan.audio && !detach) {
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
    if (!plan.audio && !detach && !release && video.muted && hint === "sidecar")
      video.muted = false;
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
    video.audioTracks?.removeEventListener("addtrack", native);
    detach?.();
  };
}
