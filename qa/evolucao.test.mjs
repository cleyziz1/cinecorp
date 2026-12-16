// Segunda etapa do CineCorp (CLAUDE-EVOLUCAO.md): cenários de desktop isolados.
// Rodar: QA_ROOT=<exportação limpa do SHA> QA_CHROME=<chrome> \
//   node --test --test-reporter=spec qa/evolucao.test.mjs
//
// Recursos que ainda não existem no SHA revisado não falham o teste: ele é
// marcado como "skip" com o prefixo "lacuna:" e entra no relatório
// qa/out/lacunas.json. Assim a mesma suíte serve antes e depois da entrega.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  startServer,
  launch,
  page,
  shot,
  blocked,
  productionHits,
  video,
  root,
  out,
} from "./harness.mjs";

let app, base, browser;
const gaps = [];
before(async () => {
  ({ app, base } = await startServer());
  browser = await launch();
  console.log("# QA: alvo " + root + " em " + base);
});
after(async () => {
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(
    path.join(out, "lacunas.json"),
    JSON.stringify(gaps, null, 2) + "\n",
  );
  await browser?.close();
  await app?.close();
});

const films = JSON.parse(
  fs.readFileSync(path.join(root, "src/films.json"), "utf8"),
);
const noVideo = !video && "ffmpeg indisponível";
const noErrors = (p) => assert.deepEqual(p.errors, [], "erros no navegador");
function gap(t, text) {
  gaps.push({ test: t.name, gap: text });
  t.skip("lacuna: " + text);
}
// Procura um controle por nome acessível; devolve null se não existir.
async function find(p, role, name) {
  const l = p.getByRole(role, { name });
  return (await l.count()) ? l.first() : null;
}

async function register(p, name, avatar = "Jazz") {
  await p.locator('[aria-label="Entrar ou criar conta"]').click();
  await p.locator("dialog[open]").waitFor();
  if (!(await p.locator("[name=name]").count()))
    await p.getByText("Criar conta", { exact: true }).click();
  await p.locator(`dialog[open] [aria-label="${avatar}"]`).click();
  const account = {
    name,
    email: crypto.randomUUID() + "@example.test",
    password: crypto.randomUUID(),
  };
  for (const [k, v] of Object.entries(account)) await p.fill(`[name=${k}]`, v);
  await p.locator("dialog form .primary").click();
  await p.waitForSelector('[aria-label="Minha conta"]');
  await p
    .waitForSelector("dialog[open]", { state: "detached" })
    .catch(() => {});
  return account;
}
async function logout(p) {
  await p.locator('[aria-label="Minha conta"]').click();
  await p.getByText("Sair da conta").click();
  await p.waitForSelector('[aria-label="Entrar ou criar conta"]');
}
const me = (p) =>
  p.evaluate(async () => (await (await fetch("/api/me")).json()).user);
async function playFor(p, seconds) {
  await p.waitForFunction(
    (s) => document.querySelector(".player video")?.currentTime > s,
    seconds,
    { timeout: 25000 },
  );
}
async function joinRoom(p, url, { play = false } = {}) {
  // Só o hash muda em relação à página atual: sem recarga a sala não abre.
  await p.goto("about:blank");
  await p.goto(url);
  await p.getByRole("button", { name: "Entrar na sala" }).click();
  await p.locator(".player video").waitFor();
  if (play) {
    await p.waitForTimeout(1500);
    if (await p.locator(".player video").evaluate((v) => v.paused))
      await p
        .locator(
          '.player [aria-label="Reproduzir"], .player [aria-label="Tocar"]',
        )
        .first()
        .click();
    await playFor(p, 1);
  }
}
const reveal = async (p) => {
  await p.mouse.move(300, 300);
  await p.mouse.move(320, 320);
};
const roomUrl = (movie) => base + "/#" + movie.id + "/" + crypto.randomUUID();

