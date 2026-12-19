// Metade da ida e volta até a sala, em segundos. Descarta picos e não
// depende de os relógios dos dois computadores estarem acertados.
export function filmLatency() {
  const samples = [];
  return {
    sample(ms) {
      if (!Number.isFinite(ms) || ms < 0 || ms > 1000) return;
      samples.push(ms);
      if (samples.length > 5) samples.shift();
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
  if (stopped) return gap > 0.05 ? { rate: 1, seek: target } : normal;
  // Evita reiniciar o carregamento em conexões lentas.
  if (
    gap > 0.4 &&
    (sinceSeek >= 2500 || gap > 4) &&
    (video.readyState >= 3 || gap > 1.25)
  )
    return { rate: 1, seek: target };
  if (gap <= 0.055 || video.readyState < 3 || video.paused) return normal;
  return { rate: 1 + Math.max(-0.05, Math.min(0.05, drift * 0.4)) };
}
