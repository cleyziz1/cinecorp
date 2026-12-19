import { dropOffline } from "./offline.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { startServer, page, launch } from "./harness.mjs";
import films from "../src/films.json" with { type: "json" };

test("filme mantém o vídeo, recompõe a sala e transfere o controle", async () => {
  const { app, base } = await startServer();
  const browser = await launch();
  try {
    const url = base + "/#" + films[6].id + "/" + crypto.randomUUID();
    async function enter() {
      const p = await page(browser);
      await p.addInitScript(() => {
        window.WebSocket = class extends WebSocket {
          constructor(...args) {
            super(...args);
            if (this.url.includes("/api/room/")) window.filmSocket = this;
          }
        };
      });
      await p.goto(url);
      await p.getByRole("button", { name: "Entrar na sala" }).click();
      await p.locator(".player video").waitFor();
      await p.evaluate(() => {
        window.originalVideo = document.querySelector(".player video");
      });
      return p;
    }
    const status = (p, n, role) =>
      p
        .locator("button")
        .filter({ hasText: n + " · " + role })
        .waitFor({ state: "attached", timeout: 8000 });
    const host = await enter();
    await status(host, 1, "Controle");
    await host.evaluate(() => window.originalVideo.play());
    await host.waitForFunction(() => window.originalVideo.currentTime > 0.3);
    await host.evaluate(() => {
      window.jumps = 0;
      window.originalVideo.addEventListener("seeking", () => window.jumps++);
    });
    await host.mouse.move(300, 300);
    const bar = await host.locator(".movieTimeline input").boundingBox();
    await host.mouse.move(bar.x + bar.width * 0.06, bar.y + bar.height / 2);
    await host.mouse.down();
    await host.mouse.move(bar.x + bar.width * 0.24, bar.y + bar.height / 2, {
      steps: 18,
    });
    await host.mouse.up();
    await host.waitForFunction(
      () =>
        window.originalVideo.currentTime > 8 && !window.originalVideo.seeking,
      null,
      { timeout: 3500 },
    );
    assert.equal(await host.evaluate(() => window.jumps), 1);
    const guest = await enter();
    await status(guest, 2, "Espectador");
    const third = await enter();
    await status(host, 3, "Controle");
    await third.close();
    await status(host, 2, "Controle");
    for (const p of [guest, guest, guest, guest, host]) {
      if (process.env.QA_LONG && p === host) {
        await guest.evaluate(() => {
          window.originalVideo.loop = true;
        });
        await dropOffline(p, "filmSocket");
      } else await p.evaluate(() => window.filmSocket.close(4002));
      const other = p === host ? guest : host;
      if (!process.env.QA_LONG || p !== host)
        await status(other, 1, "Controle");
      await status(p, 2, "Espectador");
      await status(other, 2, "Controle");
      const time = await other.evaluate(() => window.originalVideo.currentTime);
      await other.waitForFunction(
        (t) => window.originalVideo.currentTime > t,
        time,
        { timeout: 4000 },
      );
      for (const tab of [p, other]) {
        assert.ok(
          await tab.evaluate(
            () =>
              window.originalVideo === document.querySelector(".player video"),
          ),
        );
        assert.deepEqual(tab.errors, []);
      }
    }
  } finally {
    await browser.close();
    await app.close();
  }
});

test("espera a mídia do convidado e mostra a cena em entradas tardias", async () => {
  const { app, base } = await startServer();
  const browser = await launch();
  const url = base + "/#" + films[6].id + "/" + crypto.randomUUID();
  let release;
  const blocked = new Promise((resolve) => {
    release = resolve;
  });
  async function enter(delay = false) {
    const p = await page(browser);
    if (delay)
      await p.route("**/api/play/*", async (route) => {
        await blocked;
        await route.fallback();
      });
    await p.goto(url, { waitUntil: "domcontentloaded" });
    await p.getByRole("button", { name: "Entrar na sala" }).click();
    await p.locator(".player video").evaluate((v) => (v.muted = true));
    return p;
  }
  try {
    const host = await enter();
    await host.waitForFunction(
      () => document.querySelector(".player video").readyState >= 3,
    );
    const video = host.locator(".player video");
    await video.evaluate((v) => (v.currentTime = 12));
    await host.waitForFunction(
      () => !document.querySelector(".player video").seeking,
    );
    const guest = await enter(true);
    await host.getByText(/2 · Controle/).waitFor({ state: "attached" });
    const play = host.getByLabel("Reproduzir", { exact: true });
    await play.click();
    await host.getByText(/1 de 2 prontos/).waitFor();
    assert(
      await video.evaluate(
        (v) => v.paused && Math.abs(v.currentTime - 12) < 0.1,
      ),
    );
    release();
    await guest.waitForFunction(
      () => document.querySelector(".player video").currentTime > 12.3,
    );
    assert(await video.evaluate((v) => !v.paused));
    await video.evaluate((v) => {
      v.pause();
      v.currentTime = 22;
    });
    await host.waitForFunction(
      () => !document.querySelector(".player video").seeking,
    );
    const paused = await enter();
    await paused.waitForFunction(() => {
      const v = document.querySelector(".player video");
      return (
        v.paused &&
        v.readyState >= 2 &&
        !v.seeking &&
        Math.abs(v.currentTime - 22) < 0.1
      );
    });
    await play.click();
    await paused.waitForFunction(
      () => document.querySelector(".player video").currentTime > 22.5,
    );
    const live = await enter();
    await live.waitForFunction(() => {
      const v = document.querySelector(".player video");
      return !v.paused && v.readyState >= 2 && v.currentTime > 22.5;
    });
    assert(await video.evaluate((v) => !v.paused));
  } finally {
    release();
    await browser.close();
    await app.close();
  }
});
