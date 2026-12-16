// Cenários do PLANO-CLAUDE.md para a entrega do Codex (biblioteca, player e sala).
// Rodar: QA_ROOT=<worktree> node --test --test-reporter=spec qa/cinecorp-desktop.mjs
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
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
const films = JSON.parse(
  fs.readFileSync(path.join(root, "src/films.json"), "utf8"),
);

async function register(p, name) {
  await p.locator('[aria-label="Entrar ou criar conta"]').click();
  await p.locator("dialog[open]").waitFor();
  if (!(await p.locator("[name=name]").count()))
    await p.getByText("Criar conta", { exact: true }).click();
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
async function login(p, { email, password }) {
  await p.locator('[aria-label="Entrar ou criar conta"]').click();
  await p.locator("dialog[open]").waitFor();
  if (await p.locator("[name=name]").count())
    await p.locator("dialog form button[type=button]").last().click();
  await p.fill("[name=email]", email);
  await p.fill("[name=password]", password);
  await p.locator("dialog form .primary").click();
  await p.waitForSelector('[aria-label="Minha conta"]');
}
async function logout(p) {
  await p.locator('[aria-label="Minha conta"]').click();
  await p.getByText("Sair da conta").click();
  await p.waitForSelector('[aria-label="Entrar ou criar conta"]');
}
const me = (p) =>
  p.evaluate(async () => (await (await fetch("/api/me")).json()).user);
const rowTitles = (p, name) =>
  p
    .locator(".rows section", { has: p.locator("h2", { hasText: name }) })
    .locator(".card")
    .evaluateAll((c) => c.map((x) => x.ariaLabel));
async function openInfo(p, title) {
  await p.locator("nav button", { hasText: "Filmes" }).click();
  await p.getByPlaceholder("Buscar título, ano ou gênero").fill(title);
  await p.locator(`.grid .card[aria-label="${title}"]`).first().click();
  await p.locator("dialog[open]").waitFor();
}
async function playFor(p, seconds) {
  await p.waitForFunction(
    (s) => document.querySelector(".player video")?.currentTime > s,
    seconds,
    { timeout: 25000 },
  );
}

test(
  "duas contas: lista, progresso e avaliação isolados",
  { skip: !video && "ffmpeg indisponível" },
  async () => {
    const p = await page(browser);
    await p.goto(base);
    const title = films[2].title;
    const a = await register(p, "Conta A");
    await openInfo(p, title);
    await p
      .locator("dialog[open] .secondary", { hasText: "Minha lista" })
      .click();
    await p
      .locator("dialog[open]")
      .getByRole("button", { name: "Gostei", exact: true })
      .click();
    await p.locator("dialog[open] .primary").first().click();
    await playFor(p, 6);
    await p.keyboard.press("Escape");
    await p.waitForSelector(".player", { state: "detached" });
    const userA = await me(p);
    const entry = userA.library.find((x) => x.movie === films[2].id);
    assert.ok(entry?.saved && entry.position > 3, "progresso da conta A salvo");
    await logout(p);
    await register(p, "Conta B");
    const userB = await me(p);
    assert.equal(userB.library.length, 0, "conta B começa vazia");
    await p.locator("nav button", { hasText: "Início" }).click();
    assert.deepEqual(await rowTitles(p, "Continuar assistindo"), []);
    assert.deepEqual(await rowTitles(p, "Minha lista"), []);
    await openInfo(p, title);
    assert.equal(
      await p
        .locator("dialog[open]")
        .getByRole("button", { name: "Gostei", exact: true })
        .getAttribute("aria-pressed"),
      "false",
      "avaliação da conta A vazou para a conta B",
    );
    await p.locator('dialog[open] [aria-label="Fechar"]').click();
    await logout(p);
    await login(p, a);
    await p.locator("nav button", { hasText: "Início" }).click();
    assert.ok((await rowTitles(p, "Continuar assistindo")).includes(title));
    assert.ok((await rowTitles(p, "Minha lista")).includes(title));
    noErrors(p);
    await p.context().close();
  },
);

test("duas abas: troca de conta na outra aba não grava na conta errada", async () => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  await context.route("**/*", (r) =>
    /^https?:\/\/(127\.0\.0\.1|localhost)/.test(r.request().url())
      ? r.continue()
      : r.abort(),
  );
  const [one, two] = [await context.newPage(), await context.newPage()];
  await one.goto(base);
  await register(one, "Aba A");
  const idA = (await me(one)).id;
  await two.goto(base);
  await logout(two);
  await register(two, "Aba B");
  // A aba 1 ainda acha que é a conta A e tenta gravar.
  const status = await one.evaluate(
    async ([movie, accountId]) =>
      (
        await fetch("/api/save", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ movie, saved: true, accountId }),
        })
      ).status,
    [films[3].id, idA],
  );
  assert.equal(status, 409);
  assert.equal(
    (await me(two)).library.length,
    0,
    "conta B recebeu gravação da aba A",
  );
  await context.close();
});

