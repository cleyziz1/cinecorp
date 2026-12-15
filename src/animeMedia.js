// A mesma sala de relógio atende o vídeo HTML e o player oficial do Vimeo.
export function bindMedia(element, kind, ready, changed, notify) {
  let timer,
    disposed = false,
    off = () => {};
  const failed = () => {
    if (!disposed)
      notify(
        "Não foi possível reproduzir este vídeo. Confira o formato ou a permissão de incorporação.",
      );
  };
  const blocked = () => {
    if (!disposed) notify("Toque em reproduzir para acompanhar.");
  };
  if (kind !== "vimeo") {
    const video = element;
    const loaded = () =>
      ready({
        getCurrentTime: () => video.currentTime,
        getPlayerState: () =>
          video.seeking ? 3 : video.paused || video.ended ? 2 : 1,
        getPlaybackRate: () => video.playbackRate,
        setPlaybackRate: (r) => (video.playbackRate = r),
        playVideo: () => video.play().catch(blocked),
        pauseVideo: () => video.pause(),
        seekTo: (t) => (video.currentTime = t),
      });
    const events = ["playing", "pause", "seeked", "ratechange", "ended"];
    for (const event of events) video.addEventListener(event, changed);
    video.addEventListener("error", failed);
    if (video.readyState) loaded();
    else video.addEventListener("loadedmetadata", loaded);
    off = () => {
      video.removeEventListener("loadedmetadata", loaded);
      video.removeEventListener("error", failed);
      for (const event of events) video.removeEventListener(event, changed);
    };
  } else {
    timer = setTimeout(failed, 15000);
    import("@vimeo/player")
      .then(async ({ default: Player }) => {
        if (disposed) return;
        const p = new Player(element);
        let time = 0,
          playing = false,
          seeking = false,
          rate = 1;
        const handlers = {
          error: failed,
          timeupdate: (e) => (time = e.seconds),
          play: (e) => {
            playing = true;
            time = e.seconds;
            changed();
          },
          pause: (e) => {
            playing = false;
            time = e.seconds;
            changed();
          },
          ended: (e) => {
            playing = false;
            time = e.seconds;
            changed();
          },
          seeking: () => {
            seeking = true;
          },
          seeked: (e) => {
            time = e.seconds;
            seeking = false;
            changed();
          },
          playbackratechange: (e) => {
            rate = e.playbackRate;
            changed();
          },
        };
        for (const [event, fn] of Object.entries(handlers)) p.on(event, fn);
        off = () => {
          for (const [event, fn] of Object.entries(handlers)) p.off(event, fn);
        };
        await p.ready();
        clearTimeout(timer);
        if (disposed) return;
        ready({
          getCurrentTime: () => time,
          getPlayerState: () => (seeking ? 3 : playing ? 1 : 2),
          getPlaybackRate: () => rate,
          setPlaybackRate: (r) => p.setPlaybackRate(r).catch(() => {}),
          playVideo: () => p.play().catch(blocked),
          pauseVideo: () => p.pause().catch(failed),
          seekTo: (t) => p.setCurrentTime(t).catch(failed),
        });
      })
      .catch(failed);
  }
  return () => {
    clearTimeout(timer);
    disposed = true;
    off();
  };
}
