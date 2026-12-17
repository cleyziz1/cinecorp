// Rode após npm run build: node --test --test-concurrency=1 qa/series-browser.test.mjs
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import {
  startServer,
  launch,
  page,
  blocked,
  productionHits,
} from "./harness.mjs";
import { host, fixtures, capture, fits, media } from "./series-host.mjs";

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
const open = async (t, query, options) => {
  const p = await host(
    browser,
    server.base,
    { view: "series", ...query },
    options,
  );
  if (!options?.page) t.after(() => p.context().close());
  return p;
};
const button = (p, name) => p.getByRole("button", { name }).first();
const playing = (p, from = 0.3) =>
  p.waitForFunction((n) => {
    const v = document.querySelector(".episodeStage video");
    return v && !v.paused && v.currentTime > n;
  }, from);
const seek = (p, time) =>
  p.locator(".episodeStage video").evaluate((v, t) => {
    v.currentTime = t;
  }, time);
const at = (p) =>
  p.locator(".episodeStage video").evaluate((v) => v.currentTime);
const saved = (p, profile = "guest") =>
  p.evaluate(
    (k) => JSON.parse(localStorage.getItem("cinecorp.series.1." + k)),
    profile,
  );
const heading = (p, text) =>
  p.locator(".episodeBar b").filter({ hasText: text }).waitFor();

for (const [name, viewport] of [
  ["desktop", { width: 1440, height: 900 }],
  ["celular", { width: 390, height: 844 }],
]) {
  test("Biblioteca, teclado, retomada e perfis · " + name, async (t) => {
    const p = await open(t, { profile: "11" }, { viewport });
    assert.deepEqual(await p.locator("main h3").allTextContents(), [
      "Séries",
      "Animes",
    ]);
    assert.ok(await fits(p));
    await capture(p, "series-biblioteca-" + name);
    await p.getByLabel("Buscar séries").fill("vampiros");
    await p.keyboard.press("Tab");
    for (let i = 0; i < 4; i++) await p.keyboard.press("Tab");
    assert.equal(
      await p.evaluate(() => document.activeElement.dataset.show),
      "les-vampires",
    );
    assert.notEqual(
      await p.evaluate(
        () => getComputedStyle(document.activeElement).outlineStyle,
      ),
      "none",
    );
    await p.keyboard.press("Enter");
    await p.getByRole("heading", { name: "Os Vampiros" }).waitFor();
    assert.equal(
      await p.evaluate(() => document.activeElement.textContent),
      "Os Vampiros",
    );
    await button(p, "Favoritar").click();
    await button(p, /Assistir ao episódio 1/).click();
    await playing(p);
    await seek(p, 15);
    await playing(p, 15.2);
    assert.ok(await fits(p));
    await capture(p, "series-player-" + name);
    await button(p, "Todas as séries").click();
    assert.equal(
      await p.evaluate(() => document.activeElement.dataset.show),
      "les-vampires",
    );
    const row = (await saved(p, "user.11")).episodes["vampires-01"];
    assert.ok(row.position > 15 && row.position < 25);

    // Recarregar e retomar.
    await open(t, { profile: "11" }, { page: p });
    await p.getByText("Continuar assistindo").waitFor();
    await button(p, /Os Vampiros Retomar/).click();
    await p.getByText(/Retomado em 0:1/).waitFor();
    await playing(p, 15);
    await button(p, "Começar do início").click();
    await p.waitForFunction(
      () => document.querySelector(".episodeStage video").currentTime < 5,
    );

    // Outro perfil não vê nada do anterior, mesmo sem recarregar.
    await p.evaluate(() => window.setProps({ profileId: "12" }));
    await p.getByRole("heading", { name: "Séries" }).first().waitFor();
    assert.equal(await p.locator(".episodeStage").count(), 0);
    assert.equal(await p.getByText("Continuar assistindo").count(), 0);
    await button(p, "Favoritas").click();
    await p.getByText(/ainda não tem favoritas/).waitFor();
    assert.equal(await saved(p, "user.12"), null);
    await p.evaluate(() => window.setProps({ profileId: "11" }));
    await button(p, "Favoritas").click();
    await button(p, /Os Vampiros/).waitFor();
    assert.deepEqual(p.errors, []);
  });

  test("Próximo episódio com contagem e cancelamento · " + name, async (t) => {
    const p = await open(t, { query: "caminandes" }, { viewport });
    await button(p, /Assistir ao episódio 1/).click();
    await playing(p);
    await seek(p, 39.4);
    const prompt = p.getByRole("group", { name: "Próximo episódio" });
    await prompt.waitFor();
    await prompt.scrollIntoViewIfNeeded();
    await capture(p, "series-contagem-" + name);
    await prompt.getByRole("button", { name: "Cancelar" }).click();
    await p.waitForTimeout(11000);
    await heading(p, "Episódio 1");
    assert.equal((await saved(p)).episodes["caminand-01"].done, true);
    // Rever até o fim oferece de novo. Esc também cancela.
    await p.locator(".episodeStage video").evaluate((v) => v.play());
    await playing(p);
    await seek(p, 39.4);
    await prompt.waitFor();
    await p.keyboard.press("Escape");
    await prompt.waitFor({ state: "detached" });
    // Sem cancelar, troca sozinho.
    await p.locator(".episodeStage video").evaluate((v) => v.play());
    await playing(p);
    await seek(p, 39.4);
    await prompt.waitFor();
    await p
      .locator(".episodeBar b")
      .filter({ hasText: "Episódio 2" })
      .waitFor({ timeout: 13000 });
    await playing(p);
    // A preferência desliga a contagem e o último episódio não a oferece.
    await p.getByText("Abertura, créditos e reprodução").click();
    await p.getByLabel(/Tocar o próximo/).uncheck();
    await seek(p, 39.4);
    await p.waitForFunction(
      () => document.querySelector(".episodeStage video").ended,
    );
    await p.waitForTimeout(900);
    assert.equal(await prompt.count(), 0);
    assert.deepEqual(p.errors, []);
  });
}

