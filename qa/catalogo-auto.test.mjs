// Catálogo automático (CLAUDE-AUTO.md, itens 2 e 3): testes de desktop isolados.
//
//   QA_ROOT=<exportação limpa do SHA com npm ci e npm run build> \
//   QA_CHROME=<chrome> node --test --test-reporter=spec qa/catalogo-auto.test.mjs
//
// O servidor local (qa/harness.mjs) cuida de contas e vídeo. /api/catalog e as
// ações administrativas de /api/save (admin, syncDrive, metadata) são atendidas
// por um mock no navegador que roda o metadata.mjs real da cópia testada sobre
// uma fonte TMDB/Cinemeta simulada. Nenhuma chamada sai da máquina; imagens
// externas são trocadas por um PNG local.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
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

process.env.CINECORP_ADMIN_ID = "1"; // a primeira conta criada é a administradora
const { Metadata } = await import(
  pathToFileURL(path.join(root, "metadata.mjs"))
);
const { provider } = await import(
  pathToFileURL(path.join(root, "providers.mjs"))
);
const seed = JSON.parse(
  fs.readFileSync(path.join(root, "src/films.json"), "utf8"),
);
const findings = [];

// --- Fonte simulada ---------------------------------------------------------
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const v = (key, country, name, lang = "pt") => ({
  iso_639_1: lang,
  iso_3166_1: country,
  site: "YouTube",
  type: "Trailer",
  official: true,
  key,
  name,
});
const tmdb = {
  127380: {
    title: "Procurando Dory",
    original_title: "Finding Dory",
    release_date: "2016-06-16",
    runtime: 97,
    overview: "Dory procura a família com a ajuda de Marlin e Nemo.",
    genres: [{ name: "Animação" }, { name: "Família" }],
    vote_average: 7.0,
    credits: {
      crew: [{ job: "Director", name: "Andrew Stanton" }],
      cast: [{ name: "Ellen DeGeneres" }, { name: "Albert Brooks" }],
    },
    production_countries: [{ name: "Estados Unidos da América" }],
    release_dates: {
      results: [{ iso_3166_1: "BR", release_dates: [{ certification: "L" }] }],
    },
    videos: {
      results: [
        v("doryENtrail", "US", "Official Trailer", "en"),
        v("doryLEGtrai", "BR", "Trailer Legendado"),
        v("doryDUBtrai", "BR", "Trailer Dublado"),
      ],
    },
  },
  900001: {
    title: "Meu Nome é Enéas: Muito Além dos 15 Segundos",
    original_title: "Meu Nome é Enéas: Muito Além dos 15 Segundos",
    release_date: "2026-09-01",
    runtime: 71,
    overview: "Documentário sobre Enéas Carneiro.",
    genres: [{ name: "Documentário" }],
    vote_average: 8.1,
    credits: { crew: [{ job: "Director", name: "Renato Dias" }], cast: [] },
    production_countries: [{ name: "Brasil" }],
    release_dates: { results: [] },
    videos: { results: [] },
  },
  11544: {
    title: "Lilo & Stitch",
    original_title: "Lilo & Stitch",
    release_date: "2002-06-21",
    runtime: 85,
    overview: "Uma menina havaiana adota um alienígena.",
    genres: [{ name: "Animação" }, { name: "Família" }],
    vote_average: 7.5,
    credits: {
      crew: [{ job: "Director", name: "Chris Sanders" }],
      cast: [{ name: "Daveigh Chase" }],
    },
    production_countries: [{ name: "Estados Unidos da América" }],
    release_dates: {
      results: [{ iso_3166_1: "BR", release_dates: [{ certification: "L" }] }],
    },
    videos: { results: [v("lilo2002ani", "BR", "Trailer Dublado")] },
  },
  552524: {
    title: "Lilo & Stitch",
    original_title: "Lilo & Stitch",
    release_date: "2025-05-21",
    runtime: 108,
    overview: "Remake em live-action.",
    genres: [{ name: "Família" }, { name: "Comédia" }],
    vote_average: 7.1,
    credits: {
      crew: [{ job: "Director", name: "Dean Fleischer Camp" }],
      cast: [{ name: "Maia Kealoha" }],
    },
    release_dates: {
      results: [{ iso_3166_1: "BR", release_dates: [{ certification: "L" }] }],
    },
    videos: { results: [v("lilo2025liv", "BR", "Trailer Dublado")] },
  },
  900002: {
    title: "Forjado na Guerra",
    original_title: "Man of War",
    release_date: "2026-03-01",
    runtime: 110,
    overview: "", // sem sinopse em pt-BR
    translations: {
      translations: [
        {
          iso_639_1: "en",
          data: { overview: "A soldier returns home and finds war." },
        },
      ],
    },
    genres: [{ name: "Ação" }],
    vote_average: 6.2,
    credits: {
      crew: [{ job: "Director", name: "William Kaufman" }],
      cast: [{ name: "A" }],
    },
    release_dates: { results: [] },
    videos: { results: [v("manofwarENx", "US", "Official Trailer", "en")] },
  },
};
for (const [id, m] of Object.entries(tmdb)) {
  m.id = +id;
  m.poster_path = "/p" + id + ".jpg";
  m.backdrop_path = "/b" + id + ".jpg";
  m.images = { posters: [{ file_path: "/p" + id + "alt.jpg" }], backdrops: [] };
}
const searches = {
  "procurando dory": [127380],
  "meu nome e eneas": [],
  "meu nome e eneas muito alem dos 15 segundos": [900001],
  "lilo e stitch": [11544, 552524],
  "forjado na guerra": [900002],
};
const normal = (s) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/&/g, " e ")
    .replace(/[^\p{L}\d]+/gu, " ")
    .trim();
