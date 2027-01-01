// Só o servidor autentica a retomada. O comprovante não vai no link nem no estado React.
const recoveryKey = "cinecorp.live.host.v1";
export function forgetLiveHost() {
  try {
    localStorage.removeItem(recoveryKey);
  } catch {}
}
function savedHost() {
  try {
    const saved = JSON.parse(localStorage.getItem(recoveryKey));
    if (
      saved?.expires > Date.now() &&
      saved.ticket &&
      Array.isArray(saved.queue)
    )
      return saved;
    if (saved) forgetLiveHost();
  } catch {}
}
export function connectLive(url, clock, setRoom, notify, restore, getIdentity) {
  let queue = [],
    returning = null;
  function remember() {
    if (active?.role !== "host") return;
    const { session, ticket } = active;
    try {
      localStorage.setItem(
        recoveryKey,
        JSON.stringify({
          session,
          ticket,
          queue,
          expires: Date.now() + 11 * 60 * 1000,
        }),
      );
    } catch {}
  }
  let ws = null,
    retry,
    disposed = false,
    attempt = 0,
    active = null,
    rejoining = false,
    pendingUpdate,
    lastSeen = 0,
    pingAt = 0;
  function emit(msg) {
    if (ws?.readyState !== 1) return false;
    try {
      ws.send(JSON.stringify(msg));
      return true;
    } catch {
      return false;
    }
  }
  function reset() {
    active = null;
    pendingUpdate = null;
    rejoining = false;
    clock.current.sample = null;
  }
  function send(msg) {
    if (msg.type === "resumeHost") {
      const saved = savedHost();
      if (!saved || saved.session !== msg.session || active || returning)
        return notify("Não foi possível recuperar esta sala.");
      if (
        emit({
          type: "resume",
          session: saved.session,
          ticket: saved.ticket,
          ...(msg.identity ? { identity: msg.identity } : {}),
        })
      )
        returning = saved;
      else notify("Aguarde a conexão e tente novamente.");
      return;
    }
    if (msg.type === "open" || msg.type === "update") queue = msg.queue;
    if (msg.type === "leave") {
      if (active?.role === "host" && !rejoining && ws?.readyState === 1)
        forgetLiveHost();
      reset();
      if (!emit(msg))
        setRoom({ role: "lobby", connected: false, key: "", count: 0 });
      return;
    }
    if (active?.role === "host" && msg.type === "update") pendingUpdate = msg;
    if (rejoining || !emit(msg)) {
      if (msg.type !== "clock") notify("Reconectando à sala…");
    }
  }
  function lost(socket) {
    if (disposed || socket !== ws) return;
    ws = null;
    if (socket) {
      socket.onclose = socket.onmessage = socket.onerror = null;
      try {
        socket.close();
      } catch {}
    }
    pingAt = 0;
    returning = null;
    if (active) {
      rejoining = true;
      const { ticket, ...view } = active;
      setRoom({ ...view, connected: false });
      notify("Reconectando à sala…");
    } else setRoom({ role: "lobby", connected: false, key: "", count: 0 });
    retry = setTimeout(
      connect,
      Math.min(8000, 1000 * 2 ** Math.min(3, attempt++)),
    );
  }
  function connect() {
    if (disposed || ws || !navigator.onLine) return;
    clearTimeout(retry);
    lastSeen = Date.now();
    try {
      ws = new WebSocket(url);
    } catch {
      lost(null);
      return;
    }
    const socket = ws;
    let requested = false;
    socket.onerror = () => lost(socket);
    socket.onclose = (event) => {
      if (socket !== ws) return;
      // Outra aba já retomou a sessão. Evita que disputem o controle.
      if (event.code === 4000) reset();
      lost(socket);
    };
    socket.onmessage = (e) => {
      if (disposed || ws !== socket) return;
      lastSeen = Date.now();
      pingAt = 0;
      const m = JSON.parse(e.data);
      if (m.type === "room") {
        attempt = 0;
        if (rejoining && active && m.role === "lobby") {
          if (active.session && m.session === active.session && m.key) {
            if (requested) return;
            if (active.role === "guest" && m.recovering) return;
            requested = true;
            const id = getIdentity?.();
            emit(
              active.role === "host"
                ? {
                    type: "resume",
                    ticket: active.ticket,
                    session: active.session,
                    ...(id ? { identity: id } : {}),
                  }
                : {
                    type: "join",
                    session: m.session,
                    key: m.key,
                    ...(id ? { identity: id } : {}),
                  },
            );
            return;
          }
        }
        if (m.role === "lobby") {
          const saved = savedHost();
          if (saved && saved.session !== m.session) forgetLiveHost();
          m.canResume = !!(
            m.recovering &&
            saved &&
            saved.session === m.session
          );
          if (active) notify("A sala foi encerrada.");
          reset();
        } else {
          const restored = rejoining;
          if (active?.role !== m.role || active?.key !== m.key)
            clock.current.sample = null;
          active = m;
          if (m.role === "host") {
            if (returning?.session === m.session) {
              queue = returning.queue;
              restore(m.key, queue);
              notify("");
            } else if (Array.isArray(m.queue)) {
              queue = m.queue;
              restore(m.key, queue);
            }
            remember();
          }
          returning = null;
          rejoining = false;
          if (restored) notify("");
          if (m.role === "host" && pendingUpdate) {
            if (restored) emit(pendingUpdate);
            else if (m.key === pendingUpdate.key) pendingUpdate = null;
          }
        }
        const { ticket, ...view } = m;
        setRoom({ ...view, connected: true });
      }
      if (m.type === "error") {
        returning = null;
        if (rejoining) {
          reset();
          setRoom({
            role: "lobby",
            connected: socket.readyState === 1,
            key: "",
            count: 0,
          });
        }
        notify(m.error);
      }
      if (m.type === "sample") clock.current.publish?.();
      if (
        m.type === "clock" &&
        active?.role === "guest" &&
        active.key === m.key
      ) {
        clock.current.sample = { ...m, at: Date.now() };
        clock.current.receive?.(clock.current.sample);
      }
    };
  }
  function check() {
    const now = Date.now();
    if (!ws || document.hidden) return;
    if (ws.readyState > 1) {
      lost(ws);
      return;
    }
    if (
      !rejoining &&
      active?.role === "host" &&
      savedHost()?.session === active.session
    )
      remember();
    if (pingAt && now - pingAt > 12000) {
      lost(ws);
      return;
    }
    if (!pingAt && now - lastSeen > 25000) {
      if (emit({ type: "ping" })) pingAt = now;
      else lost(ws);
    }
  }
  function offline() {
    if (ws) lost(ws);
  }
  function online() {
    if (!ws && navigator.onLine) connect();
    else check();
  }
  function leave() {
    if (active) send({ type: "leave" });
    reset();
  }
  connect();
  const heartbeat = setInterval(check, 5000);
  window.addEventListener("offline", offline);
  window.addEventListener("online", online);
  // Fechar/recarregar a página reserva a sala. Só a saída explícita a encerra.
  window.addEventListener("pagehide", offline);
  window.addEventListener("pageshow", online);
  document.addEventListener("visibilitychange", online);
  return {
    send,
    dispose() {
      disposed = true;
      clearInterval(heartbeat);
      clearTimeout(retry);
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", online);
      window.removeEventListener("pagehide", offline);
      window.removeEventListener("pageshow", online);
      document.removeEventListener("visibilitychange", online);
      // Não envia "leave" ao desmontar (troca de aba/rota/StrictMode); só o botão Sair encerra a sala.
      reset();
      ws?.close();
    },
  };
}
