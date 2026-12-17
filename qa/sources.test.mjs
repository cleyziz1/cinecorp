import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import {
  startServer,
  launch,
  page,
  video,
  blocked,
  productionHits,
} from "./harness.mjs";
import seed from "../src/films.json" with { type: "json" };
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
for (const width of [390, 1440])
  test("Importar e buscar mídia web em " + width, async (t) => {
    const p = await page(browser, { width, height: 860 });
    t.after(() => p.context().close());
    const click = (name) =>
      p.getByRole("button", { name, exact: true }).first().click();
    await p.goto(server.base);
    await p.getByText("Vencedores do Oscar", { exact: true }).first().waitFor();
    await click("Lives");
    await p.locator(".webShelf summary").click();
    await p
      .locator(".webShelf textarea")
      .fill(
        '#EXTM3U\n#EXTINF:-1 group-title="Esportes",Copa de Verão\nhttps://www.youtube.com/watch?v=12345678901\nhttps://example.org/bad',
      );
    await click("Conferir links");
    await click("Usar lista");
    assert.equal(await p.locator(".webItems button").count(), 1);
    await click("Esportes");
    await p.getByLabel("Meu time").fill("Copa");
    await p.getByText("Agendar lembrete").click();
    const time = new Date(Date.now() + 120000);
    const local = new Date(time.getTime() - time.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
    await p.getByLabel("Horário de Copa de Verão").fill(local);
    await p.evaluate(() => {
      const clock = Date.now();
      Date.now = () => clock + 130000;
      window.dispatchEvent(new Event("focus"));
    });
    await click("Dispensar");
    await click("Pesquisar");
    const field = p.getByLabel("Buscar no catálogo");
    await field.fill("verao");
    await p.locator(".webItems button").filter({ hasText: "Copa" }).waitFor();
    await field.fill("Saint Seiya");
    await p.locator(".webItems button").first().click();
    await p.locator(".episodeLinks button").first().waitFor();
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
    assert.deepEqual(p.errors, []);
  });
test(
  "Escolha de cópia e recuperação no mesmo filme",
  { skip: !video },
  async (t) => {
    const p = await page(browser);
    t.after(() => p.context().close());
    const id = "c180e27ad599",
      key = "abcdef012345",
      other = "abcd00001111";
    await p.route("**/api/catalog", (r) =>
      r.fulfill({
        json: seed.map((m) =>
          m.id === id
            ? {
                ...m,
                versions: [
                  { key: id, automatic: true },
                  { key, automatic: true },
                  { key: other, automatic: false },
                ],
              }
            : m,
        ),
      }),
    );
    for (const k of [key, other])
      await p.route("**/api/play/" + k + "**", (r) =>
        r.continue({ url: r.request().url().replace(k, id) }),
      );
    const ready = p.waitForResponse((r) => r.url().endsWith("/api/catalog"));
    await p.goto(server.base);
    await ready;
    await p
      .getByRole("button", { name: "Filmes", exact: true })
      .first()
      .click();
    await p
      .locator('.grid .card[aria-label="Gigantes de Aço"]')
      .first()
      .click();
    await p.getByRole("button", { name: /Assistir agora/ }).click();
    const playing = () =>
      p.waitForFunction(
        () => document.querySelector(".player video")?.currentTime > 0.4,
        null,
        { timeout: 8000 },
      );
    await playing();
    const select = p.getByLabel("Versão do filme");
    await p.locator(".player video").evaluate((v) => {
      v.currentTime = 8;
      v.dispatchEvent(new Event("error"));
    });
    await p.waitForFunction(
      () => document.querySelector(".copySelect")?.value === "abcdef012345",
      null,
      { timeout: 4000 },
    );
    await playing();
    assert.ok(
      await p.locator(".player video").evaluate((v) => v.currentTime >= 7.8),
    );
    await select.selectOption(other);
    await playing();
    assert.equal(await select.inputValue(), other);
    await p.locator(".player video").evaluate((v) => v.pause());
    await select.selectOption(id);
    await p.waitForFunction(
      () => {
        const v = document.querySelector(".player video");
        return v.readyState >= 2 && v.currentTime > 7 && v.paused;
      },
      null,
      { timeout: 5000 },
    );
    assert.deepEqual(p.errors, []);
  },
);
