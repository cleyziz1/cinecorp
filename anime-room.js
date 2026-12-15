// A sala só transporta o episódio, o relógio e a negociação WebRTC.
export const animeRoute =
  /^\/api\/anime-room\/([a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})\/(host|guest)$/;
export function canJoin(peers, role) {
  return role === "host"
    ? peers.length === 0
    : role === "guest" && peers.length === 1 && peers[0].role === "host";
}
export function announceAnime(peers) {
  if (!peers.some((p) => p.role === "host")) {
    for (const p of peers) p.ws.close(1000, "ended");
    return;
  }
  for (const p of peers)
    p.ws.send(JSON.stringify({ type: "count", count: peers.length }));
}
export function relayAnime(peers, ws, raw) {
  if (typeof raw !== "string" || raw.length > 24576) return ws.close(1008);
  const sender = peers.find((p) => p.ws === ws),
    other = peers.find((p) => p.ws !== ws);
  if (!sender || !other) return;
  let m;
  try {
    m = JSON.parse(raw);
  } catch {
    return;
  }
  if (!m) return;
  const host = sender.role === "host";
  const send = (data) => other.ws.send(JSON.stringify(data));
  if (
    host &&
    m.type === "episode" &&
    typeof m.slug === "string" &&
    /^[a-zA-Z0-9_-]{1,300}$/.test(m.slug)
  ) {
    send({ type: "episode", slug: m.slug });
  } else if (
    m.type === "clock" &&
    host &&
    Number.isFinite(m.time) &&
    m.time >= 0 &&
    m.time < 86400 &&
    typeof m.playing === "boolean"
  ) {
    send({
      type: "clock",
      ...(typeof m.video === "string" && /^[\w-]{11}$/.test(m.video)
        ? { video: m.video }
        : {}),
      time: m.time,
      playing: m.playing,
      rate: [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].includes(m.rate)
        ? m.rate
        : 1,
    });
  } else if (
    m.type === (host ? "offer" : "answer") &&
    typeof m.sdp === "string" &&
    m.sdp.startsWith("v=0")
  ) {
    send({ type: m.type, sdp: m.sdp });
  } else if (
    m.type === "ice" &&
    typeof m.candidate === "string" &&
    m.candidate.length < 2048 &&
    typeof m.sdpMid === "string"
  ) {
    send({ type: "ice", candidate: m.candidate, sdpMid: m.sdpMid });
  }
}