function fakeTmdb(log, { offline = new Set() } = {}) {
  return async (url, init) => {
    log.push(url.pathname + url.search);
    assert.equal(url.hostname, "api.themoviedb.org");
    assert.equal(url.searchParams.get("language"), "pt-BR");
    const q = url.searchParams.get("query");
    if (q && offline.has(normal(q))) throw new TypeError("fetch failed");
    if (url.pathname.endsWith("/search/movie"))
      return Response.json({
        results: (searches[normal(q)] || []).map((id) => {
          const m = tmdb[id];
          return {
            id: m.id,
            title: m.title,
            original_title: m.original_title,
            release_date: m.release_date,
            poster_path: m.poster_path,
          };
        }),
      });
    const id = url.pathname.split("/").pop();
    return tmdb[id]
      ? Response.json(tmdb[id])
      : new Response("{}", { status: 404 });
  };
}

// --- Acervo simulado do Drive -----------------------------------------------
const bare = (id, title, extra = {}) => ({
  id,
  title,
  year: "",
  genres: [],
  overview: "Sinopse em processamento.",
  rating: null,
  minutes: null,
  poster: null,
  backdrop: null,
  ...extra,
});
const ids = {
  dory: "92a053b1dd93",
  eneas: "98fb967f4b79",
  lilo: "860dd8e1ff6c",
  liloAmb: "a1b2c3d4e5f6",
  forjado: "3fab5bac119e",
  semFicha: "b6b3566ded3b", // Robôs, sem nenhum metadado no Drive
  instavel: "0f0e0d0c0b0a",
  zooDup: "c0ffee123456",
};
function library() {
  const scenario = [
    bare(ids.dory, "P D", { minutes: 97 }),
    bare(ids.eneas, "Meu Nome é Eneas", { year: "2026", minutes: 71 }),
    // O Drive informa 2025 (data da cópia); a duração é a da animação de 2002.
    bare(ids.lilo, "Lilo & Stitch", { year: "2025", minutes: 85 }),
    // Outro arquivo com o mesmo título, sem ano e sem duração: ambíguo.
    bare(ids.liloAmb, "Lilo & Stitch"),
    bare(ids.forjado, "Forjado na Guerra", { year: "2026", minutes: 111 }),
    bare(ids.semFicha, "Robôs", { minutes: 90 }),
    bare(ids.instavel, "Filme Instável", { year: "2020", minutes: 100 }),
    { ...seed.find((f) => f.id === "193185f80ebd"), id: ids.zooDup }, // Zootopia duplicado
  ];
  const others = seed.filter((f) => !scenario.some((s) => s.id === f.id));
  return [...scenario, ...others].map((movie, i) => ({
    movie: structuredClone(movie),
    file: "drive-file-" + String(i).padStart(4, "0"),
    revision: "1",
  }));
}
function backend(env = { TMDB_TOKEN: "qa-token" }) {
  const db = new Map();
  db.put = db.set;
  const calls = [];
  const state = { failCatalog: false, failSave: false, calls, db };
  state.rows = library();
  state.meta = new Metadata(
    db,
    env,
    fakeTmdb(calls, { offline: new Set(["filme instavel"]) }),
  );
  return state;
}

