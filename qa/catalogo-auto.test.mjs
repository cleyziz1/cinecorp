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
const note = (t, text) => findings.push({ test: t.name, note: text });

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
test("administradora: painel lista pendências, duplicados e cota", async (t) => {
  admin = await page(browser);
  await mock(admin, S);
  const loaded = catalogLoaded(admin);
  await admin.goto(base);
  await loaded;
  await register(admin, "Admin QA");
  const editor = await openEditor(admin);
  const head = await editor.locator("> summary").innerText();
  const pending = +/(\d+) pendências/.exec(head)[1];
  assert.equal(
    pending,
    S.rows.length,
    "todas as fichas aparecem como pendentes",
  );
  note(
    t,
    `Painel abre com ${pending} pendências em ${S.rows.length} filmes: originalTitle nunca vem do Drive nem do editorial e certificate só existe em 1 ficha, então needs() marca todo o acervo como incompleto.`,
  );
  assert.match(await editor.innerText(), /TMDB · 0 de 250 consultas hoje/);
  await editor.getByText(/Possíveis duplicados · 1/).click();
  const pair = await editor
    .locator("details", { hasText: "Possíveis duplicados" })
    .innerText();
  assert.match(pair, /Zootopia · 0ebd/);
  assert.match(pair, /Zootopia · 3456/);
  await shot(admin, "auto-01-painel");
});