// 1. Duas contas e um convidado na mesma sala -------------------------------
test(
  "sala com duas contas e convidado: contagem, papéis e controle",
  { skip: noVideo },
  async () => {
    const [a, b, g] = [
      await page(browser),
      await page(browser),
      await page(browser),
    ];
    await a.goto(base);
    await register(a, "Ana QA");
    await b.goto(base);
    await register(b, "Bia QA", "Jazz");
    const url = roomUrl(films[6]);
    await joinRoom(a, url, { play: true });
    await joinRoom(b, url);
    await joinRoom(g, url);
    await a.getByText(/3 · Controle/).waitFor({ timeout: 15000 });
    await b.getByText(/3 · Espectador/).waitFor();
    await g.getByText(/3 · Espectador/).waitFor();
    // Nem a segunda conta nem o convidado comandam: espaço não pausa o anfitrião.
    for (const [p, who] of [
      [b, "segunda conta"],
      [g, "convidado"],
    ]) {
      await p
        .locator(".player")
        .click({ position: { x: 640, y: 300 } })
        .catch(() => {});
      await p.keyboard.press(" ");
      await a.waitForTimeout(2000);
      assert.equal(
        await a.locator(".player video").evaluate((v) => v.paused),
        false,
        who + " pausou o anfitrião",
      );
    }
    // Convidado continua anônimo: nenhuma conta foi criada para ele.
    assert.equal(await me(g), null, "convidado ganhou sessão de conta");
    await shot(a, "evolucao-sala-3");
    for (const p of [a, b, g]) noErrors(p);
    for (const p of [a, b, g]) await p.context().close();
  },
);

test(
  "sala: participantes veem nomes e avatares, convidado aparece como convidado",
  { skip: noVideo },
  async (t) => {
    const [a, g] = [await page(browser), await page(browser)];
    await a.goto(base);
    await register(a, "Ana Nome", "Jazz");
    const url = roomUrl(films[7]);
    await joinRoom(a, url, { play: true });
    await joinRoom(g, url);
    await g.getByText(/2 · Espectador/).waitFor({ timeout: 15000 });
    await reveal(g);
    const list = g.locator(
      '[aria-label="Participantes"], [aria-label*="participantes" i]',
    );
    if (!(await list.count())) {
      await a.context().close();
      await g.context().close();
      return gap(
        t,
        "sem lista de participantes para conferir nomes e avatares",
      );
    }
    const text = await list.first().innerText();
    assert.match(text, /Ana Nome/, "nome do anfitrião ausente");
    assert.match(text, /convidad/i, "convidado sem rótulo");
    assert.ok(
      (await list.first().locator('[role="img"], svg, img').count()) >= 1,
      "participantes sem avatar",
    );
    noErrors(a);
    noErrors(g);
    await a.context().close();
    await g.context().close();
  },
);

// 2. Duas abas da mesma conta -------------------------------------------------
test(
  "duas abas da mesma conta: lista e progresso aparecem na outra aba",
  { skip: noVideo },
  async () => {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    await context.route("**/*", (r) =>
      /^(https?|wss?):\/\/(127\.0\.0\.1|localhost)/.test(r.request().url())
        ? r.continue()
        : (blocked.browser.push(r.request().url()), r.abort()),
    );
    const [one, two] = [await context.newPage(), await context.newPage()];
    await one.goto(base);
    await register(one, "Duas Abas");
    await two.goto(base);
    await two.waitForSelector('[aria-label="Minha conta"]');
    const film = films[8];
    const status = await one.evaluate(
      async (movie) =>
        (
          await fetch("/api/save", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ movie, saved: true }),
          })
        ).status,
      film.id,
    );
    assert.equal(status, 200);
    // A outra aba vê a mudança ao voltar a ficar visível ou ao recarregar.
    await two.evaluate(() =>
      document.dispatchEvent(new Event("visibilitychange")),
    );
    await two.reload();
    await two.locator("nav button", { hasText: "Minha lista" }).click();
    await two.locator(`.grid .card[aria-label="${film.title}"]`).waitFor();
    // Sair numa aba encerra a sessão na outra.
    await logout(one);
    await two.reload();
    await two.waitForSelector('[aria-label="Entrar ou criar conta"]');
    await context.close();
  },
);