// Mock de /api/catalog e das ações administrativas de /api/save.
async function mock(p, state) {
  await p
    .context()
    .route(/^https:\/\/(image\.tmdb\.org|images\.metahub\.space)\//, (r) =>
      r.fulfill({ body: PNG, contentType: "image/png" }),
    );
  await p.route("**/api/catalog", async (r) => {
    if (state.failCatalog) return r.abort("connectionreset");
    return r.fulfill({ json: state.meta.list(state.rows) });
  });
  await p.route("**/api/save", async (r) => {
    const data = JSON.parse(r.request().postData() || "{}");
    if (!["admin", "syncDrive", "metadata"].includes(data.action))
      return r.continue();
    if (state.failSave) return r.abort("connectionreset");
    // Mesmo portão do Worker: sessão válida e conta administradora.
    const me = await (
      await fetch(base + "/api/me", {
        headers: { cookie: (await r.request().allHeaders()).cookie || "" },
      })
    ).json();
    if (!me.user?.admin)
      return r.fulfill({ status: 403, json: { error: "Acesso restrito" } });
    const report = {
      metadata: state.meta.report(state.rows),
      checked: Date.now(),
      scanned: state.rows.length,
      total: state.rows.length,
      issues: [],
      changes: [],
    };
    if (data.action === "metadata") {
      try {
        return r.fulfill({ json: await state.meta.admin(state.rows, data) });
      } catch {
        return r.fulfill({
          json: { error: "Busca indisponível. Confira a conexão e a cota." },
        });
      }
    }
    if (data.action === "syncDrive")
      return r.fulfill({
        json: { report, films: state.meta.list(state.rows) },
      });
    const summary = await (await r.fetch()).json();
    return r.fulfill({ json: { ...summary, drive: report } });
  });
}

let app, base, browser;
before(async () => {
  ({ app, base } = await startServer());
  browser = await launch();
  console.log("# QA: alvo " + root + " em " + base);
});
after(async () => {
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(
    path.join(out, "catalogo-auto.achados.json"),
    JSON.stringify({ findings, blocked }, null, 2) + "\n",
  );
  await browser?.close();
  await app?.close();
});

async function register(p, name) {
  await p.locator('[aria-label="Entrar ou criar conta"]').click();
  await p.locator("dialog[open]").waitFor();
  if (!(await p.locator("[name=name]").count()))
    await p.getByText("Criar conta", { exact: true }).click();
  await p.locator('dialog[open] [aria-label="Jazz"]').click();
  for (const [k, val] of Object.entries({
    name,
    email: crypto.randomUUID() + "@example.test",
    password: crypto.randomUUID(),
  }))
    await p.fill(`[name=${k}]`, val);
  await p.locator("dialog form .primary").click();
  await p.waitForSelector('[aria-label="Minha conta"]');
  await p
    .waitForSelector("dialog[open]", { state: "detached" })
    .catch(() => {});
}
const catalogLoaded = (p, id) =>
  p
    .waitForResponse((r) => r.url().endsWith("/api/catalog"))
    .then(() => p.waitForTimeout(300));
