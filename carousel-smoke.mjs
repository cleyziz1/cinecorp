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
  await page.goto(url);
  const active = () => page.locator(".slides .on").getAttribute("aria-label");
  const control = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await page.waitForSelector(".back.current");
  await page.evaluate(() => document.fonts.ready);
  const first = await active();
  const titles = await page
    .locator(".slides > div button")
    .evaluateAll((buttons) => buttons.map((b) => b.getAttribute("aria-label")));
  assert.equal(new Set(titles).size, 7);
  const tick = async () => {
    await page.clock.fastForward(7100);
    await page.waitForTimeout(100);
  };
  await tick();
  assert.equal(await active(), titles[1]);
  await control("Pausar destaques");
  await tick();
  assert.equal(await active(), titles[1]);
  await control("Destaque anterior");
  assert.equal(await active(), first);
  await control("Destaque anterior");
  assert.ok(!titles.includes(await active()));
  await control("Retomar destaques");
  await tick();
  assert.equal(await active(), first);
  await page.locator(".hero h1 button").click();
  await page.locator("dialog").waitFor();
  await tick();
  assert.equal(await active(), first);
  await page.locator("dialog .close").click();
  await tick();
  assert.equal(await active(), titles[1]);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await tick();
  assert.equal(await active(), titles[2]);
  await control("Pausar destaques");
  for (const width of [320, 390, 720, 768, 1366]) {
    await page.setViewportSize({ width, height: 900 });
    let height;
    for (const title of titles) {
      await page
        .locator(".slides > div")
        .getByRole("button", { name: title, exact: true })
        .click();
      await page.waitForFunction(
        () => document.querySelector(".back.current")?.naturalWidth,
      );
      const layout = await page.evaluate(() => {
        const rect = (s) => document.querySelector(s).getBoundingClientRect();
        const c = rect(".slides"),
          a = rect(".hero .secondary");
        return {
          height: rect(".hero").height,
          clear: a.right <= c.left || a.bottom <= c.top,
          inside: c.left >= 0 && c.right <= innerWidth,
          art: document.querySelector(".back.current").naturalWidth,
        };
      });
      height ??= layout.height;
      assert.equal(layout.height, height, title + " em " + width);
      assert.ok(
        layout.clear && layout.inside && layout.art,
        title + " em " + width,
      );
      assert.equal(await active(), title);
    }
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
