import { chromium } from "playwright";
import { createApp } from "./server.mjs";
import assert from "node:assert/strict";

const app = await createApp(":memory:", {
  fetch: async () => {
    throw Error("offline");
  },
});
const url = await app.listen({ host: "127.0.0.1", port: 0 });
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage();
  await page.clock.install();
  await page.route("**/*", (r) =>
    r.request().resourceType() === "image"
      ? r.fulfill({
          contentType: "image/svg+xml",
          body: '<svg xmlns="http://www.w3.org/2000/svg" width="900" height="500"><rect width="900" height="500" fill="steelblue"/></svg>',
        })
      : r.continue(),
  );
  await page.goto(url);
  const active = () => page.locator(".back.current").getAttribute("data-film");
  const control = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await page.waitForSelector(".back.current");
  await page.waitForTimeout(350);
  assert.equal(await page.locator(".slides").count(), 0);
  const tick = async () => {
    await page.clock.fastForward(8100);
    await page.waitForTimeout(100);
    await page.clock.fastForward(500);
    await page.waitForTimeout(100);
  };
  const first = await active();
  await tick();
  const second = await active();
  assert.notEqual(second, first);
  assert.match(
    await page
      .locator(".back.current")
      .evaluate((el) => getComputedStyle(el).animationName),
    /heroPan/,
  );
  await page.locator(".hero h1 button").click();
  await page.locator("dialog").waitFor();
  await tick();
  assert.equal(await active(), second);
  await page.locator("dialog .close").click();
  await page.mouse.move(1, 1);
  await page.waitForTimeout(250);
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const width of [320, 390, 720, 768, 1366]) {
    await page.setViewportSize({ width, height: 900 });
    const before = await active();
    await tick();
    assert.notEqual(await active(), before);
    assert.equal(
      await page
        .locator(".back.current")
        .evaluate((el) => getComputedStyle(el).transform),
      "none",
    );
    assert.ok(
      await page.locator(".back.current").evaluate((el) => el.naturalWidth > 0),
    );
    assert.ok(
      await page
        .locator(".hero .secondary")
        .evaluate((el) => el.getBoundingClientRect().right <= innerWidth),
    );
  }
  await page.route("**/api/anime?*", (route) => {
    const path = new URL(route.request().url()).searchParams.get("path");
    return route.fulfill({
      json:
        path === "/?s=Naruto"
          ? {
              items: [
                {
                  title: "Naruto · Episódio 1",
                  url: "https://animesonlinecc.to/episodio/naruto-episodio-1/",
                },
              ],
            }
          : {
              episode: true,
              embed: "https://www.blogger.com/video.g?token=example",
              items: [],
            },
    });
  });
  await page.route("https://www.blogger.com/**", (route) =>
    route.fulfill({ body: "Player" }),
  );
  await page.route("https://www.youtube-nocookie.com/**", (route) =>
    route.fulfill({ body: "Player" }),
  );
  await control("Animes");
  const input = page.getByRole("textbox", { name: "Nome do anime ou link" });
  for (const width of [1366, 320]) {
    await page.setViewportSize({ width, height: 800 });
    assert.ok((await input.boundingBox()).width > 120);
    assert.ok(
      await page.evaluate(() => document.body.scrollWidth <= innerWidth),
    );
  }
  const sources = page.locator(".seriesFilters select");
  await sources.selectOption("Wikimedia");
  assert.equal(await page.locator(".freeAnime .animeGrid button").count(), 5);
  await sources.selectOption("Vimeo");
  await page.getByText("Tokyo Cosmo", { exact: true }).first().waitFor();
  await sources.selectOption("");
  await input.fill("lost canvas");
  await control("Buscar");
  await page.locator(".seriesNav").waitFor();
  assert.equal(await page.locator(".syncSetup").count(), 0);
  await control("Próximo episódio");
  assert.ok(
    (await page.locator(".animeBar strong").innerText()).endsWith("Episódio 2"),
  );
  await control("Fechar episódio");
  await control("Animes Online");
  await input.fill("Naruto");
  await control("Abrir");
  const frame = page.locator(".animeStage iframe");
  await page.getByText("Naruto · Episódio 1").waitFor();
  assert.equal(await frame.count(), 0);
  await control("Naruto · Episódio 1");
  assert.equal(
    await frame.getAttribute("src"),
    "https://www.blogger.com/video.g?token=example",
  );
  await page.locator(".animeDuo .primary").click();
  await page.locator(".syncSetup a").waitFor();
  await control("Compartilhar player");
  await control("Cancelar");
  await control("Fechar episódio");
  await page.locator(".animeGrid button").first().click();
  assert.match(
    await frame.getAttribute("src"),
    /^https:\/\/www\.youtube-nocookie\.com\/embed\//,
  );
  await control("Início");
  assert.equal(await frame.count(), 0);
  console.log(
    "Rotação, pausa, navegação, detalhes, movimento reduzido e 5 larguras OK.",
  );
} finally {
  await browser.close();
  await app.close();
}
