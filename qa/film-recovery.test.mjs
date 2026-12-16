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
