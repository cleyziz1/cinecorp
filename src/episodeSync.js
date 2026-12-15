const origin = "https://youtube.googleapis.com";

// Só o frame do episódio atual pode fornecer o relógio da sala.
export function episodeSync(frame, guest, send, notify) {
  let last = null,
    received = 0;
  const target = () => {
    const parent = frame?.contentWindow;
    return parent?.length ? parent[0] : null;
  };
  function read(e) {
    const m = e.data;
    if (
      e.origin !== origin ||
      !e.source ||
      e.source !== target() ||
      m?.type !== "cinecorp:position" ||
      !Number.isFinite(m.time) ||
      typeof m.playing !== "boolean"
    )
      return;
    received = performance.now();
    if (!guest) {
      send({ type: "clock", time: m.time, playing: m.playing, rate: m.rate });
      notify("2 pessoas · Você controla a reprodução");
    } else if (last) {
      notify(
        last.playing && !m.playing
          ? "Toque em reproduzir para acompanhar."
          : Math.abs(m.time - last.time) > 1.5
            ? "Ajustando a sincronia…"
            : "Você acompanha o anfitrião",
      );
    }
  }
  function update() {
    if (!received || performance.now() - received > 5000)
      notify("Dê play no episódio para ativar a sincronia.");
    if (guest && !last) return;
    const message = { type: "cinecorp:sync", role: guest ? "guest" : "host" };
    if (guest) {
      const age = (performance.now() - last.at) / 1000;
      if (age > 5) {
        notify("Aguardando o anfitrião…");
        return;
      }
      Object.assign(message, {
        playing: last.playing,
        rate: last.rate,
        time: last.time + (last.playing ? age * last.rate : 0),
      });
    }
    target()?.postMessage(message, origin);
  }
  window.addEventListener("message", read);
  update();
  const timer = setInterval(update, 1200);
  return {
    receive(m) {
      if (guest && m.type === "clock") {
        last = { ...m, at: performance.now() };
        update();
      }
    },
    close() {
      clearInterval(timer);
      window.removeEventListener("message", read);
    },
  };
}