test("busca com e sem acentos, erro de digitação, sinopse e vazio", async () => {
  const p = await page(browser);
  await p.goto(base);
  await p.locator("nav button", { hasText: "Filmes" }).click();
  const input = p.getByPlaceholder("Buscar título, ano ou gênero");
  const titles = () =>
    p.locator(".grid .card").evaluateAll((c) => c.map((x) => x.ariaLabel));
  for (const q of ["Hércules", "hercules", "HERCULES", "Hercles"]) {
    await input.fill(q);
    assert.ok((await titles()).includes("Hércules"), "busca por " + q);
  }
  const target = films.find(
    (f) => f.overview && f.overview.split(" ").length > 6,
  );
  const word = target.overview
    .split(/\s+/)
    .map((w) => w.replace(/[^\p{L}]/gu, ""))
    .find((w) => w.length >= 9);
  await input.fill(word);
  assert.ok(
    (await titles()).includes(target.title),
    "busca na sinopse por " + word,
  );
  await input.fill("xyzw-inexistente");
  await p.getByText("Nenhum filme encontrado.").waitFor();
  noErrors(p);
  await p.context().close();
});

test("filtros combinados, ordenação, coleções e limpeza", async () => {
  const p = await page(browser);
  await p.goto(base);
  await p.locator("nav button", { hasText: "Filmes" }).click();
  const titles = () =>
    p.locator(".grid .card").evaluateAll((c) => c.map((x) => x.ariaLabel));
  const total = (await titles()).length;
  await p.locator('[aria-label="Coleções"]').selectOption("Carros");
  const carros = await titles();
  assert.deepEqual(
    carros,
    ["Carros", "Carros 2", "Carros 3"],
    "coleção em ordem de ano",
  );
  await p.locator('[aria-label="Ordenar por"]').selectOption("alpha");
  await p.locator('[aria-label="Coleções"]').selectOption("");
  await p.locator('[aria-label="Gênero"]').selectOption("Animação");
  await p.locator('[aria-label="Nota mínima"]').selectOption("7");
  await p.locator('[aria-label="Ano inicial"]').fill("2000");
  await p.locator('[aria-label="Ano final"]').fill("2015");
  const combo = await titles();
  const expected = films
    .filter(
      (f) =>
        f.genres.includes("Animação") &&
        +f.rating >= 7 &&
        +f.year >= 2000 &&
        +f.year <= 2015,
    )
    .map((f) => f.title)
    .sort((a, b) => a.localeCompare(b, "pt-BR"));
  assert.deepEqual(combo, expected);
  await p.locator('[aria-label="Ano inicial"]').fill("2100");
  await p.getByText("Nenhum filme encontrado.").waitFor();
  await p.getByText("Limpar filtros").click();
  assert.equal(await p.locator('[aria-label="Gênero"]').inputValue(), "");
  assert.equal(
    (await titles()).length,
    total,
    "limpar filtros restaura a lista",
  );
  await shot(p, "filtros");
  noErrors(p);
  await p.context().close();
});

test(
  "histórico, assistido, remover e retomar ou recomeçar",
  { skip: !video && "ffmpeg indisponível" },
  async () => {
    const p = await page(browser);
    await p.goto(base);
    await register(p, "Histórico");
    const film = films[4];
    await openInfo(p, film.title);
    await p.locator("dialog[open] .primary").first().click();
    await playFor(p, 7);
    await p.keyboard.press("Escape");
    await p.waitForSelector(".player", { state: "detached" });
    await openInfo(p, film.title);
    await p
      .locator("dialog[open]")
      .getByRole("button", { name: "Do início" })
      .waitFor();
    await p
      .locator("dialog[open]")
      .getByRole("button", { name: "Do início" })
      .click();
    await p.waitForFunction(
      () => document.querySelector(".player video")?.readyState > 0,
    );
    assert.ok(
      (await p.locator(".player video").evaluate((v) => v.currentTime)) < 3,
      "Do início recomeça",
    );
    await p.keyboard.press("Escape");
    await p.waitForSelector(".player", { state: "detached" });
    await openInfo(p, film.title);
    await p
      .locator("dialog[open]")
      .getByRole("button", { name: "Marcar como assistido" })
      .click();
    await p
      .locator("dialog[open]")
      .getByRole("button", { name: "✓ Assistido" })
      .waitFor();
    await p
      .locator("dialog[open]")
      .getByRole("button", { name: "Remover do histórico" })
      .click();
    await p
      .locator("dialog[open]")
      .getByRole("button", { name: "Marcar como assistido" })
      .waitFor();
    const entry = (await me(p)).library.find((x) => x.movie === film.id);
    assert.equal(entry?.position ?? 0, 0);
    assert.equal(entry?.duration ?? 0, 0);
    noErrors(p);
    await p.context().close();
  },
);

