// Rode após npm run build: node --test qa/install-browser.test.mjs
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import {
  startServer,
  launch,
  page,
  blocked,
  productionHits,
} from "./harness.mjs";
import { host, capture, fits } from "./series-host.mjs";
import { platform } from "../src/install/platform.js";

let server, browser;
before(async () => {
  server = await startServer();
  browser = await launch();
});
after(async () => {
  await browser?.close();
  await server?.app.close();
  assert.deepEqual(productionHits([...blocked.browser, ...blocked.server]), []);
});
const button = (p, name) => p.getByRole("button", { name }).first();

test("Aparelho reconhecido pelo navegador", () => {
  assert.equal(platform({ userAgent: "Linux; Android 16; Pixel" }), "android");
  assert.equal(platform({ userAgent: "iPhone; CPU iPhone OS 26" }), "ios");
  assert.equal(
    platform({
      userAgent: "Macintosh",
      platform: "MacIntel",
      maxTouchPoints: 5,
    }),
    "ios",
  );
  assert.equal(
    platform({
      userAgent: "Macintosh",
      platform: "MacIntel",
      maxTouchPoints: 0,
    }),
    "desktop",
  );
  assert.equal(platform({ userAgent: "Windows NT 10.0" }), "desktop");
  assert.equal(platform({}), "desktop");
});

test("O Chrome aceita o manifest e os ícones, sem cache local", async (t) => {
  const p = await page(browser);
  t.after(() => p.context().close());
  await p.goto(server.base);
  const cdp = await p.context().newCDPSession(p);
  const manifest = await cdp.send("Page.getAppManifest");
  assert.deepEqual(manifest.errors, []);
  const data = JSON.parse(manifest.data);
  assert.equal(data.id, "/");
  for (const icon of data.icons) {
    const [width, height] = await p.evaluate(async (src) => {
      const image = new Image();
      image.src = src;
      await image.decode();
      return [image.naturalWidth, image.naturalHeight];
    }, icon.src);
    assert.equal(width + "x" + height, icon.sizes);
  }
  const { installabilityErrors } = await cdp.send(
    "Page.getInstallabilityErrors",
  );
  // O contexto de teste do Playwright é anônimo, onde não se instala nada.
  assert.deepEqual(
    installabilityErrors
      .map((e) => e.errorId)
      .filter((id) => id !== "in-incognito"),
    [],
  );
  assert.deepEqual(
    await p.evaluate(async () => [
      (await navigator.serviceWorker.getRegistrations()).length,
      (await caches.keys()).length,
    ]),
    [0, 0],
  );
});

for (const [name, viewport] of [
  ["desktop", { width: 1440, height: 900 }],
  ["celular", { width: 390, height: 844 }],
])
  test(
    "Instruções e alternativa sem instalação automática · " + name,
    async (t) => {
      const p = await host(
        browser,
        server.base,
        { view: "install" },
        { viewport },
      );
      t.after(() => p.context().close());
      await p.getByText(/não ofereceu a instalação automática/).waitFor();
      assert.equal(await button(p, "Instalar agora").count(), 0);
      assert.equal(
        await p.evaluate(() => document.activeElement.textContent.trim()),
        "Instalar o CineCorp",
      );
      for (const device of ["Android", "iPhone e iPad", "Computador"]) {
        await button(p, device).focus();
        await p.keyboard.press("Enter");
        assert.equal(
          await button(p, device).getAttribute("aria-pressed"),
          "true",
        );
        assert.ok((await p.locator(".installGuides section").count()) >= 2);
        assert.ok(await fits(p));
      }
      await capture(p, "instalar-" + name);
      await button(p, "Voltar ao início").click();
      assert.equal(await p.evaluate(() => window.wentBack), true);
      assert.deepEqual(p.errors, []);
    },
  );

test("Convite do navegador simulado, recusa e uso único", async (t) => {
  const p = await host(browser, server.base, { view: "install" });
  t.after(() => p.context().close());
  const offer = (outcome) =>
    p.evaluate((result) => {
      const e = new Event("beforeinstallprompt", { cancelable: true });
      e.prompt = async () => (window.prompts = (window.prompts || 0) + 1);
      e.userChoice = Promise.resolve({ outcome: result });
      window.dispatchEvent(e);
    }, outcome);
  await offer("dismissed");
  await button(p, "Instalar agora").click();
  await p.getByText(/Instalação cancelada/).waitFor();
  assert.equal(await button(p, "Instalar agora").count(), 0);
  await offer("accepted");
  await button(p, "Instalar agora").click();
  await p.getByText(/Instalação aceita/).waitFor();
  assert.equal(await p.evaluate(() => window.prompts), 2);
  assert.deepEqual(p.errors, []);
});
