import { chromium } from "playwright";
import { createApp } from "./server.mjs";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";

// Vídeo sintético com áudio, sem acesso ao acervo ou à conta de produção.
const clip = execFileSync("ffmpeg", [
  "-loglevel",
  "error",
  "-f",
  "lavfi",
  "-i",
  "color=c=teal:s=320x180:r=12",
  "-f",
  "lavfi",
  "-i",
  "anullsrc",
  "-t",
  "16",
  "-c:v",
  "libvpx",
  "-c:a",
  "libopus",
  "-f",
  "webm",
  "pipe:1",
]);
const app = await createApp(":memory:", {
  fetch: async () => {
    throw Error("offline");
  },
});
const url = await app.listen({ host: "127.0.0.1", port: 0 });
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage();
  p.setDefaultTimeout(10000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.route("**/*", (r) => {
    const path = new URL(r.request().url()).pathname;
    if (path.endsWith("/plan"))
      return r.fulfill({ json: { status: "native" } });
    if (path.startsWith("/api/play/"))
      return r.fulfill({ contentType: "video/webm", body: clip });
    if (r.request().resourceType() === "image")
      return r.fulfill({
        contentType: "image/svg+xml",
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="900" height="500"/>',
      });
    if (!r.request().url().startsWith(url)) return r.abort();
    return r.continue();
  });
  await p.goto(url);
  const hero = p.locator(".heroClip");
  const sound = p.locator(".heroSound");
  await hero.waitFor();
  assert.equal(await sound.count(), 0);
  await sound.waitFor();
  assert.ok(await hero.evaluate((v) => v.muted && !v.paused));
  await sound.click();
  await p.waitForFunction(() => !document.querySelector(".heroClip")?.muted);
  const first = await hero.getAttribute("src");
  await p.waitForFunction(
    (src) => {
      const v = document.querySelector(".heroClip.visible");
      return v && v.getAttribute("src") !== src && !v.muted;
    },
    first,
    { timeout: 16000 },
  );
  await sound.click();
  assert.ok(await hero.evaluate((v) => v.muted));
  await p.locator(".hero .primary").click();
  await p.locator(".player").waitFor();
  assert.equal(await hero.count(), 0);
  const btn = p.locator(".movieVolume button"),
    slider = p.locator(".movieVolume input");
  const opacity = async (value) =>
    p.waitForFunction(
      (v) =>
        getComputedStyle(document.querySelector(".volumeFlyout")).opacity === v,
      value,
    );
  await opacity("0");
  await btn.hover();
  await opacity("1");
  await slider.click({ position: { x: 16, y: 70 } });
  const value = Number(await slider.inputValue());
  assert.ok(value > 0.25 && value < 0.5);
  await p.mouse.move(500, 300);
  await opacity("0");
  await btn.click();
  assert.equal(await slider.inputValue(), "0");
  await btn.click();
  assert.equal(Number(await slider.inputValue()), value);
  await p.mouse.move(500, 300);
  await opacity("0");
  await p.keyboard.press("Tab");
  await opacity("1");
  await p.keyboard.press("ArrowUp");
  assert.ok(Number(await slider.inputValue()) > value);
  await p.keyboard.press("Tab");
  await opacity("0");
  await p.route("**/api/play/**/plan", (r) => r.fulfill({ status: 503 }));
  await p.setViewportSize({ width: 390, height: 844 });
  await p.reload();
  await hero.waitFor();
  await hero.waitFor({ state: "detached" });
  assert.equal(await sound.count(), 0);
  assert.equal(await p.locator(".back.current").count(), 1);
  await p.reload();
  await p.emulateMedia({ reducedMotion: "reduce" });
  await p.locator(".back.current").waitFor();
  await hero.waitFor({ state: "detached" });
  assert.deepEqual(errors, []);
  console.log(
    "Prévia, troca com som, player, volume, teclado e movimento reduzido OK",
  );
} finally {
  await browser.close();
  await app.close();
}
