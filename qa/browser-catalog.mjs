// Exercita somente o build local, sem acesso ao Drive ou a endpoints externos.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { preview } from "vite";
const server = await preview({
  configFile: false,
  preview: { host: "127.0.0.1" },
});
const base = server.resolvedUrls.local[0];
let browser;
try {
  browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage({
    serviceWorkers: "block",
    viewport: { width: 390, height: 844 },
  });
  page.setDefaultTimeout(6500);
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  let calls = 0,
    updated = false,
    unavailable = false;
  const item = (id, title) => ({
    id,
    title,
    year: "2021",
    seasons: [1],
    episodes: [
      {
        id: id.replace(/^./, "f"),
        season: 1,
        episode: 1,
        title: "Capítulo 1",
        minutes: 21,
      },
    ],
  });
  const anime = item("aaaaaaaaaaaa", "Chainsaw Man"),
    series = item("bbbbbbbbbbbb", "Loki");
  series.episodes[0].isSeries = true;
  series.episodes[0].seriesId = series.id;
  const user = {
    id: "offline",
    name: "Test",
    avatar: 0,
    preferences: { volume: 75 },
    library: [series, anime].map((s, i) => ({
      movie: s.episodes[0].id,
      position: 40,
      duration: 150,
      stamp: 42 + i,
    })),
  };
  const films = [
    {
      id: "dddddddddddd",
      title: "Horizonte azul",
      genres: ["Drama"],
      year: "2024",
      minutes: 90,
      rating: "7.1",
    },
  ];
  await page.route("**/*", (route) => {
    const url = route.request().url();
    if (!url.startsWith(base)) return route.abort();
    const path = new URL(url).pathname;
    if (!path.startsWith("/api/")) return route.continue();
    const send = (json) => route.fulfill({ json });
    if (path === "/api/me") return send({ user });
    if (path === "/api/catalog")
      return unavailable ? route.fulfill({ status: 503 }) : send(films);
    if (path === "/api/animes") {
      calls++;
      return send({ animes: [anime], checked: Date.now() });
    }
    if (path === "/api/series")
      return send({
        shows: [
          {
            id: "eeeeeeeeeeee",
            title: "Série em preparo",
            seasons: [],
            episodes: [],
          },
          updated
            ? {
                ...series,
                episodes: [
                  ...series.episodes,
                  { ...series.episodes[0], id: "cccccccccccc", episode: 2 },
                ],
              }
            : series,
        ],
        checked: Date.now(),
      });
    return send([]);
  });
  await page.goto(base);
  const nav = (name) =>
    page.locator("nav").getByRole("button", { name, exact: true }).click();
  const search = async (title) => {
    await page.getByLabel("Pesquisar", { exact: true }).click();
    await page.getByLabel("Buscar no catálogo").fill(title);
  };
  await page.locator(".resumeEpisode").first().waitFor();
  await page.waitForFunction(
    () => document.querySelectorAll(".resumeEpisode").length === 2,
  );
  await nav("Filmes");
  await page
    .getByRole("button", { name: "Horizonte azul", exact: true })
    .waitFor();
  const top = await page
    .locator("article")
    .first()
    .evaluate((el) => el.getBoundingClientRect().top);
  console.log("Primeira capa a", top, "px em 390x844");
  assert.ok(top < 400);
  assert.equal(await page.locator(".refine").isVisible(), false);
  await page.getByRole("button", { name: "Filtros e ordenação" }).click();
  await page.locator(".refine").waitFor();
  await search("Chainsaw Man");
  await page
    .locator(".matchList button")
    .filter({ hasText: "Chainsaw Man" })
    .click();
  await page.getByRole("heading", { name: "Chainsaw Man" }).waitFor();
  assert.equal(calls, 1);
  await search("Loki");
  await page.locator(".matchList button").filter({ hasText: "Loki" }).waitFor();
  assert.equal(await page.getByText(/Nenhum (filme|resultado)/).count(), 0);
  await page.locator(".matchList button").filter({ hasText: "Loki" }).click();
  await page.getByRole("heading", { name: "Loki" }).waitFor();
  await page.getByText("Todas as séries").click();
  await page.locator(".dsCard").filter({ hasText: "Série em preparo" }).click();
  await page
    .getByText("Nenhum episódio disponível nesta temporada ainda.")
    .waitFor();
  assert.equal(await page.locator(".dsMain").count(), 0);
  await page.getByText("Todas as séries").click();
  updated = true;
  await page.getByLabel("Atualizar séries").click();
  await page.getByText("+1 episódio", { exact: true }).waitFor();
  await page.locator(".dsCard").filter({ hasText: "Loki" }).click();
  await page.getByText("Todas as séries").click();
  assert.equal(await page.locator(".episodeNews").count(), 0);
  unavailable = true;
  await page.reload();
  await nav("Filmes");
  await page
    .getByRole("button", { name: "Horizonte azul", exact: true })
    .waitFor();
  for (const width of [320, 390, 760, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      "overflow " + width,
    );
    assert.ok(
      await page
        .locator("nav")
        .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      "nav " + width,
    );
  }
  await page.getByLabel("Pesquisar", { exact: true }).click();
  await page.getByLabel("Buscar no catálogo").fill("inexistentezx");
  await page.getByText("Nenhum resultado encontrado.").waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Retomada, busca universal, filtros, episódios novos, cache e larguras OK",
  );
} finally {
  await browser?.close();
  await server.close();
}