test("Marcar, pular, desfazer e priorizar a marcação manual", async (t) => {
  const p = await open(
    t,
    { query: "caminandes" },
    {
      init: () => {
        window.qaMarks = {
          name: "Fonte de teste",
          url: "https://example.org",
          calls: 0,
          async lookup() {
            this.calls++;
            return {
              duration: document.querySelector(".episodeStage video").duration,
              source: "Fonte de teste",
              intro: { start: 0, end: 12 },
              credits: null,
            };
          },
        };
      },
    },
  );
  await button(p, /Assistir ao episódio 1/).click();
  await playing(p);
  await p.locator(".episodeStage video").evaluate((v) => v.pause());
  await p.getByText("Abertura, créditos e reprodução").click();
  await button(p, "Fim da abertura").click();
  await p.getByText("Marque primeiro o início").waitFor();
  await seek(p, 2);
  await button(p, "Início da abertura").click();
  await seek(p, 10);
  await button(p, "Fim da abertura").click();
  await p.getByText(/Abertura: 0:02 a 0:10/).waitFor();
  await seek(p, 30);
  await button(p, "Início dos créditos").click();
  await p.getByText(/Créditos: 0:30/).waitFor();
  // Nada é pulado sem clique.
  await seek(p, 4);
  await button(p, "Pular abertura").waitFor();
  await capture(p, "series-marcacoes");
  await p.waitForTimeout(900);
  assert.ok(Math.abs((await at(p)) - 4) < 0.5);
  await button(p, "Pular abertura").click();
  assert.ok(Math.abs((await at(p)) - 10) < 0.5);
  await button(p, /Desfazer e voltar a 0:04/).click();
  await p.waitForFunction(() => {
    const t = document.querySelector(".episodeStage video").currentTime;
    return t >= 4 && t < 7;
  });
  // Créditos levam ao fim, e desfazer cancela a contagem.
  await seek(p, 32);
  await button(p, "Pular créditos").click();
  const prompt = p.getByRole("group", { name: "Próximo episódio" });
  await prompt.waitFor();
  await button(p, /Desfazer e voltar a 0:3/).click();
  await prompt.waitFor({ state: "detached" });
  await p.waitForTimeout(700);
  assert.notEqual((await saved(p)).episodes["caminand-01"]?.done, true);
  // Sem identidade verificada, a busca automática não é oferecida.
  assert.equal(await p.getByLabel(/Buscar marcações/).count(), 0);

  // Com identidade, a busca é opcional e perde para a manual.
  await p.evaluate(() => window.setProps({ query: "vampiros" }));
  await button(p, /Assistir ao episódio 1/).click();
  await playing(p);
  await p.waitForTimeout(800);
  assert.equal(await p.evaluate(() => window.qaMarks.calls), 0);
  await p.getByText("Abertura, créditos e reprodução").click();
  await p.getByLabel(/Buscar marcações/).check();
  await p.getByText(/Abertura: 0:00 a 0:12/).waitFor();
  await p.locator(".episodeStage video").evaluate((v) => v.pause());
  await seek(p, 1);
  await button(p, "Início da abertura").click();
  await seek(p, 8);
  await button(p, "Fim da abertura").click();
  await p.getByText(/Abertura: 0:01 a 0:08/).waitFor();
  assert.deepEqual(p.errors, []);
});

