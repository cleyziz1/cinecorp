// Somente quedas recuperáveis armam o retorno. A aba não consulta a rede offline.
export function retryRoom(connect, socket) {
  let timer,
    waiting = false,
    attempt = 0;
  function cancel() {
    clearTimeout(timer);
    waiting = false;
  }
  function resume() {
    if (!waiting || !navigator.onLine) return;
    cancel();
    connect();
  }
  function offline() {
    const ws = socket();
    if (ws?.readyState === 1) ws.close(4002);
  }
  window.addEventListener("offline", offline);
  window.addEventListener("online", resume);
  return {
    reset() {
      cancel();
      attempt = 0;
    },
    schedule(code) {
      cancel();
      if ([1000, 1008, 4001].includes(code)) return false;
      waiting = true;
      // Após falhas contínuas com rede aparente, aguarda o próximo sinal de rede.
      if (navigator.onLine && attempt < 24)
        timer = setTimeout(resume, 1000 * 2 ** Math.min(attempt++, 5));
      return true;
    },
    dispose() {
      cancel();
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", resume);
    },
  };
}