async function info(p, id) {
  await p.goto(base + "/?filme=" + id);
  await p.locator("dialog[open] h2").waitFor();
  return p.locator("dialog[open]");
}
async function openEditor(p) {
  await p.keyboard.press("Escape");
  await p
    .waitForSelector("dialog[open]", { state: "detached" })
    .catch(() => {});
  await p.getByRole("button", { name: "Administração" }).first().click();
  const editor = p.locator("details.catalogEdit");
  await editor.waitFor();
  await editor.locator("> summary").click();
  return editor;
}
async function run(editor, button) {
  await editor.getByRole("button", { name: button, exact: true }).click();
  await editor.locator("fieldset:not([disabled])").waitFor();
  return editor.locator("[role=status]").innerText();
}
const choose = (editor, id) => editor.locator("select").selectOption(id);

// Uma sessão de administração percorre o catálogo inteiro, em ordem.
const S = backend();
let admin;
// Pendências esperadas: só quem não tem capa, ano, duração, sinopse em
// português ou gêneros (A1 corrigido).
test("administradora: painel lista só lacunas essenciais, duplicados e cota", async () => {
  admin = await page(browser);
  await mock(admin, S);
  const loaded = catalogLoaded(admin);
  await admin.goto(base);
  await loaded;
  await register(admin, "Admin QA");
  const editor = await openEditor(admin);
  const head = await editor.locator("> summary").innerText();
  const pending = +/(\d+) pendências/.exec(head)[1];
  const report = S.meta.report(S.rows);
  assert.equal(pending, report.pending.length);
  assert.deepEqual(
    report.pending.map((p) => p.id).sort(),
    [ids.lilo, ids.liloAmb, ids.forjado, ids.semFicha, ids.instavel].sort(),
    "seed completo, Enéas e Dory com curadoria não entram",
  );
  const robos = report.pending.find((p) => p.id === ids.semFicha).reason;
  assert.match(robos, /capa/);
  assert.match(robos, /Sem sinopse em português/);
  assert.match(await editor.innerText(), /TMDB · 0 de 250 consultas hoje/);
  assert.match(
    await editor.innerText(),
    /fichas com dados essenciais completos/,
  );
  await editor.getByText(/Possíveis duplicados · 1/).click();
  const pair = await editor
    .locator("details", { hasText: "Possíveis duplicados" })
    .innerText();
  assert.match(pair, /Zootopia · 0ebd/);
  assert.match(pair, /Zootopia · 3456/);
  await shot(admin, "auto-01-painel");
});

test("busca em lote: Dory, Enéas e Lilo 2002 com pôster, fundo, créditos e trailer pt-BR", async () => {
  const editor = admin.locator("details.catalogEdit");
  const msg = await run(editor, "Buscar dados pendentes");
  assert.match(msg, /Fila consultada/);
  const list = S.meta.list(S.rows);
  const get = (id) => list.find((m) => m.id === id);
  const dory = get(ids.dory);
  assert.equal(dory.title, "Procurando Dory");
  assert.equal(dory.poster, "/art/capas/92a053b1dd93.jpg");
  assert.equal(dory.backdrop, "/art/capas/92a053b1dd93-fundo.jpg");
  assert.equal(dory.extra.director, "Andrew Stanton");
  assert.equal(dory.extra.certificate, "L");
  assert.equal(
    dory.extra.trailer,
    "https://www.youtube.com/watch?v=doryDUBtrai",
  );
  assert.equal(dory.year, "2016");
  assert.equal(S.meta.get(ids.eneas).issue, "");
  assert.deepEqual(get(ids.eneas).genres, ["Documentário"]);
  assert.equal(get(ids.eneas).extra.director, "Renato Dias");
  assert.equal(get(ids.eneas).poster, "/art/capas/98fb967f4b79.jpg");
  const lilo = get(ids.lilo);
  assert.equal(lilo.year, "2002");
  assert.match(lilo.extra.director, /Chris Sanders/); // editorial vence o TMDB
  assert.equal(
    lilo.extra.trailer,
    "https://www.youtube.com/watch?v=lilo2002ani",
  );
  assert.equal(lilo.overview, "Uma menina havaiana adota um alienígena.");
  assert.ok(
    !S.calls.some((c) => c.includes("552524")),
    "remake 2025 nem foi detalhado",
  );

  const d = await info(admin, ids.dory);
  await d.getByText("Direção · Andrew Stanton").waitFor();
  await d.getByText("Classificação · L").waitFor();
  const a = d.getByRole("link", { name: /Trailer oficial/ });
  assert.equal(await a.getAttribute("href"), dory.extra.trailer);
  assert.equal(
    (await a.innerText()).trim(),
    "Trailer oficial ↗",
    "trailer em português sem rótulo de idioma",
  );
  assert.equal(await d.locator("img.still").getAttribute("src"), dory.backdrop);
  await shot(admin, "auto-02-dory");
  const l = await info(admin, ids.lilo);
  await l.getByText(/Direção · Chris Sanders/).waitFor();
  assert.match(await l.locator(".meta").innerText(), /2002/);
});

