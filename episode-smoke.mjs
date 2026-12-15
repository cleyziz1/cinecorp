import { chromium } from "playwright";
import { createApp } from "./server.mjs";
import assert from "node:assert/strict";
const app = await createApp(":memory:");
const site =
  process.env.EPISODE_SITE ||
  (await app.listen({ host: "127.0.0.1", port: 0 }));
const browser = await chromium.launch({ channel: "chrome" });
let sockets = 0,
  fail = false;
const base =
  "https://animesonlinecc.to/episodio/kusuriya-no-hitorigoto-episodio-";
const page = async (url) => {
  const p = await browser.newPage();
  p.setDefaultTimeout(12000);
  p.on("websocket", (w) => {
    if (w.url().includes("/anime-room/")) sockets++;
  });
  await p.addInitScript({ path: "extension/installed.js" });
  await p.addInitScript(() =>
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async (text) => (window.invite = text) },
    }),
  );
  if (!process.env.EPISODE_SITE) {
    await p.route("**/api/anime?*", (r) => {
      const path = new URL(r.request().url()).searchParams.get("path");
      const n = Number(path.match(/(\d+)\/$/)?.[1]);
      const items = [
        { title: "Episódio anterior", url: base + (n - 1) + "/" },
        { title: "Próximo episódio", url: base + (n + 1) + "/" },
      ];
      return r.fulfill({
        json: {
          episode: true,
          title: "Kusuriya no Hitorigoto Episódio " + n,
          embed:
            fail && p === guest
              ? null
              : "https://www.blogger.com/video.g?token=test" + n,
          items,
        },
      });
    });
    await p.route("https://www.blogger.com/**", (r) =>
      r.fulfill({ contentType: "text/html", body: "<p>Player</p>" }),
    );
  }
  await p.goto(url, { waitUntil: "domcontentloaded" });
  return p;
};
const click = (p, name) =>
  p.getByRole("button", { name, exact: true }).first().click();
const check = (p, n) =>
  p
    .locator(".animeBar strong")
    .filter({ hasText: "Episódio " + n })
    .waitFor();
let guest;
try {
  const host = await page(site);
  await click(host, "Animes");
  await click(host, "Animes Online");
  await host.locator(".animeForm input").fill(base + "1/");
  await click(host, "Abrir");
  await check(host, 1);
  await host.locator(".animeDuo .primary").click();
  await click(host, "Copiar convite");
  const link = await host.evaluate(() => window.invite);
  await click(host, "Próximo episódio");
  await check(host, 2);
  guest = await page(link);
  await click(guest, "Entrar na sala");
  await check(guest, 2);
  console.log("Entrada com convite anterior OK");
  fail = !process.env.EPISODE_SITE;
  await click(host, "Próximo episódio");
  await check(host, 3);
  if (fail) {
    await guest.getByText("Tentar abrir episódio novamente").waitFor();
    fail = false;
    await click(guest, "Tentar abrir episódio novamente");
  }
  await check(guest, 3);
  await click(host, "Episódio anterior");
  await check(guest, 2);
  assert.equal(sockets, 2);
  assert.equal(guest.url(), link);
  await click(host, "Encerrar sala");
  await guest.getByText(/Sala encerrada/).waitFor();
  console.log("Troca, retorno, mesma aba e dois sockets OK");
} finally {
  await browser.close();
  await app.close();
}
