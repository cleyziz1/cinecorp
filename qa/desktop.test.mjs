// Testes de desktop do CineCorp (Chrome, 1280–1920 px).
// Rodar: node --test qa/desktop.test.mjs   (veja qa/README.md)
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import {
  startServer,
  launch,
  page,
  shot,
  blocked,
  productionHits,
  video,
  root,
} from "./harness.mjs";

let app, base, browser;
before(async () => {
  ({ app, base } = await startServer());
  browser = await launch();
  console.log("# QA: alvo " + root + " em " + base);
});
after(async () => {
  await browser?.close();
  await app?.close();
});

const noErrors = (p) => assert.deepEqual(p.errors, [], "erros no navegador");

for (const viewport of [
  { width: 1280, height: 720 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
])
  test(`início em ${viewport.width}×${viewport.height}`, async () => {
    const p = await page(browser, viewport);
    await p.goto(base);
    await p.waitForSelector(".card");
    assert.equal(await p.locator("nav button").count(), 6);
    assert.ok(await p.locator(".hero").isVisible(), "destaque visível");
    assert.ok(
      await p.locator(".hero .primary").first().isVisible(),
      "Assistir agora visível",
    );
    const overflow = await p.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    assert.ok(overflow <= 0, "rolagem horizontal de " + overflow + " px");
    const broken = await p.evaluate(() =>
      [...document.images]
        .filter((i) => i.complete && i.loading !== "lazy" && !i.naturalWidth)
        .map((i) => i.src),
    );
    assert.deepEqual(broken, [], "imagens quebradas");
    await shot(p, "inicio-" + viewport.width);
    noErrors(p);
    await p.context().close();
  });

test("navegação pelas abas do topo", async () => {
  const p = await page(browser);
  await p.goto(base);
  await p.waitForSelector(".card");
  for (const name of [
    "Filmes",
    "Minha lista",
    "Lives",
    "Animes",
    "Assistir junto",
    "Início",
  ]) {
    await p.locator("nav button", { hasText: name }).click();
    await p.waitForTimeout(300);
    assert.match(
      await p.locator("nav button.active").innerText(),
      new RegExp(name),
    );
    await shot(p, "aba-" + name.replace(/\s/g, "-").toLowerCase());
  }
  noErrors(p);
  await p.context().close();
});

test("destaques: pausar, avançar e retomar", async () => {
  const p = await page(browser);
  await p.clock.install();
  await p.goto(base);
  await p.waitForSelector(".hero .slides");
  const current = () =>
    p.locator(".hero .slides button.on").getAttribute("aria-label");
  const first = await current();
  await p.locator('[aria-label="Pausar destaques"]').click();
  await p.clock.runFor(15000);
  assert.equal(await current(), first, "pausado não deve trocar");
  await p.locator('[aria-label="Próximo destaque"]').click();
  const second = await current();
  assert.notEqual(second, first);
  await p.locator('[aria-label="Destaque anterior"]').click();
  assert.equal(await current(), first);
  await p.locator('[aria-label="Retomar destaques"]').click();
  await p.clock.runFor(8000);
  await p.waitForFunction(
    (t) => document.querySelector(".hero .slides button.on")?.ariaLabel !== t,
    first,
  );
  noErrors(p);
  await p.context().close();
});

test("busca e filtro por gênero", async () => {
  const p = await page(browser);
  await p.goto(base);
  await p.locator('[aria-label="Pesquisar"]').click();
  const input = p.getByPlaceholder("Buscar título, ano ou gênero");
  await input.fill("Coraline");
  await p.waitForTimeout(200);
  const titles = await p
    .locator(".grid .card")
    .evaluateAll((c) => c.map((x) => x.ariaLabel));
  assert.ok(titles.length >= 1 && titles.every((t) => /Coraline/.test(t)));
  await input.fill("zzzz-inexistente");
  await p.getByText("Nenhum filme encontrado.").waitFor();
  await input.fill("");
  await p.locator('[aria-label="Gênero"]').selectOption("Animação");
  const n = await p.locator(".grid .card").count();
  assert.ok(n > 0);
  noErrors(p);
  await p.context().close();
});

test("ficha do filme abre e fecha com Esc e com o botão", async () => {
  const p = await page(browser);
  await p.goto(base);
  const card = p.locator(".rows .card").first();
  const title = await card.getAttribute("aria-label");
  await card.click();
  const dialog = p.locator("dialog[open]");
  await dialog.waitFor();
  assert.match(await dialog.innerText(), new RegExp(title.slice(0, 10)));
  await shot(p, "ficha");
  await p.keyboard.press("Escape");
  await dialog
    .waitFor({ state: "detached" })
    .catch(() => dialog.waitFor({ state: "hidden" }));
  await card.click();
  await p.locator('dialog[open] [aria-label="Fechar"]').click();
  assert.equal(await p.locator("dialog[open]").count(), 0);
  noErrors(p);
  await p.context().close();
});

test("conta: criar, salvar na lista, recarregar e sair", async () => {
  const p = await page(browser);
  await p.goto(base);
  await p.waitForSelector(".hero .secondary");
  await p.locator(".hero .secondary").first().click();
  await p.locator("dialog[open]").waitFor();
  if (!(await p.locator("[name=name]").count()))
    await p.getByText("Criar conta", { exact: true }).click();
  await p.locator("[aria-label=Jazz]").click();
  await p.fill("[name=name]", "QA Desktop");
  await p.fill("[name=email]", crypto.randomUUID() + "@example.test");
  await p.fill("[name=password]", crypto.randomUUID());
  await p.locator("dialog form .primary").click();
  await p.waitForSelector(".hero .secondary[aria-pressed=true]");
  await p.reload();
  await p.waitForSelector(".hero .secondary[aria-pressed=true]");
  await p.locator("nav button", { hasText: "Minha lista" }).click();
  assert.ok((await p.locator(".grid .card").count()) >= 1, "lista vazia");
  await p.locator('[aria-label="Minha conta"]').click();
  assert.equal(await p.inputValue("[name=name]"), "QA Desktop");
  await p.getByText("Sair da conta").click();
  await p.waitForSelector('[aria-label="Entrar ou criar conta"]');
  noErrors(p);
  await p.context().close();
});

test(
  "player: tocar, teclas de atalho e voltar",
  { skip: !video && "ffmpeg indisponível" },
  async () => {
    const p = await page(browser);
    await p.goto(base);
    await p.waitForSelector(".hero .primary");
    await p.locator(".hero .primary").first().click();
    await p.waitForFunction(
      () => document.querySelector(".player video")?.currentTime > 1,
      null,
      { timeout: 20000 },
    );
    await shot(p, "player");
    const t = () => p.locator(".player video").evaluate((v) => v.currentTime);
    const before = await t();
    await p
      .locator(".player")
      .click({ position: { x: 5, y: 5 } })
      .catch(() => {});
    await p.keyboard.press("ArrowRight");
    await p.waitForFunction(
      (b) => document.querySelector(".player video").currentTime >= b + 8,
      before,
    );
    await p.keyboard.press("ArrowLeft");
    await p.keyboard.press(" ");
    await p.waitForFunction(
      () => document.querySelector(".player video").paused,
    );
    await p.keyboard.press(" ");
    await p.waitForFunction(
      () => !document.querySelector(".player video").paused,
    );
    await p.keyboard.press("Escape");
    await p.waitForSelector(".player", { state: "detached" });
    noErrors(p);
    await p.context().close();
  },
);

test("foco visível ao navegar pelo teclado", async () => {
  const p = await page(browser);
  await p.goto(base);
  await p.waitForSelector(".card");
  const missing = [];
  for (let i = 0; i < 12; i++) {
    await p.keyboard.press("Tab");
    const r = await p.evaluate(() => {
      const el = document.activeElement,
        s = getComputedStyle(el);
      return {
        name: el.ariaLabel || el.innerText?.trim().slice(0, 30) || el.tagName,
        visible:
          (s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0) ||
          s.boxShadow !== "none",
      };
    });
    if (!r.visible) missing.push(r.name);
  }
  assert.deepEqual(missing, [], "elementos sem indicação de foco");
  await p.context().close();
});

test("nenhuma chamada a produção", () => {
  assert.deepEqual(productionHits(blocked.browser), [], "navegador");
  if (blocked.server.length)
    console.log(
      "# QA: servidor tentou (bloqueado): " +
        [...new Set(blocked.server)].join(", "),
    );
  if (blocked.browser.length)
    console.log(
      "# QA: navegador tentou (bloqueado): " +
        [...new Set(blocked.browser.map((u) => new URL(u).host))].join(", "),
    );
});