test("modais: Tab fica dentro da ficha e Esc fecha", async () => {
  const p = await page(browser, { width: 1280, height: 720 });
  await p.goto(base);
  await p.locator(".rows .card").first().click();
  await p.locator("dialog[open]").waitFor();
  const outside = [];
  for (let i = 0; i < 25; i++) {
    await p.keyboard.press("Tab");
    const inside = await p.evaluate(
      () =>
        !!document.activeElement.closest("dialog[open]") ||
        document.activeElement === document.body,
    );
    if (!inside)
      outside.push(
        await p.evaluate(() => document.activeElement.outerHTML.slice(0, 80)),
      );
  }
  assert.deepEqual(outside, [], "foco escapou do modal");
  const scrolls = await p.locator("dialog[open]").evaluate((d) => {
    const a = d.querySelector("article") || d;
    return (
      getComputedStyle(d).overflowY !== "visible" ||
      getComputedStyle(a).overflowY !== "visible" ||
      d.scrollHeight <= d.clientHeight
    );
  });
  assert.ok(scrolls, "ficha sem rolagem em 1280×720");
  await p.keyboard.press("Escape");
  assert.equal(await p.locator("dialog[open]").count(), 0);
  await p.context().close();
});

test(
  "player: opções, Esc em camadas, legenda local e controles sem sobreposição",
  { skip: !video && "ffmpeg indisponível" },
  async () => {
    const p = await page(browser, { width: 1280, height: 720 });
    await p.goto(base);
    await p.locator(".hero .primary").first().click();
    await playFor(p, 1);
    assert.equal(
      await p.getByText("Opções e sessão").count(),
      0,
      "modo individual sem sessão coletiva",
    );
    await p.getByRole("button", { name: "Opções", exact: true }).click();
    await p.getByRole("button", { name: "Fechar opções" }).waitFor();
    await p.keyboard.press("Escape");
    await p.getByRole("button", { name: "Opções", exact: true }).waitFor();
    assert.equal(
      await p.locator(".player").count(),
      1,
      "Esc com opções abertas não deve sair do player",
    );
    await p.getByRole("button", { name: "Opções", exact: true }).click();
    const vtt = path.join(os.tmpdir(), "cinecorp-qa.vtt");
    fs.writeFileSync(
      vtt,
      "WEBVTT\n\n00:00:00.000 --> 00:01:00.000\nLegenda de teste QA\n",
    );
    await p.locator('[aria-label="Legenda SRT ou VTT"]').setInputFiles(vtt);
    await p
      .locator(".subtitleLine", { hasText: "Legenda de teste QA" })
      .waitFor();
    const pip = await p.evaluate(() => document.pictureInPictureEnabled);
    assert.equal(
      await p.getByRole("button", { name: "Janela flutuante" }).count(),
      pip ? 1 : 0,
    );
    await shot(p, "player-opcoes-1280");
    // Com as opções abertas, nenhum controle do player pode ficar encoberto.
    await p.mouse.move(400, 300);
    const overlaps = await p.evaluate(() =>
      [...document.querySelectorAll(".player button, .player select")]
        .filter((b) => b.offsetParent && !b.closest(".extraPanel"))
        .filter((b) => {
          const r = b.getBoundingClientRect();
          if (!r.width || !r.height) return false;
          const top = document.elementFromPoint(
            r.left + r.width / 2,
            r.top + r.height / 2,
          );
          return top && top !== b && !b.contains(top);
        })
        .map((b) => b.ariaLabel || b.innerText.trim()),
    );
    assert.deepEqual(
      overlaps,
      [],
      "controles encobertos pelo painel de opções",
    );
    await p.keyboard.press("Escape");
    await p.keyboard.press("Escape");
    await p.waitForSelector(".player", { state: "detached" });
    noErrors(p);
    await p.context().close();
  },
);

