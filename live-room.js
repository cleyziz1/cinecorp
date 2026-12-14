import { liveSource } from "./src/live.js";

const valid = (key) =>
  typeof key === "string" && key.length <= 40 && !!liveSource(key);
const send = (socket, data) => {
  if (socket.readyState === 1) socket.send(JSON.stringify(data));
};

// A sala existe enquanto o socket do anfitrião existir. No Worker, o anexo
// fica associado à conexão mesmo após a hibernação do Durable Object.
export function liveRoom(sockets, read, write) {
  const peers = [...sockets].filter((p) => p.readyState === 1);
  const host = peers.find((p) => read(p)?.role === "host");
  const state = host && read(host);
  const count = () => peers.filter((p) => read(p)?.role !== "lobby").length;
  function announce() {
    const owner = peers.find((p) => read(p)?.role === "host");
    const current = owner && read(owner);
    const size = owner ? count() : 0;
    for (const p of peers) {
      if (!owner && read(p)?.role === "guest") write(p, { role: "lobby" });
      const role = read(p)?.role || "lobby";
      send(p, {
        type: "room",
        role,
        count: size,
        key: current?.key || "",
        queue: role === "guest" ? current.queue : undefined,
      });
    }
  }
  function message(p, raw) {
    if (typeof raw !== "string" || raw.length > 1024) return p.close(1008);
    let m;
    try {
      m = JSON.parse(raw);
    } catch {
      return;
    }
    if (!m || !peers.includes(p)) return;
    const role = read(p)?.role;
    const deny = (error) => send(p, { type: "error", error });
    if (m.type === "leave" && role !== "lobby") {
      write(p, { role: "lobby" });
      announce();
      return;
    }
    if (m.type === "join" && role === "lobby") {
      if (!host || state.key !== m.key)
        return deny("O conteúdo mudou. Confira a sala e tente novamente.");
      if (count() >= 12) return deny("A sala está cheia.");
      write(p, { role: "guest" });
      announce();
      send(host, { type: "sample" });
      return;
    }
    if (
      m.type === "clock" &&
      p === host &&
      m.key === state.key &&
      liveSource(m.key).id
    ) {
      if (
        typeof m.playing !== "boolean" ||
        !Number.isFinite(m.time) ||
        m.time < 0 ||
        m.time > 1e9
      )
        return;
      const now = Date.now();
      if (now - state.sent < 250 && state.playing === m.playing) return;
      write(p, { ...state, sent: now, playing: m.playing });
      for (const guest of peers)
        if (read(guest)?.role === "guest")
          send(guest, {
            type: "clock",
            key: m.key,
            time: m.time,
            playing: m.playing,
          });
      return;
    }
    if (m.type !== "open" && m.type !== "update") return;
    if (m.type === "open" ? host || role !== "lobby" : p !== host)
      return deny("Apenas o anfitrião pode controlar esta sala.");
    if (
      !valid(m.key) ||
      !Array.isArray(m.queue) ||
      m.queue.length > 20 ||
      !m.queue.every(valid) ||
      new Set([m.key, ...m.queue]).size !== m.queue.length + 1
    )
      return deny("Fila inválida.");
    write(p, { role: "host", key: m.key, queue: m.queue });
    announce();
  }
  return { announce, message };
}
