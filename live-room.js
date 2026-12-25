import { liveSource } from "./src/live.js";

const valid = (key) =>
  typeof key === "string" && key.length <= 40 && !!liveSource(key);
const cleanIdentity = (id) => {
  if (!id || typeof id !== "object") return null;
  const name = typeof id.name === "string" ? id.name.trim().slice(0, 32) : "";
  const avatar =
    Number.isInteger(id.avatar) && id.avatar >= 0 && id.avatar < 22
      ? id.avatar
      : 0;
  return name ? { name, avatar } : null;
};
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
  function announce(includeHostQueue = false) {
    const active = owner();
    const current = active ? read(active) : grace?.get();
    const size = current ? count() : 0;
    const members = [];
    if (active) {
      const h = read(active);
      members.push({
        id: "host",
        role: "host",
        name: h?.name || "Anfitrião",
        avatar: Number.isInteger(h?.avatar) ? h.avatar : 0,
        canQueue: true,
      });
    }
    let guestNum = 0;
    for (const x of peers) {
      const info = read(x);
      if (info?.role !== "guest") continue;
      guestNum++;
      members.push({
        id: info.peerId || "g-" + guestNum,
        role: "guest",
        name: info.name || "Convidado " + guestNum,
        avatar: Number.isInteger(info.avatar) ? info.avatar : 0,
        canQueue: info.canQueue !== false,
      });
    }
    for (const p of peers) {
      if (!current && read(p)?.role === "guest") write(p, { role: "lobby" });
      const info = read(p);
      const role = info?.role || "lobby";
      send(p, {
        type: "room",
        role,
        count: size,
        key: current?.key || "",
        session: current?.session,
        recovering: !!current && !active,
        ticket: role === "host" ? current.ticket : undefined,
        queue:
          role === "guest" || (role === "host" && includeHostQueue)
            ? current.queue
            : undefined,
        canQueue: role === "guest" ? info?.canQueue !== false : undefined,
        members: role !== "lobby" ? members : undefined,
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
      const who = cleanIdentity(m.identity);
      write(p, {
        role: "host",
        session: state.session,
        ticket: state.ticket,
        key: state.key,
        queue: state.queue,
        name: who?.name || state.name || "",
        avatar: who?.avatar ?? state.avatar ?? 0,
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
      const who = cleanIdentity(m.identity);
      write(p, {
        role: "guest",
        peerId: crypto.randomUUID().slice(0, 8),
        name: who?.name || "",
        avatar: who?.avatar ?? 0,
        canQueue: true,
      });
      announce();
      send(host, { type: "sample" });
      return;
    }
    if ((m.type === "grant" || m.type === "grantAll") && p === host) {
      const allow = !!m.allow;
      for (const other of peers) {
        const info = read(other);
        if (info?.role !== "guest") continue;
        if (m.type === "grantAll" || info.peerId === m.peerId) {
          write(other, { ...info, canQueue: allow });
        }
      }
      announce();
      return;
    }
    if (m.type === "addQueue" && role === "guest") {
      if (!read(p)?.canQueue)
        return deny("Você não tem permissão para adicionar vídeos à fila.");
      if (!host || !state) return deny("A sala não está ativa.");
      if (!valid(m.key)) return deny("Link inválido.");
      if (state.key === m.key) return deny("Já está em reprodução.");
      if (state.queue.includes(m.key))
        return deny("Este item já está na fila.");
      if (state.queue.length >= 20) return deny("A fila aceita até 20 itens.");
      write(host, { ...state, queue: [...state.queue, m.key] });
      announce(true);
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
    const who = cleanIdentity(m.identity);
    write(p, {
      role: "host",
      key: m.key,
      queue: m.queue,
      name: who?.name || state?.name || "",
      avatar: who?.avatar ?? state?.avatar ?? 0,
      session: state?.session || crypto.randomUUID(),
      ticket: state?.ticket || crypto.randomUUID(),
    });
    announce();
  }
  return { announce, message, disconnect };
}