test(
  "sala: só o anfitrião controla, voto troca e convidado não comanda",
  { skip: !video && "ffmpeg indisponível" },
  async () => {
    const host = await page(browser);
    const guest = await page(browser);
    const movie = films[5];
    const roomKey = crypto.randomUUID();
    const url = base + "/#" + movie.id + "/" + roomKey;
    for (const p of [host, guest]) {
      await p.goto(url);
      await p.getByRole("button", { name: "Entrar na sala" }).click();
      await p.locator(".player video").waitFor();
      if (p === host) {
        await host.waitForTimeout(1500);
        if (await host.locator(".player video").evaluate((v) => v.paused))
          await host
            .locator(
              '.player [aria-label="Reproduzir"], .player [aria-label="Tocar"]',
            )
            .first()
            .click();
        await playFor(host, 1);
      }
    }
    await guest.getByText(/2 · Espectador/).waitFor({ timeout: 15000 });
    await host.getByText(/2 · Controle/).waitFor();
    // Convidado tenta pausar pelo teclado: o anfitrião continua tocando.
    await guest
      .locator(".player")
      .click({ position: { x: 640, y: 300 } })
      .catch(() => {});
    await guest.keyboard.press(" ");
    await host.waitForTimeout(2500);
    assert.equal(
      await host.locator(".player video").evaluate((v) => v.paused),
      false,
    );
    // Votos: convidado vota, depois troca de voto.
    await guest.mouse.move(300, 300);
    await guest.mouse.move(320, 320);
    await guest.getByRole("button", { name: "Opções e sessão" }).click();
    const [f1, f2] = films.filter((f) => f.id !== movie.id);
    await guest.locator('[aria-label="Filme para a sala"]').selectOption(f1.id);
    await guest.getByRole("button", { name: "Votar" }).click();
    await host.mouse.move(300, 300);
    await host.mouse.move(320, 320);
    await host.getByRole("button", { name: "Opções e sessão" }).click();
    await host.getByText(f1.title + " · 1 voto(s)").waitFor();
    await guest.waitForTimeout(400);
    await guest.locator('[aria-label="Filme para a sala"]').selectOption(f2.id);
    await guest.getByRole("button", { name: "Votar" }).click();
    await host.getByText(f2.title + " · 1 voto(s)").waitFor();
    assert.equal(
      await host.getByText(f1.title + " · 1 voto(s)").count(),
      0,
      "voto antigo permaneceu",
    );
    assert.equal(
      await guest.getByRole("button", { name: /Intervalo/ }).count(),
      0,
      "convidado vê intervalo",
    );
    assert.equal(
      await host.getByRole("button", { name: /Intervalo/ }).count(),
      1,
    );
    // Convidado forja mensagens de controle por um socket próprio da sala.
    const forged = await guest.evaluate(
      ([id, key]) =>
        new Promise((resolve) => {
          const ws = new WebSocket(
            location.origin.replace("http", "ws") +
              "/api/room/" +
              id +
              "/" +
              key,
          );
          const seen = [];
          ws.onmessage = (e) => seen.push(JSON.parse(e.data));
          ws.onopen = () => {
            setTimeout(
              () => ws.send(JSON.stringify({ time: 0, paused: true })),
              300,
            );
            setTimeout(
              () =>
                ws.send(
                  JSON.stringify({ action: { kind: "break", value: 5 } }),
                ),
              700,
            );
            setTimeout(() => {
              ws.close();
              resolve(seen.at(-1));
            }, 1500);
          };
        }),
      [movie.id, roomKey],
    );
    assert.equal(
      forged?.session?.until || 0,
      0,
      "convidado conseguiu abrir intervalo",
    );
    assert.equal(
      await host.locator(".player video").evaluate((v) => v.paused),
      false,
      "convidado pausou o anfitrião",
    );
    // Queda de conexão: o servidor derruba os sockets; o filme continua e a sala volta.
    const before = await guest
      .locator(".player video")
      .evaluate((v) => v.currentTime);
    for (const c of app.websocketServer.clients) c.terminate();
    for (const p of [host, guest]) {
      await p.mouse.move(200, 200);
      await p.getByRole("button", { name: "Reconectar à sala" }).waitFor();
    }
    await host.getByRole("button", { name: "Reconectar à sala" }).click();
    await host.getByText(/1 · Controle/).waitFor();
    await guest.getByRole("button", { name: "Reconectar à sala" }).click();
    await guest.getByText(/2 · Espectador/).waitFor();
    await host.getByText(/2 · Controle/).waitFor();
    assert.ok(
      (await guest.locator(".player video").evaluate((v) => v.currentTime)) >=
        before,
      "vídeo do convidado recomeçou ao reconectar",
    );
    await shot(host, "sala-anfitriao");
    await shot(guest, "sala-convidado");
    noErrors(host);
    noErrors(guest);
    await host.context().close();
    await guest.context().close();
  },
);

test("nenhuma chamada a produção", () => {
  assert.deepEqual(productionHits(blocked.browser), [], "navegador");
  assert.deepEqual(productionHits(blocked.server), [], "servidor");
});