test("resultado ambíguo: Lilo sem ano e sem duração não é aprovado", async () => {
  const editor = await openEditor(admin);
  await choose(editor, ids.liloAmb);
  const msg = await run(editor, "Reprocessar filme");
  assert.match(msg, /Painel atualizado/);
  assert.equal(S.meta.get(ids.liloAmb).issue, "Confirmar título e ano");
  assert.match(
    await editor.locator("fieldset > small").innerText(),
    /Confirmar título e ano/,
  );
  assert.ok(
    !S.meta.list(S.rows).find((m) => m.id === ids.liloAmb).extra.director,
  );
});

test("PT-BR: sem sinopse em português a ficha fica em processamento e o trailer indica o idioma", async () => {
  const editor = admin.locator("details.catalogEdit");
  await choose(editor, ids.forjado);
  await run(editor, "Reprocessar filme");
  const f = S.meta.list(S.rows).find((m) => m.id === ids.forjado);
  assert.equal(
    f.poster,
    "/art/capas/3fab5bac119e.jpg",
    "capa editorial preservada",
  );
  assert.equal(f.extra.director, "William Kaufman");
  assert.equal(f.overview, "Sinopse em processamento.");
  const reason = S.meta
    .report(S.rows)
    .pending.find((p) => p.id === ids.forjado).reason;
  assert.match(reason, /Sem sinopse em português/);
  const d = await info(admin, ids.forjado);
  const text = await d.innerText();
  assert.doesNotMatch(text, /A soldier returns home/);
  const a = d.getByRole("link", { name: /Trailer oficial · inglês/ });
  assert.equal(
    await a.getAttribute("href"),
    "https://www.youtube.com/watch?v=manofwarENx",
  );
});

