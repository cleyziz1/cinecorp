const labels = {
  native: "Português",
  prepared: "Português",
  absent: "Sem faixa em português no arquivo",
  pending: "Português em processamento",
  unknown: "",
};

function preferPortuguese(v) {
  const tracks = Array.from(v.audioTracks || []);
  const target = tracks.find(
    (t) =>
      /^(pt|por)(-|$)/i.test(t.language) ||
      /portugu[eê]s|dublado/i.test(t.label),
  );
  if (target) for (const t of tracks) t.enabled = t === target;
  return !!target;
}

function attachAudio(video, url, report) {
  const audio = new Audio(),
    abort = new AbortController();
  const listen = (el, type, fn) =>
    el.addEventListener(type, fn, { signal: abort.signal });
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
    report("Falha no áudio em português. Usando a faixa do vídeo.");
  }
  function align(force) {
    if (!audio.readyState || video.seeking) return;
    const target = Math.max(0, video.currentTime - delay);
    if (
      (force === true || Math.abs(audio.currentTime - target) > 0.35) &&
      !audio.seeking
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

export function prepareMovie(video, endpoint, id, report, reset, pending) {
  const route = "/api/play/" + id,
    url = endpoint + route;
  let cancelled = false,
    timer,
    detach,
    attempted = false;
  const native = () => {
    if (!detach && preferPortuguese(video)) report(labels.native);
  };
  video.addEventListener("loadedmetadata", native);
  video.audioTracks?.addEventListener("addtrack", native);
  async function check() {
    let plan;
    try {
      const response = await fetch(route + "/plan", {
        signal: AbortSignal.timeout(14000),
      });
      if (!response.ok) throw Error();
      plan = await response.json();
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
      report("Conversão de AVI para MP4");
      timer = setTimeout(check, 60000);
      return;
    }
    if (!detach)
      report(
        plan.videoPending
          ? "Vídeo compatível em processamento"
          : labels[plan.status],
      );
    if (plan.audio && !detach)
      detach = attachAudio(video, url + "/" + plan.audio, report);
    if (
      !video.hasAttribute("src") ||
      (video.error && plan.compat && !attempted)
    ) {
      attempted = plan.compat;
      reset();
      video.src = attempted ? url + "/compat.mp4" : url;
    }
    if (plan.videoPending || plan.status === "pending" || plan.retry)
      timer = setTimeout(check, 60000);
  }
  check();
  return () => {
    cancelled = true;
    clearTimeout(timer);
    video.removeEventListener("loadedmetadata", native);
    video.audioTracks?.removeEventListener("addtrack", native);
    detach?.();
  };
}
