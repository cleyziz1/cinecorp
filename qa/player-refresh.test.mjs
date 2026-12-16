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
import films from "../src/films.json" with { type: "json" };
let server, browser;
const movie = films.find((m) => m.title === "Gigantes de Aço");
before(async () => {
  server = await startServer();
  browser = await launch();
});
after(async () => {
  await browser?.close();
  await server?.app.close();
  assert.deepEqual(productionHits([...blocked.browser, ...blocked.server]), []);
});
async function session(t) {
  const p = await page(browser);
  t.after(() => p.context().close());
  let catalog = films;
  await p.route("**/api/catalog", (r) => r.fulfill({ json: catalog }));
  async function refresh(rows) {
    catalog = rows;
    const done = p.waitForResponse((r) => r.url().endsWith("/api/catalog"));
    await p.evaluate(() => {
      const now = Date.now();
      Date.now = () => now + 61000;
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await done;
    await p.waitForTimeout(400);
  }
  return { p, refresh };
}
for (const incomplete of [false, true])
  test(
    "Player aberto pela vitrine continua após atualização " +
      (incomplete ? "incompleta" : "de metadados"),
    { skip: !video },
    async (t) => {
      const { p, refresh } = await session(t);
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
      const v = p.locator(".player video");
      await p.waitForFunction(
        () => document.querySelector(".player video")?.currentTime > 0.4,
      );
      const old = await v.elementHandle();
      const time = await old.evaluate((el) => el.currentTime);
      await refresh(
        films.map((f) =>
          f.id === movie.id
            ? { ...f, rating: "8.4", ...(incomplete ? { genres: null } : {}) }
            : f,
        ),
      );
      assert.equal(
        await p.locator("dialog[open]").count(),
        0,
        "a ficha voltou sozinha",
      );
      assert.deepEqual(p.errors, []);
      assert.ok(
        await old.evaluate(
          (el, time) => el.isConnected && !el.paused && el.currentTime > time,
          time,
        ),
        "vídeo desmontado ou parado",
      );
      await refresh(films.map((f) => ({ ...f, rating: "8.7" })));
      assert.ok(await old.evaluate((el) => el.isConnected && !el.paused));
      await p.keyboard.press("Escape");
      await p.locator(".player").waitFor({ state: "detached" });
      await p
        .locator('.grid .card[aria-label="Gigantes de Aço"]')
        .first()
        .click();
      await p.locator("dialog[open] .meta").getByText("8,7").waitFor();
    },
  );
test("Link inicial de filme novo aguarda o catálogo e abre só uma vez", async (t) => {
  const { p, refresh } = await session(t);
  const fresh = { ...movie, id: "ffeeddccbbaa", title: "Filme recém-chegado" };
  await p.goto(server.base + "/?filme=" + fresh.id);
  await refresh([fresh, ...films]);
  await p.locator("dialog[open] h2").getByText(fresh.title).waitFor();
  await p.keyboard.press("Escape");
  await refresh([{ ...fresh, rating: "9.0" }, ...films]);
  assert.equal(await p.locator("dialog[open]").count(), 0);
});

test("Uma ficha inválida não apaga a vitrine nem impede a chegada de títulos", async (t) => {
  const { p, refresh } = await session(t);
  await p.goto(server.base);
  await p.getByRole("button", { name: "Filmes", exact: true }).first().click();
  const fresh = { ...movie, id: "ffeeddccbbaa", title: "Novo na vitrine" };
  await refresh([fresh, { ...movie, genres: null }]);
  for (const title of [fresh.title, movie.title])
    await p
      .locator(".grid .card")
      .and(p.getByRole("button", { name: title, exact: true }))
      .first()
      .waitFor({ state: "attached" });
  assert.deepEqual(p.errors, []);
});