test("correção manual: Enéas por pesquisa e prévia mantém a capa atual por padrão", async () => {
  const editor = await openEditor(admin);
  await choose(editor, ids.eneas);
  await editor
    .locator("input[name=query]")
    .fill("Meu Nome é Enéas: Muito Além dos 15 Segundos");
  await editor.getByRole("button", { name: "Pesquisar", exact: true }).click();
  await editor
    .getByRole("button", { name: /Muito Além dos 15 Segundos · 2026/ })
    .click();
  await editor
    .locator("[role=status]", { hasText: "Confira o ano e a duração" })
    .waitFor();
  assert.match(
    await editor.innerText(),
    /Muito Além dos 15 Segundos · 2026 · 71 min/,
  );
  // Capa: atual + 2 do provedor. Fundo: atual (o pôster serve de fundo) + 1.
  assert.equal(await editor.locator(".artChoices img").count(), 5);
  assert.equal(
    await editor.locator("input[name=poster]:checked").getAttribute("value"),
    "",
  );
  assert.equal(
    await editor.locator("input[name=backdrop]:checked").getAttribute("value"),
    "",
  );
  const viewport = admin.viewportSize();
  for (const width of [390, 1440]) {
    await admin.setViewportSize({ width, height: 844 });
    const geometry = await editor.evaluate((el) => {
      const box = el.getBoundingClientRect();
      const save =
        el.querySelector("button[type=submit]") ||
        el.querySelector("form:last-of-type button");
      const bounds = save.getBoundingClientRect();
      return {
        width: el.clientWidth,
        content: el.scrollWidth,
        inside:
          bounds.right <= box.right + 1 &&
          bounds.left >= box.left - 1 &&
          bounds.right <= innerWidth,
        radio: el.querySelector("input[type=radio]").offsetWidth,
      };
    });
    assert.ok(
      geometry.inside &&
        geometry.content <= geometry.width + 1 &&
        geometry.radio <= 24,
      JSON.stringify(geometry),
    );
  }
  await admin.setViewportSize(viewport);
  await editor.locator("input[name=title]").fill("Meu Nome é Enéas");
  await shot(admin, "auto-03-eneas-previa");
  const msg = await run(editor, "Salvar e bloquear ficha");
  assert.match(msg, /Ficha salva e bloqueada/);
  const e = S.meta.list(S.rows).find((m) => m.id === ids.eneas);
  assert.equal(e.title, "Meu Nome é Enéas");
  assert.equal(e.extra.director, "Renato Dias");
  assert.equal(
    e.poster,
    "/art/capas/98fb967f4b79.jpg",
    "capa editorial mantida",
  );
  assert.equal(e.overview, "Documentário sobre Enéas Carneiro.");
  assert.ok(S.meta.get(ids.eneas).locked);
  assert.equal(
    await editor.getByRole("button", { name: "Reprocessar filme" }).count(),
    0,
  );
  // Bloqueada: o servidor recusa pesquisa e prévia, e o lote não consulta.
  for (const mode of ["search", "preview"])
    assert.ok(
      (
        await S.meta.admin(S.rows, {
          id: ids.eneas,
          mode,
          query: "Enéas",
          choice: "900001",
        })
      ).error,
    );
  const before = S.calls.length;
  await S.meta.process(S.rows, true);
  assert.ok(!S.calls.slice(before).some((c) => /query=Meu/.test(c)));
});

test("correção manual: links do YouTube normalizados e marcados como não oficiais", async () => {
  const editor = admin.locator("details.catalogEdit");
  await choose(editor, ids.lilo);
  await editor
    .locator("input[name=link]")
    .fill("https://example.com/watch?v=hpL2AVbPnxM");
  let msg = await run(editor, "Salvar e bloquear ficha");
  assert.match(msg, /Use um link válido do YouTube/);
  await editor
    .locator("input[name=link]")
    .fill("https://youtu.be/hpL2AVbPnxM?t=42");
  msg = await run(editor, "Salvar e bloquear ficha");
  assert.match(msg, /Ficha salva e bloqueada/);
  const d = await info(admin, ids.lilo);
  const a = d.getByRole("link", { name: /^Trailer ↗/ });
  assert.equal(
    await a.getAttribute("href"),
    "https://www.youtube.com/watch?v=hpL2AVbPnxM",
  );
  assert.equal(
    await d.getByRole("link", { name: /Trailer oficial/ }).count(),
    0,
  );
  // Outras formas aceitas pelo normalizador.
  for (const [link, ok] of [
    ["https://m.youtube.com/watch?v=hpL2AVbPnxM&t=10s", true],
    ["https://youtube.com/watch?v=hpL2AVbPnxM", true],
    ["http://www.youtube.com/watch?v=hpL2AVbPnxM", false],
    ["https://www.youtube.com/shorts/hpL2AVbPnxM", false],
    ["https://www.youtube.com.evil.test/watch?v=hpL2AVbPnxM", false],
  ]) {
    await S.meta.admin(S.rows, { id: ids.lilo, mode: "unlock" });
    const r = await S.meta.admin(S.rows, {
      id: ids.lilo,
      mode: "save",
      title: "Lilo & Stitch",
      link,
    });
    assert.equal(!r.error, ok, link);
  }
  const editor2 = await openEditor(admin);
  await choose(editor2, ids.lilo);
  if (S.meta.get(ids.lilo).locked) await run(editor2, "Desbloquear ficha");
  assert.ok(!S.meta.get(ids.lilo).locked);
});

