// Mantém o servidor local disponível para os outros participantes.
export async function dropOffline(page, socket, code = 4002) {
  await page.evaluate(
    ({ socket, code }) => {
      Object.defineProperty(navigator, "onLine", {
        configurable: true,
        value: false,
      });
      window.dispatchEvent(new Event("offline"));
      if (window[socket].readyState === 1) window[socket].close(code);
    },
    { socket, code },
  );
  await page.waitForTimeout(55000);
  await page.evaluate((socket) => {
    if (window[socket].readyState !== 3)
      throw Error("Tentativa enquanto offline");
    delete navigator.onLine;
    window.dispatchEvent(new Event("online"));
  }, socket);
}
