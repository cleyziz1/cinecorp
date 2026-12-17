// Lê o player que a sala de animes já controla, sem criar outro.
export function playerHandle(element) {
  if (!element?.isConnected) return null;
  if (element.tagName === "VIDEO")
    return {
      failed: !!element.error,
      duration: Number.isFinite(element.duration) ? element.duration : 0,
      position: element.currentTime,
      playing: !element.paused && !element.ended && element.readyState > 2,
      ended: element.ended,
      seek: (t) => (element.currentTime = t),
      play: () => element.play()?.catch(() => {}),
    };
  // AnimeDuo registra o iframe na API do YouTube. Aqui só a instância é lida.
  const player = element.id && window.YT?.get?.(element.id);
  if (typeof player?.getDuration !== "function") return null;
  const state = player.getPlayerState();
  return {
    failed: false,
    duration: player.getDuration() || 0,
    position: player.getCurrentTime() || 0,
    playing: state === 1,
    ended: state === 0,
    seek: (t) => player.seekTo(t, true),
    play: () => player.playVideo(),
  };
}
export function clock(seconds) {
  const s = Math.floor(seconds);
  const pad = (n) => String(n).padStart(2, "0");
  const hours = Math.floor(s / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  return (hours ? hours + ":" + pad(minutes) : minutes) + ":" + pad(s % 60);
}
