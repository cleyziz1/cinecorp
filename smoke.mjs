import { chromium } from "playwright";
import { createApp } from "./server.mjs";
import assert from "node:assert/strict";
const app = await createApp(":memory:");
const base = process.argv.includes("--edge")
  ? "http://127.0.0.1:5197"
  : await app.listen({ host: "127.0.0.1", port: 0 });
const b = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await b.newPage();
  p.setDefaultTimeout(7000);
  p.on("pageerror", (e) => console.log(e.message));
  await p.goto(base);
  const click = (s) => p.locator(s).first().click();
  await click(".hero .secondary");
  await p.setViewportSize({ width: 390, height: 844 });
  assert.equal(await p.locator(".avatars button").count(), 9);
  await click("[aria-label=Jazz]");
  for (const [name, value] of Object.entries({
    name: "Cine",
    email: crypto.randomUUID() + "@example.test",
    password: crypto.randomUUID(),
  }))
    await p.fill("[name=" + name + "]", value);
  await click("form .primary");
  await p.waitForSelector(".hero .secondary[aria-pressed=true]");
  await p.reload();
  await click('[aria-label="Minha conta"]');
  assert.equal(
    await p.locator(".avatars [aria-pressed=true]").getAttribute("aria-label"),
    "Jazz",
  );
  await p.fill("[name=name]", "Sol");
  await click("[aria-label=Jade]");
  await click(".tabs button:last-child");
  await p.locator(".pref select").first().selectOption("720");
  await p.locator(".pref select").last().selectOption("1.25");
  await click("form .primary");
  await p.waitForSelector("dialog", { state: "hidden" });
  await p.reload();
  await click('[aria-label="Minha conta"]');
  assert.equal(await p.inputValue("[name=name]"), "Sol");
  assert.equal(
    await p.locator(".avatars [aria-pressed=true]").getAttribute("aria-label"),
    "Jade",
  );
  await click(".close");
  await p.setViewportSize({ width: 1280, height: 800 });
  await click("nav button:nth-child(3)");
  await p.waitForSelector(".card");
  console.log("Conta e lista OK");
  await click(".card");
  await click("dialog .primary");
  await p.waitForFunction(
    () => document.querySelector("video")?.currentTime > 5,
    null,
    { timeout: 35000 },
  );
  assert.equal(await p.locator("video").evaluate((v) => v.playbackRate), 1.25);
  assert.equal(
    await p.locator("canvas.resolution").evaluate((c) => c.height),
    720,
  );
  await p.mouse.move(200, 200);
  await click(".pictureMode button");
  const detail = p.locator('[aria-label="Nitidez"]');
  await detail.selectOption("light");
  await p.waitForSelector("canvas.resolution:visible");
  assert.equal(
    await p.locator("canvas.resolution").evaluate((c) => c.height),
    await p.locator(".player video").evaluate((v) => v.videoHeight),
  );
  await detail.selectOption("off");
  assert.equal(await p.locator("canvas.resolution").count(), 0);
  assert.equal(
    await p.locator(".player video").evaluate((v) => v.paused),
    false,
  );
  console.log("Vídeo, 720p, nitidez e velocidade OK");
  await p.mouse.move(200, 200);
  await click(".top button");
  await click("nav button:first-child");
  await p.waitForSelector("progress");
  await click(".hero .primary");
  await p.waitForFunction(
    () => document.querySelector("video")?.currentTime > 4,
    null,
    { timeout: 15000 },
  );
  console.log("Retomada OK");
  await p.mouse.move(200, 200);
  await click(".top button");
  await click("h1 button");
  await click("dialog .secondary:last-child");
  const url = p.url();
  await click("dialog .primary");
  await p.waitForSelector('.top button:last-child:has-text("Controle")');
  const q = await b.newPage();
  await q.goto(url);
  await q.locator("dialog .primary").click();
  await q.waitForSelector('.top button:last-child:has-text("Espectador")', {
    timeout: 6000,
  });
  await p.locator(".big").click({ timeout: 22000 });
  await q.waitForFunction(
    () => document.querySelector("video")?.currentTime > 2,
    null,
    { timeout: 30000 },
  );
  await q.mouse.move(100, 100);
  const line = q.locator(".movieTimeline");
  const bounds = await line.boundingBox();
  assert.ok(await line.locator("input").isDisabled());
  const frames = new Set();
  for (const fraction of [0.01, 0.5, 0.99]) {
    await q.mouse.move(bounds.x + fraction * bounds.width, bounds.y + 10);
    const thumb = q.locator(".seekPreview canvas");
    await thumb.waitFor({ timeout: 12000 });
    await q.waitForFunction(
      () =>
        document
          .querySelector(".seekPreview canvas")
          ?.getContext("2d")
          .getImageData(0, 0, 1, 1).data[3] === 255,
    );
    const rect = await thumb.boundingBox();
    assert.ok(rect.x >= 0 && rect.x + rect.width <= q.viewportSize().width);
    frames.add(await thumb.evaluate((c) => c.toDataURL()));
  }
  assert.ok(frames.size >= 2);
  await q.mouse.move(100, 100);
  assert.equal(await q.locator(".seekPreview").count(), 0);
  console.log("Prévia do espectador OK");
  const pos = (page) => page.locator("video").evaluate((v) => v.currentTime);
  const gap = Math.abs((await pos(q)) - (await pos(p)));
  assert.ok(gap < 2);
  console.log("Sala OK, diferença", gap);
} finally {
  await b.close();
  await app.close();
}
