// Somente o vídeo do Blogger incorporado no CineCorp. Sem rede ou armazenamento.
(() => {
  const sites = [
    "https://cinepomp.vercel.app",
    "https://cinecorpomp.vercel.app",
  ];
  const origins = location.ancestorOrigins;
  const site =
    origins.length === 2 &&
    origins[0] === "https://www.blogger.com" &&
    sites.includes(origins[1])
      ? origins[1]
      : null;
  if (!site) return;
  let until = 0,
    mode = "",
    pending = false,
    lastSeek = -Infinity;
  function report() {
    if (performance.now() > until) return;
    const v = document.querySelector("video");
    if (!v || v.readyState < 1) return;
    top.postMessage(
      {
        type: "cinecorp:position",
        time: v.currentTime,
        playing: !v.paused && !v.ended,
        rate: v.playbackRate,
      },
      site,
    );
  }
  for (const event of [
    "play",
    "pause",
    "seeked",
    "ratechange",
    "playing",
    "ended",
  ])
    document.addEventListener(
      event,
      () => {
        if (mode === "host") report();
      },
      true,
    );
  window.addEventListener("message", (e) => {
    const m = e.data;
    if (e.source !== top || e.origin !== site || m?.type !== "cinecorp:sync")
      return;
    if (m.role !== "host" && m.role !== "guest") return;
    mode = m.role;
    until = performance.now() + 4000;
    const v = document.querySelector("video");
    if (!v || v.readyState < 1) return;
    if (mode === "host") {
      report();
      return;
    }
    if (
      !Number.isFinite(m.time) ||
      m.time < 0 ||
      m.time >= 86400 ||
      typeof m.playing !== "boolean"
    )
      return;
    if (
      Number.isFinite(m.rate) &&
      m.rate >= 0.25 &&
      m.rate <= 2 &&
      v.playbackRate !== m.rate
    )
      v.playbackRate = m.rate;
    const drift = Math.abs(v.currentTime - m.time);
    if (!m.playing && !v.paused) v.pause();
    if (
      !v.seeking &&
      drift > (m.playing ? 0.75 : 0.25) &&
      (!m.playing || drift > 3 || performance.now() - lastSeek > 4000)
    ) {
      v.currentTime = m.time;
      lastSeek = performance.now();
    }
    if (m.playing && v.paused && !pending) {
      pending = true;
      v.play()
        .catch(() => {})
        .finally(() => {
          pending = false;
          report();
        });
    }
    report();
  });
})();
