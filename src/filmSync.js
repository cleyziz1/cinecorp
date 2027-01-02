// Metade da ida e volta até a sala, em segundos. Descarta picos e não
// depende de os relógios dos dois computadores estarem acertados.
export function filmLatency() {
  const samples = [];
  return {
    sample(ms) {
      if (!Number.isFinite(ms) || ms < 0 || ms > 1000) return;
      samples.push(ms);
      if (samples.length > 10) samples.shift();
    },
    get seconds() {
      return samples.length ? Math.min(...samples) / 2000 : 0;
    },
  };
}

export function filmCorrection(video, packet, latency, sinceSeek) {
  const stopped = packet.paused;
  const travel = stopped ? 0 : latency + (packet.transit || 0);
  const target = Math.min(packet.time + travel, video.duration || Infinity);
  const drift = target - video.currentTime;
  const gap = Math.abs(drift);
  const normal = { rate: 1 };
  if (!video.readyState || video.seeking) return normal;
  if (stopped) return gap > 0.025 ? { rate: 1, seek: target } : normal;
  // Só uma mudança deliberada ou um desvio grande justifica descartar o quadro.
  if (
    (packet.jump && gap > 0.1) ||
    (sinceSeek >= 4000 &&
      video.readyState >= 3 &&
      (gap > 1.5 || (gap > 0.8 && buffered(video, target) > 0.5)))
  )
    return { rate: 1, seek: target };
  if (gap <= 0.021 || video.readyState < 3 || video.paused) return normal;
  return { rate: 1 + Math.max(-0.05, Math.min(0.05, drift * 1.15)) };
}

export function buffered(v, time = v?.currentTime) {
  if (v?.buffered)
    for (let i = 0; i < v.buffered.length; i++)
      if (
        // O primeiro quadro do MKV pode começar alguns ms após o relógio.
        v.buffered.start(i) <= time + 0.05 &&
        time <= v.buffered.end(i)
      )
        return v.buffered.end(i) - Math.max(time, v.buffered.start(i));
  return 0;
}

// Use o próprio player para preservar os bytes baixados até o Play.
export function warmRoomVideo(video, url) {
  if (video.hasAttribute("src")) return false;
  video.cinePlanPending = true;
  video.preload = "auto";
  video.src = url;
  return true;
}

export function prepared(video, time) {
  const remaining = Number.isFinite(video.duration)
    ? Math.max(0, video.duration - video.currentTime - 0.05)
    : 1.5;
  return (
    !video.cinePlanPending &&
    !video.cineAudioPending &&
    (!video.cineAudio ||
      (video.cineAudio.readyState >= 3 && !video.cineAudio.seeking)) &&
    video.readyState >= 3 &&
    !video.seeking &&
    !video.error &&
    Math.abs(video.currentTime - time) < 0.1 &&
    buffered(video) >= Math.min(1.5, remaining)
  );
}