test("Convite de série abre a sala existente e acompanha trocas", async (t) => {
  const p = await open(
    t,
    { query: "caminandes" },
    {
      init: () =>
        Object.defineProperty(navigator, "clipboard", {
          value: { writeText: async (text) => (window.invite = text) },
        }),
    },
  );
  await button(p, /Assistir ao episódio 1/).click();
  await playing(p);
  await button(p, "Assistir junto").click();
  await button(p, "Copiar convite").click();
  const link = await p.evaluate(() => window.invite);
  assert.match(link, /#anime\/[a-f0-9-]{36}\/caminand-01$/);
  // O convidado usa o aplicativo real, sem a página de teste.
  const guest = await page(browser, { width: 390, height: 844 });
  t.after(() => guest.context().close());
  await fixtures(guest);
  await guest.goto(link);
  await guest.locator(".animeIntro h2").filter({ hasText: "Séries" }).waitFor();
  await button(guest, "Entrar na sala").click();
  await p.getByText("Em dupla · 2 pessoas").waitFor();
  await seek(p, 20);
  const near = (n) =>
    guest.waitForFunction(
      (v) =>
        Math.abs(document.querySelector("video.animeVideo").currentTime - v) <
        4,
      n,
    );
  await near(21);
  assert.equal(await guest.locator(".skipMark, .episodeActions").count(), 0);
  // O próximo automático mantém a sala e leva o convidado.
  await seek(p, 39.3);
  await button(p, "Assistir agora").click();
  await guest
    .locator(".animeBar strong")
    .filter({ hasText: "Episódio 2" })
    .waitFor();
  await p.getByText("Em dupla · 2 pessoas").waitFor();
  assert.ok(await fits(guest));
  await button(p, "Encerrar sala").click();
  await guest.getByText(/Sala encerrada/).waitFor();
  assert.deepEqual([...p.errors, ...guest.errors], []);
});

test("Rede indisponível, falha do vídeo e recuperação", async (t) => {
  const p = await open(t, { query: "caminandes" });
  t.after(() => (media.down = false));
  media.down = true;
  await button(p, /Assistir ao episódio 1/).click();
  await p.getByText(/O episódio não carregou/).waitFor();
  await p.context().setOffline(true);
  await p.getByText(/Sem conexão/).waitFor();
  await capture(p, "series-sem-conexao");
  await p.context().setOffline(false);
  await p.getByText(/Sem conexão/).waitFor({ state: "detached" });
  media.down = false;
  await button(p, "Recarregar player").click();
  await playing(p);
  await p.getByText(/O episódio não carregou/).waitFor({ state: "detached" });
});

test("Armazenamento bloqueado e modo privado", async (t) => {
  const p = await open(
    t,
    { query: "caminandes" },
    {
      init: () => {
        Storage.prototype.setItem = () => {
          throw new DOMException("cheio", "QuotaExceededError");
        };
      },
    },
  );
  await button(p, "Episódio 2 visto").click();
  await p.getByText(/não permite salvar dados/).waitFor();
  assert.equal(
    await button(p, "Episódio 2 visto").getAttribute("aria-pressed"),
    "true",
  );
  assert.deepEqual(p.errors, []);

  const q = await open(
    t,
    { query: "caminandes", profile: "5" },
    {
      init: () =>
        localStorage.setItem(
          "cinecorp.shelf.1.user.5",
          '{"options":{"private":true}}',
        ),
    },
  );
  await q.getByText(/Modo privado ativo/).waitFor();
  await button(q, /Assistir ao episódio 1/).click();
  await playing(q);
  await seek(q, 15);
  await playing(q, 15.5);
  await button(q, "Todas as séries").click();
  assert.equal(await saved(q, "user.5"), null);
});

test("YouTube simulado retoma, termina e conta o próximo", async (t) => {
  const p = await open(t, { query: "lost canvas" });
  await button(p, /Assistir ao episódio 1/).click();
  const call = (fn, value) =>
    p.evaluate(
      ([f, v]) =>
        window.YT.get(document.querySelector(".episodeStage iframe").id)[f](v),
      [fn, value],
    );
  await p.waitForFunction(() =>
    window.YT?.get(document.querySelector(".episodeStage iframe")?.id),
  );
  await p.waitForTimeout(900);
  await call("seekTo", 25);
  await p.waitForTimeout(900);
  await button(p, "Todas as séries").click();
  // Voltou à busca com um resultado. Reabrir retoma.
  await button(p, /Lost Canvas/).click();
  await button(p, /Retomar episódio 1/).click();
  await p.getByText(/Retomado em 0:2/).waitFor();
  await call("seekTo", 59.5);
  await p.getByRole("group", { name: "Próximo episódio" }).waitFor();
  await button(p, "Assistir agora").click();
  await heading(p, "Episódio 2");
  assert.deepEqual(p.errors, []);
});

test("Temporadas e busca inicial em Animes", async (t) => {
  const p = await open(t, { query: "Kamisama" });
  await button(p, /Temporada 2/).click();
  assert.equal(await p.locator(".episodeList li").count(), 12);
  await button(p, /Temporada 1/).click();
  assert.equal(await p.locator(".episodeList li").count(), 13);
  await button(p, /^Episódio 13/).click();
  await button(p, "Próxima temporada").click();
  assert.equal(
    await button(p, /Temporada 2/).getAttribute("aria-pressed"),
    "true",
  );
  const a = await host(browser, server.base, {
    view: "animes",
    query: "Sonic",
  });
  t.after(() => a.context().close());
  assert.equal(
    await a.getByLabel("Nome do anime ou link").inputValue(),
    "Sonic",
  );
  assert.equal(await a.locator(".freeAnime .animeGrid button").count(), 1);
  await a.evaluate(() => window.setProps({ initialQuery: "Rayearth" }));
  await a.getByText("Guerreiras Mágicas de Rayearth").waitFor();
  assert.deepEqual([...p.errors, ...a.errors], []);
});
