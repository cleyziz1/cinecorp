import { liveSource } from "./src/live.js";

const valid = (key) =>
  typeof key === "string" && key.length <= 40 && !!liveSource(key);
const send = (socket, data) => {
  if (socket.readyState !== 1) return;
  try {
    socket.send(JSON.stringify(data));
  } catch {
    /* Uma aba em fechamento não interrompe a entrega às outras. */
  }
};

// Reserva temporária do objeto da sala, sem gravar a fila no banco.
const reservationMs = 10 * 60 * 1000;
export function liveGrace(expire) {
  let pending, timer;
  function clear() {
    clearTimeout(timer);
    pending = null;
  }
  return {
    get() {
      return pending?.until > Date.now() ? pending : null;
    },
    hold(state) {
      clear();
      pending = { ...state, until: Date.now() + reservationMs };
      timer = setTimeout(() => {
        clear();
        expire();
      }, reservationMs);
      timer.unref?.();
    },
    clear,
  };
}
export function liveRoom(sockets, read, write, grace) {
  const peers = [...sockets].filter((p) => p.readyState === 1);
  const owner = () => peers.find((p) => read(p)?.role === "host");
  const host = owner();
  const state = host ? read(host) : grace?.get();
  const count = () => peers.filter((p) => read(p)?.role === "guest").length + 1;
  function announce() {
    const active = owner();
    const current = active ? read(active) : grace?.get();
    const size = current ? count() : 0;
    for (const p of peers) {
      if (!current && read(p)?.role === "guest") write(p, { role: "lobby" });
      const role = read(p)?.role || "lobby";
      send(p, {
        type: "room",
        role,
        count: size,
        key: current?.key || "",
        session: current?.session,
        recovering: !!current && !active,
        ticket: role === "host" ? current.ticket : undefined,
        queue: role === "guest" ? current.queue : undefined,
      });
    }
  }
  function disconnect(p, old = read(p)) {
    if (old?.role === "host" && !host && old.ticket) grace?.hold(old);
    announce();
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
    if (m.type === "ping") return send(p, { type: "pong" });
    if (m.type === "resume" && role === "lobby") {
      if (
        !state?.ticket ||
        state.ticket !== m.ticket ||
        state.session !== m.session
      )
        return deny("Esta sessão já terminou.");
      if (host) {
        write(host, { role: "lobby" });
        host.close(4000, "replaced");
      }
      grace?.clear();
      write(p, {
        role: "host",
        session: state.session,
        ticket: state.ticket,
        key: state.key,
        queue: state.queue,
      });
      announce();
      send(p, { type: "sample" });
      return;
    }
    if (m.type === "leave" && role !== "lobby") {
      if (role === "host") {
        // Saída explícita do anfitrião encerra a sala para todos os espectadores.
        grace?.clear();
        for (const other of peers)
          if (read(other)?.role === "guest") {
            write(other, { role: "lobby" });
            send(other, {
              type: "error",
              error: "O anfitrião encerrou a sala.",
            });
          }
      }
      write(p, { role: "lobby" });
      announce();
      return;
    }
    if (m.type === "join" && role === "lobby") {
      if (
        !host ||
        state.key !== m.key ||
        (m.session && m.session !== state.session)
      )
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
    if (m.type === "open" ? state || role !== "lobby" : p !== host)
      return deny("Apenas o anfitrião pode controlar esta sala.");
    if (
      !valid(m.key) ||
      !Array.isArray(m.queue) ||
      m.queue.length > 20 ||
      !m.queue.every(valid) ||
      new Set([m.key, ...m.queue]).size !== m.queue.length + 1
    )
      return deny("Fila inválida.");
    write(p, {
      role: "host",
      key: m.key,
      queue: m.queue,
      session: state?.session || crypto.randomUUID(),
      ticket: state?.ticket || crypto.randomUUID(),
    });
    announce();
  }
  return { announce, message, disconnect };
}
