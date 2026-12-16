// O comprovante de anfitrião vive apenas nesta aba. Nunca vai no endereço ou no armazenamento.
export function connectLive(url, clock, setRoom, notify) {
  let ws = null,
    retry,
    disposed = false,
    attempt = 0,
    active = null,
    rejoining = false,
    pendingUpdate,
    lastSeen = 0,
    pingAt = 0,
    until = 0;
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
    until = 0;
    clock.current.sample = null;
  }
  function send(msg) {
    if (msg.type === "leave") {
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
    if (active) {
      until ||= Date.now() + 45000;
      rejoining = true;
      setRoom({ ...active, connected: false });
      notify("Reconectando à sala…");
    } else setRoom({ role: "lobby", connected: false, key: "", count: 0 });
    retry = setTimeout(
      connect,
      Math.min(8000, 1000 * 2 ** Math.min(3, attempt++)),
    );
  }
  function connect() {
    if (disposed || ws) return;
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
    socket.onclose = socket.onerror = () => lost(socket);
    socket.onmessage = (e) => {
      if (disposed || ws !== socket) return;
      lastSeen = Date.now();
      pingAt = 0;
      const m = JSON.parse(e.data);
      if (m.type === "room") {
        attempt = 0;
        if (rejoining && active && m.role === "lobby") {
          if (
            active.session &&
            m.session === active.session &&
            m.key &&
            Date.now() < until
          ) {
            if (requested) return;
            if (active.role === "guest" && m.recovering) return;
            requested = true;
            emit(
              active.role === "host"
                ? {
                    type: "resume",
                    ticket: active.ticket,
                    session: active.session,
                  }
                : { type: "join", session: m.session, key: m.key },
            );
            return;
          }
        }
        if (m.role === "lobby") {
          if (active) notify("A sala foi encerrada.");
          reset();
        } else {
          const restored = rejoining;
          if (active?.role !== m.role || active?.key !== m.key)
            clock.current.sample = null;
          active = m;
          rejoining = false;
          until = 0;
          if (restored) notify("");
          if (m.role === "host" && pendingUpdate) {
            if (restored) emit(pendingUpdate);
            else if (m.key === pendingUpdate.key) pendingUpdate = null;
          }
        }
        setRoom({ ...m, connected: true });
      }
      if (m.type === "error") {
        if (rejoining) {
          reset();
          setRoom({ role: "lobby", connected: true, key: "", count: 0 });
          lost(socket);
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
    if (rejoining && now >= until) {
      reset();
      notify("A conexão expirou. Confira a sala para entrar novamente.");
      setRoom({ role: "lobby", connected: false, key: "", count: 0 });
      if (ws) lost(ws);
    }
    if (!ws) return;
    if (pingAt && now - pingAt > 12000) {
      lost(ws);
      return;
    }
    if (!pingAt && now - lastSeen > 25000) {
      if (emit({ type: "ping" })) pingAt = now;
      else lost(ws);
    }
  }
  function online() {
    if (!ws) connect();
    else check();
  }
  function leave() {
    if (active) emit({ type: "leave" });
    reset();
  }
  connect();
  const heartbeat = setInterval(check, 5000);
  window.addEventListener("online", online);
  window.addEventListener("pagehide", leave);
  document.addEventListener("visibilitychange", online);
  return {
    send,
    dispose() {
      disposed = true;
      clearInterval(heartbeat);
      clearTimeout(retry);
      window.removeEventListener("online", online);
      window.removeEventListener("pagehide", leave);
      document.removeEventListener("visibilitychange", online);
      leave();
      ws?.close();
    },
  };
}