test("busca em lote: Dory, Enéas e Lilo 2002 com pôster, fundo, créditos e trailer pt-BR", async (t) => {
  const editor = admin.locator("details.catalogEdit");
  const msg = await run(editor, "Buscar dados pendentes");
  assert.match(msg, /Fila consultada/);
  const list = S.meta.list(S.rows);
  const get = (id) => list.find((m) => m.id === id);
  const dory = get(ids.dory);
  // Curadoria vence: capa e fundo editoriais continuam; dados do TMDB completam.
  assert.equal(dory.title, "Procurando Dory");
  assert.equal(dory.poster, "/art/capas/92a053b1dd93.jpg");
  assert.equal(dory.backdrop, "/art/capas/92a053b1dd93-fundo.jpg");
  assert.equal(dory.extra.director, "Andrew Stanton");
  assert.equal(dory.extra.certificate, "L");
  assert.equal(
    dory.extra.trailer,
    "https://www.youtube.com/watch?v=doryDUBtrai",
    "trailer dublado BR primeiro",
  );
  assert.equal(dory.year, "2016");
  // Enéas: título do Drive não bate com o TMDB, fica pendente com motivo.
  assert.equal(S.meta.get(ids.eneas).issue, "Confirmar título e ano");
  assert.equal(get(ids.eneas).poster, "/art/capas/98fb967f4b79.jpg");
  // Lilo: curadoria corrige o ano para 2002 e escolhe a animação, não o remake.
  const lilo = get(ids.lilo);
  assert.equal(lilo.year, "2002");
  assert.match(lilo.extra.director, /Chris Sanders/); // editorial vence o TMDB
  assert.equal(
    lilo.extra.trailer,
    "https://www.youtube.com/watch?v=lilo2002ani",
  );
  assert.ok(
    !S.calls.some((c) => c.includes("552524")),
    "remake 2025 nem foi detalhado",
  );

  const d = await info(admin, ids.dory);
  await d.getByText("Direção · Andrew Stanton").waitFor();
  await d.getByText("Classificação · L").waitFor();
  assert.equal(
    await d.getByRole("link", { name: /Trailer oficial/ }).getAttribute("href"),
    dory.extra.trailer,
  );
  assert.equal(await d.locator("img.still").getAttribute("src"), dory.backdrop);
  await shot(admin, "auto-02-dory");
  const l = await info(admin, ids.lilo);
  await l.getByText(/Direção · Chris Sanders/).waitFor();
  assert.match(await l.locator(".meta").innerText(), /2002/);
  note(
    t,
    "Lilo & Stitch 860dd8e1ff6c: só acerta 2002 porque curated.mjs fixa o ano quando o Drive informa 85 min.",
  );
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

test("PT-BR: sinopse ausente em português cai para inglês sem aviso", async (t) => {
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
  const d = await info(admin, ids.forjado);
  const text = await d.innerText();
  if (/A soldier returns home/.test(text))
    note(
      t,
      'Forjado na Guerra: sem sinopse pt-BR no TMDB, a ficha pública mostra a sinopse em inglês (providers.mjs, fallback de translations) e o trailer em inglês aparece como "Trailer oficial".',
    );
  assert.match(text, /A soldier returns home/);
  assert.equal(
    await d.getByRole("link", { name: /Trailer oficial/ }).getAttribute("href"),
    "https://www.youtube.com/watch?v=manofwarENx",
  );
});

test("correção manual: Enéas por pesquisa, prévia e bloqueio", async (t) => {
  let editor = await openEditor(admin);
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
  assert.equal(
    await editor.locator(".artChoices img").count(),
    3,
    "2 capas + 1 fundo",
  );
  await editor.locator("input[name=title]").fill("Meu Nome é Enéas");
  await shot(admin, "auto-03-eneas-previa");
  const msg = await run(editor, "Salvar e bloquear ficha");
  assert.match(msg, /Ficha salva e bloqueada/);
  const e = S.meta.list(S.rows).find((m) => m.id === ids.eneas);
  assert.equal(e.title, "Meu Nome é Enéas");
  assert.equal(e.extra.director, "Renato Dias");
  assert.ok(S.meta.get(ids.eneas).locked);
  if (e.poster !== "/art/capas/98fb967f4b79.jpg")
    note(
      t,
      `Enéas: salvar a prévia troca a capa editorial (/art/capas/98fb967f4b79.jpg) por ${e.poster}. O formulário não oferece "manter capa atual".`,
    );
  // Bloqueada: reprocessar some e o lote não mexe mais nela.
  assert.equal(
    await editor.getByRole("button", { name: "Reprocessar filme" }).count(),
    0,
  );
  const before = S.calls.length;
  await S.meta.process(S.rows, true);
  assert.ok(!S.calls.slice(before).some((c) => /query=Meu/.test(c)));
});

test("correção manual: link do YouTube validado e marcado como não oficial", async (t) => {
  const editor = admin.locator("details.catalogEdit");
  await choose(editor, ids.lilo);
  await editor.locator("input[name=link]").fill("https://youtu.be/abcdefghijk");
  let msg = await run(editor, "Salvar e bloquear ficha");
  assert.match(msg, /Use o link completo do YouTube/);
  note(
    t,
    "Link curto youtu.be e link com &t= são recusados; só https://www.youtube.com/watch?v=ID passa.",
  );
  await editor
    .locator("input[name=link]")
    .fill("https://www.youtube.com/watch?v=hpL2AVbPnxM");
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
  let editor2 = await openEditor(admin);
  await choose(editor2, ids.lilo);
  msg = await run(editor2, "Desbloquear ficha");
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
  const msg = await run(editor, "Reprocessar filme");
  S.failSave = false;
  assert.ok(msg.length > 0);
  if (/fetch|network/i.test(msg))
    note(
      t,
      `Queda de rede no painel mostra a mensagem do navegador em inglês: "${msg}".`,
    );
  S.failCatalog = true;
  const p = await page(browser);
  await mock(p, S);
  await p.goto(base);
  await p.locator("header").waitFor();
  await p.waitForTimeout(800);
  const cards = await p.locator("main img").count();
  assert.ok(cards > 0, "sem /api/catalog a vitrine usa a cópia da instalação");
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
    // Robôs: o Drive não deu nada e a fonte não achou; segue listado e toca.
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

test("remake no mesmo ID: Lilo de 108 min mistura TMDB 2025 com ficha editorial de 2002", async (t) => {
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
  assert.match(m.extra.director, /Chris Sanders/);
  note(
    t,
    "Se o arquivo 860dd8e1ff6c for a versão de 2025 (108 min), a ficha sai misturada: ano, sinopse e capa do remake com direção/elenco/fonte editoriais da animação de 2002. Nada sinaliza a divergência.",
  );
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

test("Cinemeta (sem TMDB_TOKEN): dados em inglês e trailer não verificado", async (t) => {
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
        genres: ["Animation", "Adventure"],
        runtime: "97 min",
        imdbRating: "7.2",
        trailers: [{ source: "3JNLwlcPBPI", type: "Trailer" }],
      },
    });
  });
  const { movie } = await api.details("tt2277860");
  assert.deepEqual(movie.genres, ["Animation", "Adventure"]);
  assert.equal(movie.extra.unverified, true);
  note(
    t,
    "Sem TMDB_TOKEN, gêneros e sinopse chegam em inglês (Cinemeta) e o título pt-BR do Drive não casa com o nome em inglês; filmes novos ficam pendentes ou com texto em inglês.",
  );
});

test("nenhuma chamada a produção", () => {
  assert.deepEqual(productionHits(blocked.browser), []);
  assert.deepEqual(productionHits(blocked.server), []);
});