test("falha de rede: fonte fora do ar, /api/save e /api/catalog caídos", async (t) => {
  const editor = admin.locator("details.catalogEdit");
  await choose(editor, ids.instavel);
  await run(editor, "Reprocessar filme");
  assert.equal(S.meta.get(ids.instavel).issue, "Fonte indisponível");
  assert.match(
    await editor.locator("fieldset > small").innerText(),
    /Fonte indisponível/,
  );
  S.failSave = true;
  let msg = await run(editor, "Reprocessar filme");
  S.failSave = false;
  assert.equal(msg, "Sem conexão. Tente novamente.");
  // Gateway devolvendo página HTML (502 da borda).
  await admin.route("**/api/save", (r) =>
    r.fulfill({
      status: 502,
      contentType: "text/html",
      body: "<html><body>Bad gateway</body></html>",
    }),
  );
  msg = await run(editor, "Reprocessar filme");
  await admin.unroute("**/api/save");
  await mock(admin, S);
  assert.equal(msg, "Serviço indisponível. Tente novamente.");
  S.failCatalog = true;
  const p = await page(browser);
  await mock(p, S);
  await p.goto(base);
  await p.locator("header").waitFor();
  await p.waitForTimeout(800);
  assert.ok(
    (await p.locator("main img").count()) > 0,
    "sem /api/catalog a vitrine usa a cópia da instalação",
  );
  S.failCatalog = false;
  assert.deepEqual(p.errors, []);
  await p.context().close();
  await shot(admin, "auto-04-falha");
});

test(
  "conta comum não vê o painel e o filme sem metadados continua disponível",
  { skip: !video && "ffmpeg indisponível" },
  async () => {
    const p = await page(browser);
    await mock(p, S);
    const loaded = catalogLoaded(p);
    await p.goto(base);
    await loaded;
    await register(p, "Comum QA");
    assert.equal(
      await p.getByRole("button", { name: "Administração" }).count(),
      0,
    );
    const res = await p.evaluate(async () => {
      const r = await fetch("/api/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "metadata",
          id: "92a053b1dd93",
          mode: "search",
          query: "Dory",
        }),
      });
      return [r.status, await r.json()];
    });
    assert.deepEqual(res, [403, { error: "Acesso restrito" }]);
    const robos = S.meta.list(S.rows).find((m) => m.id === ids.semFicha);
    assert.equal(robos.poster, null);
    const d = await info(p, ids.semFicha);
    assert.equal(await d.locator("h2").innerText(), "Robôs");
    await shot(p, "auto-05-sem-metadados");
    await d.getByRole("button", { name: /Assistir agora/ }).click();
    await p.waitForFunction(
      () => document.querySelector(".player video")?.currentTime > 1,
      null,
      { timeout: 25000 },
    );
    assert.deepEqual(p.errors, []);
    await p.context().close();
  },
);

test("remake no mesmo ID: Lilo de 108 min não mistura com a ficha editorial de 2002", async () => {
  const db = new Map();
  db.put = db.set;
  const meta = new Metadata(db, { TMDB_TOKEN: "qa-token" }, fakeTmdb([]));
  const rows = [
    {
      movie: bare(ids.lilo, "Lilo & Stitch", { year: "2025", minutes: 108 }),
      file: "drive-file-lilo108",
      revision: "1",
    },
  ];
  await meta.process(rows);
  const [m] = meta.list(rows);
  assert.equal(m.year, "2025");
  assert.equal(m.overview, "Remake em live-action.");
  assert.equal(m.extra.director, "Dean Fleischer Camp");
  assert.ok(!m.extra.source, "fonte editorial de 2002 descartada");
  assert.match(meta.report(rows).pending[0].reason, /Conferir versão/);
});