// 3. Salas sem chat -----------------------------------------------------------
test(
  "sala sem chat: nenhum campo de mensagem e texto livre não é repassado",
  {
    skip: noVideo,
  },
  async () => {
    const [a, b] = [await page(browser), await page(browser)];
    const movie = films[9];
    const key = crypto.randomUUID();
    const url = base + "/#" + movie.id + "/" + key;
    await joinRoom(a, url, { play: true });
    await joinRoom(b, url);
    await b.getByText(/2 · Espectador/).waitFor({ timeout: 15000 });
    for (const p of [a, b]) {
      await reveal(p);
      const sessionBtn = await find(p, "button", "Opções e sessão");
      if (sessionBtn) await sessionBtn.click();
      const chat = await p.evaluate(
        () =>
          [
            ...document.querySelectorAll(
              ".player textarea, .player input, .player [contenteditable]",
            ),
          ]
            .filter(
              (e) => !["file", "range", "checkbox", "radio"].includes(e.type),
            )
            .filter((e) =>
              /chat|mensag|message|conversa/i.test(
                (e.ariaLabel || "") + (e.placeholder || "") + (e.name || ""),
              ),
            ).length,
      );
      assert.equal(chat, 0, "a sala oferece campo de chat");
    }
    // Um cliente envia texto livre pelo socket; ninguém pode recebê-lo.
    const leaked = await b.evaluate(
      ([id, k]) =>
        new Promise((resolve) => {
          const url =
            location.origin.replace("http", "ws") + "/api/room/" + id + "/" + k;
          const spy = new WebSocket(url);
          const tx = new WebSocket(url);
          const seen = [];
          spy.onmessage = (e) => seen.push(e.data);
          tx.onopen = () =>
            setTimeout(() => {
              tx.send(JSON.stringify({ chat: "QA-texto-livre" }));
              tx.send(JSON.stringify({ text: "QA-texto-livre" }));
              tx.send(
                JSON.stringify({
                  action: { kind: "chat", value: "QA-texto-livre" },
                }),
              );
            }, 300);
          setTimeout(() => {
            spy.close();
            tx.close();
            resolve(seen.some((d) => d.includes("QA-texto-livre")));
          }, 1500);
        }),
      [movie.id, key],
    );
    assert.equal(leaked, false, "texto livre foi repassado aos participantes");
    for (const p of [a, b]) noErrors(p);
    await a.context().close();
    await b.context().close();
  },
);

// 4. Apelidos -----------------------------------------------------------------
test(
  "apelido na sala: aparece para o outro, tem limite e não injeta HTML",
  {
    skip: noVideo,
  },
  async (t) => {
    const [a, b] = [await page(browser), await page(browser)];
    const url = roomUrl(films[10]);
    await joinRoom(a, url, { play: true });
    await joinRoom(b, url);
    await b.getByText(/2 · Espectador/).waitFor({ timeout: 15000 });
    await reveal(b);
    const sessionBtn = await find(b, "button", "Opções e sessão");
    if (sessionBtn) await sessionBtn.click();
    const field = b.getByLabel(/apelido/i);
    if (!(await field.count())) {
      await a.context().close();
      await b.context().close();
      return gap(t, "sala sem campo de apelido");
    }
    const evil = '<img src=x onerror="window.__qa=1">Zé';
    await field.first().fill(evil + "x".repeat(80));
    await field.first().press("Enter");
    const value = await field.first().inputValue();
    assert.ok(
      value.length <= 40,
      "apelido aceita " + value.length + " caracteres",
    );
    await reveal(a);
    await a.getByText(/Zé/).first().waitFor({ timeout: 5000 });
    assert.equal(
      await a.evaluate(() => window.__qa),
      undefined,
      "HTML do apelido executou",
    );
    assert.equal(
      await a.locator(".player img[src=x]").count(),
      0,
      "apelido virou HTML",
    );
    noErrors(a);
    noErrors(b);
    await a.context().close();
    await b.context().close();
  },
);

// 5. Avatares -----------------------------------------------------------------
test("avatar: escolhido no cadastro, trocado no perfil e mantido ao recarregar", async () => {
  const p = await page(browser);
  await p.goto(base);
  await register(p, "Avatar QA", "Jazz");
  const first = (await me(p)).avatar;
  await p.locator('[aria-label="Minha conta"]').click();
  await p.locator("dialog[open]").waitFor();
  const options = await p
    .locator("dialog[open] .avatars button")
    .evaluateAll((b) => b.map((x) => x.ariaLabel));
  assert.ok(options.length > 1, "perfil sem opções de avatar");
  const other = options.find((n) => n !== "Jazz");
  await p.locator(`dialog[open] .avatars [aria-label="${other}"]`).click();
  assert.equal(
    await p
      .locator(`dialog[open] .avatars [aria-label="${other}"]`)
      .getAttribute("aria-pressed"),
    "true",
  );
  await p.locator("dialog form .primary").click();
  await p.waitForSelector("dialog[open]", { state: "detached" });
  await p.reload();
  await p.waitForSelector('[aria-label="Minha conta"]');
  const after = (await me(p)).avatar;
  assert.notEqual(after, first, "avatar não mudou");
  assert.equal(options[after], other, "avatar salvo diferente do escolhido");
  // Avatar fora da lista é recusado pelo servidor.
  const bad = await p.evaluate(
    async () =>
      (
        await fetch("/api/save", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: "Avatar QA", avatar: 999 }),
        })
      ).status,
  );
  assert.ok(bad >= 400, "avatar inválido aceito (" + bad + ")");
  assert.equal((await me(p)).avatar, after);
  noErrors(p);
  await p.context().close();
});

