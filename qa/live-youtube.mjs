import { chromium } from "playwright";
import { createApp } from "../server.mjs";
import assert from "node:assert/strict";
const app = await createApp(":memory:");
const base = await app.listen({ host: "127.0.0.1", port: 0 });
const browser = await chromium.launch({ channel: "chrome" });
try {
  const host = await browser.newPage(),
    guest = await browser.newPage();
  for (const page of [host, guest]) {
    page.setDefaultTimeout(18000);
    await page.goto(base + "/#live/", { waitUntil: "domcontentloaded" });
  }
  await host
    .getByLabel("Link da live ou do vídeo")
    .fill("https://youtu.be/aqz-KE-bpKQ");
  await host.getByText("Assistir", { exact: true }).click();
  await host.getByText("Abrir sala pública").click();
  await guest.locator(".roomBanner button").click();
  for (const page of [host, guest]) {
    await page.locator(".liveScreen iframe").waitFor();
    const btn = page.getByText("Reproduzir com som");
    await Promise.race([
      btn.waitFor(),
      page.waitForFunction(
        () =>
          window.YT?.get(
            document.querySelector(".liveScreen iframe")?.id,
          )?.getPlayerState?.() === 1,
      ),
    ]);
    if (await btn.isVisible()) await btn.click();
    await page.waitForFunction(
      () =>
        window.YT.get(
          document.querySelector(".liveScreen iframe").id,
        )?.getPlayerState() === 1,
    );
    const stats = await page.evaluate(() => {
      let frame = document.querySelector(".liveScreen iframe");
      const p = window.YT.get(frame.id);
      return [p.getVolume(), p.isMuted(), p.getPlayerState()];
    });
    console.log(page === host ? "host" : "guest", stats);
    const f = page
      .frames()
      .find((f) => f.url().startsWith("https://www.youtube.com/embed"));
    assert.deepEqual(stats, [50, false, 1]);
    assert.ok(f);
    await f.waitForFunction(
      () => {
        const v = document.querySelector("video");
        return (
          v && v.currentTime > 0 && !v.paused && !v.muted && v.volume === 0.5
        );
      },
      null,
      { timeout: 15000 },
    );
  }
  await host.getByText("Encerrar sala").click();
} finally {
  await browser.close();
  await app.close();
}
