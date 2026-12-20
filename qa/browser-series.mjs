import assert from "node:assert/strict";
import { chromium } from "playwright";
import { preview } from "vite";

const server = await preview({configFile:false,preview:{host:"127.0.0.1"}});
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({channel:"chrome"});
try {
  const page = await browser.newPage({serviceWorkers:"block"});
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on("pageerror",e=>{ errors.push(e.message); console.error(e.stack); });
  const show = {
    id:"aaaaaaaaaaaa",title:"Horizonte",year:"2020",overview:"Coleção de teste.",seasons:[1,2],
    episodes:[1,2].map((season,i)=>({
      id: i ? "bbbbbbbbbbbb" : "cccccccccccc", seriesId:"aaaaaaaaaaaa", isSeries:true,
      season, episode:1,title:i ? "Reencontro" : "Partida",
      minutes:40,quality:1080,overview:i ? "Uma nova pista." : "O primeiro caso.",
    })),
  };
  let empty = true;
  await page.route("**/*",route=>{
    const url = route.request().url();
    if (!url.startsWith(base)) return route.abort();
    const path = new URL(url).pathname;
    if (!path.startsWith("/api/")) return route.continue();
    if (path === "/api/me") return route.fulfill({json:{user:null}});
    if (path === "/api/animes") return route.fulfill({json:{animes:[]}});
    if (path === "/api/series") return route.fulfill({json:{shows:empty?[]:[show],issues:[],checked:Date.now()}});
    return route.fulfill({json:[]});
  });
  await page.goto(base);
  await page.locator("nav").getByText("Séries",{exact:true}).click();
  await page.getByText("Sua coleção começa aqui").waitFor();
  assert.equal(await page.locator(".dsCard").count(),0);
  empty=false;
  await page.getByLabel("Atualizar séries").click();
  await page.locator(".dsCard").waitFor();
  await page.getByLabel("Buscar séries").fill("inexistente");
  await page.getByText("Nenhuma série encontrada com esses filtros.").waitFor();
  await page.getByLabel("Buscar séries").fill("horizonte");
  await page.locator(".dsCard").click();
  await page.getByRole("heading",{name:"Partida"}).waitFor();
  await page.getByLabel("Temporada",{exact:true}).selectOption("2");
  await page.getByText("Uma nova pista.").waitFor();
  assert.equal(await page.locator(".dsEpisode").count(),1);
  for(const width of [1440,390]) {
    await page.setViewportSize({width,height:844});
    assert.ok(await page.locator(".dsPage").evaluate(e=>e.scrollWidth <= e.clientWidth+1));
  }
  await page.locator(".dsEpisode").getByText("Assistir junto",{exact:true}).click();
  await page.locator("dialog input[type=password]").first().waitFor();
  assert.equal(await page.locator(".player").count(),0);
  assert.deepEqual(errors,[]);
  console.log("Séries no build: catálogo vazio, atualização, busca, temporada, sinopse, desktop, celular e login OK");
} finally {
  await browser.close();
  await server.close();
}