// 6. Ocultação e tela cheia ---------------------------------------------------
test(
  "player: controles somem parados, voltam com o mouse e tela cheia alterna",
  { skip: noVideo },
  async () => {
    const p = await page(browser, { width: 1280, height: 720 });
    await p.goto(base);
    await p.locator(".hero .primary").first().click();
    await playFor(p, 1);
    await p.mouse.move(640, 360);
    await p.waitForSelector(".player.hidden", { timeout: 10000 });
    await p.mouse.move(600, 300);
    await p.waitForSelector(".player:not(.hidden)");
    await p.keyboard.press("f");
    const entered = await p
      .waitForFunction(() => !!document.fullscreenElement, null, {
        timeout: 3000,
      })
      .then(() => true)
      .catch(() => false);
    if (entered) {
      assert.ok(
        await p.evaluate(
          () => !!document.fullscreenElement.querySelector("video"),
        ),
        "tela cheia não contém o vídeo",
      );
      await shot(p, "evolucao-tela-cheia");
      await p.keyboard.press("f");
      await p.waitForFunction(() => !document.fullscreenElement);
    } else {
      await p.getByText("Tela cheia indisponível").waitFor();
    }
    assert.equal(await p.locator(".player").count(), 1, "saiu do player");
    noErrors(p);
    await p.context().close();
  },
);

test("ocultar filme: some das fileiras e pode ser desfeito", async (t) => {
  const p = await page(browser);
  await p.goto(base);
  await register(p, "Ocultar QA");
  const card = p.locator(".rows .card").first();
  const title = await card.getAttribute("aria-label");
  await card.click();
  await p.locator("dialog[open]").waitFor();
  const hide = await find(p, "button", /Ocultar|Não tenho interesse|Esconder/i);
  if (!hide) {
    await p.context().close();
    return gap(t, "ficha não oferece ocultar filme");
  }
  await hide.click();
  await p.keyboard.press("Escape");
  await p.locator("nav button", { hasText: "Início" }).click();
  const rows = await p
    .locator(".rows .card")
    .evaluateAll((c) => c.map((x) => x.ariaLabel));
  assert.ok(!rows.includes(title), "filme oculto continua no Início");
  await p.reload();
  const again = await p
    .locator(".rows .card")
    .evaluateAll((c) => c.map((x) => x.ariaLabel));
  assert.ok(!again.includes(title), "ocultação não persistiu");
  noErrors(p);
  await p.context().close();
});

// 7. Recuperação de conta -----------------------------------------------------
test("recuperação de conta: resposta igual para e-mail existente e inexistente", async (t) => {
  const p = await page(browser);
  await p.goto(base);
  const acc = await register(p, "Recupera QA");
  await logout(p);
  await p.locator('[aria-label="Entrar ou criar conta"]').click();
  await p.locator("dialog[open]").waitFor();
  if (await p.locator("[name=name]").count())
    await p.locator("dialog form button[type=button]").last().click();
  const link =
    (await find(p, "button", /esqueci|recuperar|redefinir/i)) ||
    (await find(p, "link", /esqueci|recuperar|redefinir/i));
  if (!link) {
    await p.context().close();
    return gap(t, "login sem opção de recuperar a conta");
  }
  const ask = async (email) => {
    await link.click();
    await p.locator("dialog[open] [name=email]").fill(email);
    await p.locator("dialog[open] form .primary").click();
    await p.waitForTimeout(800);
    return (await p.locator("dialog[open]").innerText()).replace(
      email,
      "<e-mail>",
    );
  };
  const known = await ask(acc.email);
  await p.reload();
  await p.locator('[aria-label="Entrar ou criar conta"]').click();
  const unknown = await ask(crypto.randomUUID() + "@example.test");
  assert.equal(known, unknown, "a resposta revela se o e-mail existe");
  assert.deepEqual(productionHits(blocked.browser), []);
  noErrors(p);
  await p.context().close();
});

