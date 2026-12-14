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
          : url.pathname.match(
              /^\/(?:live|embed|shorts)\/([\w-]{11})\/?$/,
            )?.[1];
    }
    return /^[\w-]{11}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

// O fragmento guarda só o provedor e o identificador, nunca a URL enviada.
export function liveSource(key) {
  if (/^[\w-]{11}$/.test(key)) return { provider: "YouTube", id: key };
  const vod = key.match(/^twitch\/videos\/(\d{1,20})$/);
  if (vod) return { provider: "Twitch", video: vod[1] };
  const match = key.match(/^(twitch|kick)\/([a-z0-9_-]{1,32})$/i);
  if (!match) return null;
  const twitch = match[1].toLowerCase() === "twitch";
  const channel = match[2].toLowerCase();
  if (twitch && !/^\w{1,25}$/.test(channel)) return null;
  if (
    [
      "directory",
      "videos",
      "settings",
      "login",
      "signup",
      "downloads",
      "subscriptions",
      "search",
      "browse",
      "categories",
      "following",
      "moderator",
      "dashboard",
      "friends",
      "clips",
    ].includes(channel)
  )
    return null;
  return { provider: twitch ? "Twitch" : "Kick", channel };
}

export function liveKey(value) {
  const youtube = videoId(value);
  if (youtube) return youtube;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" || url.username || url.password || url.port)
      return null;
    const host = url.hostname.replace(/^www\./, "");
    const provider =
      host === "kick.com"
        ? "kick"
        : ["twitch.tv", "m.twitch.tv"].includes(host)
          ? "twitch"
          : null;
    if (!provider) return null;
    const key = provider + url.pathname.replace(/\/$/, "").toLowerCase();
    return liveSource(key) ? key : null;
  } catch {
    return null;
  }
}

export function playerUrl(source, hostname) {
  if (source.provider === "Kick")
    return (
      "https://player.kick.com/" + source.channel + "?autoplay=true&muted=true"
    );
  const query = new URLSearchParams({
    parent: hostname,
    autoplay: "true",
    muted: "true",
  });
  if (source.video) query.set("video", "v" + source.video);
  else query.set("channel", source.channel);
  return "https://player.twitch.tv/?" + query;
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