test("versão mais longa do mesmo arquivo: preserva a ficha e sinaliza a divergência", async (t) => {
  const { reconcile, fingerprint } = await import(
    pathToFileURL(path.join(root, "inventory.mjs"))
  );
  // Velozes e Furiosos 4 tem 107 min no catálogo. Simula a troca do arquivo
  // por uma versão estendida (118 min) com o mesmo ID.
  const film = seed.find((f) => f.id === "25e16c9136d6");
  const file = "qaExtendedCut0001";
  const files = [
    {
      id: file,
      name: "Velozes e Furiosos 4 (2009).mp4",
      size: "999999999",
      videoMediaMetadata: { durationMillis: 118 * 60000 },
    },
  ];
  const state = await reconcile(files, {
    identities: { [await fingerprint(file)]: film.id },
  });
  const [row] = state.rows;
  assert.equal(row.movie.id, film.id);
  const db = new Map();
  db.put = db.set;
  const meta = new Metadata(db, { TMDB_TOKEN: "qa-token" }, fakeTmdb([]));
  const [m] = meta.list(state.rows);
  assert.equal(m.minutes, 118);
  assert.equal(m.poster, film.poster);
  assert.equal(m.backdrop, film.backdrop);
  assert.equal(m.overview, film.overview);
  assert.ok(m.extra.director);
  assert.match(meta.report(state.rows).pending[0].reason, /Conferir versão/);
});

test("fonte fora do ar na primeira busca: complementos voltam à fila após a pausa", async (t) => {
  const db = new Map();
  db.put = db.set;
  const rows = [
    {
      movie: { ...seed.find((f) => f.id === "eee68b6ae6fc") },
      file: "drive-file-fight",
      revision: "1",
    },
  ];
  const down = new Metadata(db, { TMDB_TOKEN: "qa-token" }, async () => {
    throw new TypeError("fetch failed");
  });
  await down.process(rows);
  assert.equal(down.get(rows[0].movie.id).issue, "Fonte indisponível");
  const log = [];
  const up = new Metadata(db, { TMDB_TOKEN: "qa-token" }, fakeTmdb(log));
  assert.match(up.report(rows).pending[0].reason, /Fonte indisponível/);
  await up.process(rows);
  assert.equal(log.length, 0);
  const realNow = Date.now;
  Date.now = () => realNow() + 8 * 86400000; // uma semana depois
  try {
    await up.process(rows);
  } finally {
    Date.now = realNow;
  }
  const visible = up.report(rows).pending.length;
  assert.ok(log.length > 0);
  assert.equal(visible, 0);
});

test("worker.js exige administrador para metadata", () => {
  const src = fs.readFileSync(path.join(root, "worker.js"), "utf8");
  assert.match(
    src,
    /\["admin", "syncDrive", "metadata"\]\.includes\(data\.action\)/,
  );
  assert.match(
    src,
    /if \(!\(await res\.json\(\)\)\.user\?\.admin\) return bad\("Acesso restrito", 403\)/,
  );
});

test("Cinemeta (sem TMDB_TOKEN): gêneros traduzidos, sinopse descartada e trailer não verificado", async () => {
  const db = new Map();
  db.put = db.set;
  const api = provider(db, {}, async (url) => {
    assert.equal(url.hostname, "v3-cinemeta.strem.io");
    if (url.pathname.includes("/catalog/"))
      return Response.json({
        metas: [
          {
            type: "movie",
            id: "tt2277860",
            name: "Finding Dory",
            releaseInfo: "2016",
          },
        ],
      });
    return Response.json({
      meta: {
        id: "tt2277860",
        type: "movie",
        name: "Finding Dory",
        releaseInfo: "2016",
        description: "Friendly but forgetful blue tang Dory begins a search.",
        genres: ["Animation", "Adventure", "Kids"],
        runtime: "97 min",
        imdbRating: "7.2",
        trailers: [{ source: "3JNLwlcPBPI", type: "Trailer" }],
      },
    });
  });
  const { movie } = await api.details("tt2277860");
  assert.deepEqual(
    movie.genres,
    ["Animação", "Aventura"],
    "gênero sem tradução é descartado",
  );
  assert.equal(movie.overview, "");
  assert.equal(movie.extra.unverified, true);
});

test("nenhuma chamada a produção", () => {
  assert.deepEqual(productionHits(blocked.browser), []);
  assert.deepEqual(productionHits(blocked.server), []);
});