// 8. Links diretos ------------------------------------------------------------
test("links diretos: sala válida, chave inválida, filme inexistente e abas", async () => {
  const p = await page(browser);
  const movie = films[11];
  await p.goto(base + "/#" + movie.id + "/" + crypto.randomUUID());
  await p.locator("dialog[open]", { hasText: movie.title }).waitFor();
  await p.getByRole("button", { name: "Entrar na sala" }).waitFor();
  for (const hash of [
    "#" + movie.id + "/nao-e-uuid",
    "#000000000000/" + crypto.randomUUID(),
    "#%3Cscript%3E/" + crypto.randomUUID(),
  ]) {
    await p.goto("about:blank");
    await p.goto(base + "/" + hash);
    await p.waitForSelector(".card");
    assert.equal(
      await p.getByRole("button", { name: "Entrar na sala" }).count(),
      0,
      "sala aberta para " + hash,
    );
  }
  for (const [hash, tab] of [
    ["#anime/qa", "Animes"],
    ["#live/qa", "Lives"],
  ]) {
    await p.goto("about:blank");
    await p.goto(base + "/" + hash);
    await p.waitForSelector("nav button.active");
    assert.match(
      await p.locator("nav button.active").innerText(),
      new RegExp(tab),
    );
  }
  noErrors(p);
  await p.context().close();
});

test("link direto para a ficha de um filme", async (t) => {
  const p = await page(browser);
  const movie = films[12];
  await p.goto(base + "/#" + movie.id);
  await p.waitForSelector(".card");
  await p.waitForTimeout(500);
  const opened = await p
    .locator("dialog[open]", { hasText: movie.title })
    .count();
  await p.context().close();
  if (!opened) return gap(t, "não há link direto para a ficha (#<id>)");
});

// 9. Navegação por teclado ----------------------------------------------------
test("teclado: Enter abre a ficha, Esc fecha e o foco volta ao cartaz", async () => {
  const p = await page(browser, { width: 1280, height: 720 });
  await p.goto(base);
  await p.waitForSelector(".rows .card");
  await p.locator(".rows .card").first().focus();
  const title = await p.evaluate(() => document.activeElement.ariaLabel);
  await p.keyboard.press("Enter");
  await p.locator("dialog[open]").waitFor();
  assert.ok(
    await p.evaluate(() => !!document.activeElement.closest("dialog[open]")),
    "foco não entrou na ficha",
  );
  await p.keyboard.press("Escape");
  await p.waitForFunction(() => !document.querySelector("dialog[open]"));
  assert.equal(
    await p.evaluate(() => document.activeElement.ariaLabel),
    title,
    "foco não voltou ao cartaz",
  );
  noErrors(p);
  await p.context().close();
});

test("teclado: abas do topo com Tab e Enter, sem armadilha de foco", async () => {
  const p = await page(browser);
  await p.goto(base);
  await p.waitForSelector(".card");
  let reached = false;
  for (let i = 0; i < 30 && !reached; i++) {
    await p.keyboard.press("Tab");
    reached = await p.evaluate(
      () =>
        document.activeElement.closest("nav") &&
        /Filmes/.test(document.activeElement.innerText),
    );
  }
  assert.ok(reached, "Tab não alcança a aba Filmes em 30 passos");
  await p.keyboard.press("Enter");
  assert.match(await p.locator("nav button.active").innerText(), /Filmes/);
  // Shift+Tab volta sem prender o foco.
  const seen = new Set();
  for (let i = 0; i < 10; i++) {
    await p.keyboard.press("Shift+Tab");
    seen.add(
      await p.evaluate(() => document.activeElement.outerHTML.slice(0, 60)),
    );
  }
  assert.ok(seen.size > 3, "foco preso ao voltar com Shift+Tab");
  noErrors(p);
  await p.context().close();
});

test(
  "teclado: controles do player alcançáveis por Tab com rótulo",
  { skip: noVideo },
  async () => {
    const p = await page(browser, { width: 1280, height: 720 });
    await p.goto(base);
    await p.locator(".hero .primary").first().click();
    await playFor(p, 1);
    const names = new Set(),
      outside = [];
    for (let i = 0; i < 20; i++) {
      await p.keyboard.press("Tab");
      const r = await p.evaluate(() => {
        const el = document.activeElement;
        return {
          inside: !!el.closest(".player"),
          name:
            el.ariaLabel || el.innerText?.trim() || el.title || "(sem rótulo)",
        };
      });
      if (r.inside) names.add(r.name);
      else if (r.name !== "(sem rótulo)") outside.push(r.name.slice(0, 30));
    }
    assert.deepEqual(outside, [], "Tab sai do player para a página atrás dele");
    assert.ok(!names.has("(sem rótulo)"), "controle sem rótulo acessível");
    for (const n of ["Voltar", "Tela cheia"])
      assert.ok(
        [...names].some((x) => x.includes(n)),
        n + " fora do Tab",
      );
    noErrors(p);
    await p.context().close();
  },
);

test("nenhuma chamada a produção", () => {
  assert.deepEqual(productionHits(blocked.browser), [], "navegador");
  assert.deepEqual(productionHits(blocked.server), [], "servidor");
});
