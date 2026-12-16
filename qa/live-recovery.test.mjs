import { dropOffline } from "./offline.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { startServer, launch, page } from "./harness.mjs";

test("Sala pública mantém o vídeo e a fila após saída, perda da conexão e retorno", async (t) => {
  const { app, base } =
    process.env.QA_LIVE_EDGE === "1"
      ? { base: "http://127.0.0.1:5197" }
      : await startServer();
  const browser = await launch();
  t.after(async () => {
    await browser.close();
    await app?.close();
  });
  async function tab(path = "") {
    const p = await page(browser);
    await p.addInitScript(() => {
      const Native = window.WebSocket;
      window.WebSocket = class extends Native {
        constructor(...args) {
          super(...args);
          if (this.url.endsWith("/api/live-room")) window.liveSocket = this;
        }
      };
    });
    await p.goto(base + "/#live/" + path);
    return p;
  }
  const host = await tab("kick/gaules");
  await host
    .getByLabel("Link para adicionar à fila")
    .fill("https://youtu.be/M7lc1UVf-VE");
  await host.getByLabel("Adicionar à fila", { exact: true }).click();
  await host.getByText("Abrir sala pública").click();
  const guest = await tab();
  const join = (p) => p.locator(".roomBanner button").click();
  const count = (p, n) =>
    p.locator(".roomOptions b", { hasText: n + "/12" }).waitFor();
  await join(guest);
  const other = await tab();
  await join(other);
  await count(host, 3);
  const frame = await other.locator(".liveScreen iframe").elementHandle();
  await guest.getByText("Sair da sala").click();
  await count(host, 2);
  await count(other, 2);
  await join(guest);
  await count(host, 3);
  await guest.close();
  await count(host, 2);
  await count(other, 2);
  console.log("Saída e fechamento de convidado preservaram a sala.");
  const drop = (p) => p.evaluate(() => window.liveSocket.close(4001, "teste"));
  await drop(other);
  await count(host, 1);
  await count(host, 2);
  assert.ok(await frame.evaluate((el) => el.isConnected));
  await Promise.all([
    host
      .getByText(/Reconectando/)
      .first()
      .waitFor(),
    process.env.QA_LONG ? dropOffline(host, "liveSocket", 4001) : drop(host),
  ]);
  await host.getByText("Encerrar sala").waitFor();
  await other.getByText(/O anfitrião controla a fila/).waitFor();
  await count(other, 2);
  assert.ok(await frame.evaluate((el) => el.isConnected));
  assert.equal(await other.locator(".liveQueue li").count(), 1);
  await host.getByText("Encerrar sala").click();
  await other.locator(".liveLanding").waitFor();
  assert.equal(await other.locator(".roomBanner").count(), 0);
  assert.deepEqual([...host.errors, ...other.errors], []);
});
