export function videoId(value) {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" || url.username || url.password || url.port)
      return null;
    let id;
    if (url.hostname === "youtu.be") id = url.pathname.slice(1);
    else if (
      ["www.youtube.com", "youtube.com", "m.youtube.com"].includes(url.hostname)
    ) {
      id =
        url.pathname === "/watch"
          ? url.searchParams.get("v")
          : url.pathname.match(/^\/(?:live|embed)\/([\w-]{11})\/?$/)?.[1];
    }
    return /^[\w-]{11}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

// Uma amostra isolada ou atrasada não deve provocar um salto no vídeo.
export function followClock() {
  let direction = 0,
    nextSeek = 0,
    interval = 6000;
  return (player, sample, now) => {
    const age = now - sample.at;
    const state = player.getPlayerState();
    if (
      age < 0 ||
      age > 3000 ||
      !Number.isFinite(sample.time) ||
      sample.time < 0 ||
      state === 3
    ) {
      direction = 0;
      return "Aguardando sinal";
    }
    const target = sample.time + (sample.playing ? age / 1000 : 0);
    const delta = target - player.getCurrentTime();
    if (Math.abs(delta) <= (sample.playing ? 0.75 : 0.3)) {
      direction = 0;
      interval = 6000;
      return "Em sincronia";
    }
    const confirmed = direction === Math.sign(delta);
    direction = Math.sign(delta);
    if (confirmed && now >= nextSeek) {
      player.seekTo(target, true);
      nextSeek = now + interval;
      interval = Math.min(interval * 2, 60000);
      direction = 0;
    }
    return "Ajustando a sincronia";
  };
}
