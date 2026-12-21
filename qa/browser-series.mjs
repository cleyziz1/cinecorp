import assert from "node:assert/strict";
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { preview } from "vite";

const media = execFileSync("ffmpeg", [
  "-v", "error", "-f", "lavfi", "-i", "color=c=teal:size=192x108:rate=12",
  "-f", "lavfi", "-i", "sine=frequency=440", "-t", "35",
  "-metadata:s:a:0", "language=por",
  "-c:v", "libx264", "-preset", "ultrafast", "-g", "12", "-c:a", "aac",
  "-movflags", "frag_keyframe+empty_moov+default_base_moof", "-f", "mp4", "pipe:1",
]);
const server = await preview({configFile:false,preview:{host:"127.0.0.1"}});
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({channel:"chrome",args:["--autoplay-policy=no-user-gesture-required"]});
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
  let user = null;
  await page.route("**/*",route=>{
    const url = route.request().url();
    if (!url.startsWith(base)) return route.abort();
    const path = new URL(url).pathname;
    if (!path.startsWith("/api/")) return route.continue();
    if (path === "/api/me" || path === "/api/save") return route.fulfill({json:{user}});
    if (path.endsWith("/plan")) return route.fulfill({json:{status:"native"}});
    if (/^\/api\/play\/(bbbbbbbbbbbb|cccccccccccc)$/.test(path)) {
      const req = route.request();
      const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers().range || "");
      const start = Number(range?.[1] || 0);
      const end = Math.min(Number(range?.[2] || media.length - 1), media.length - 1);
      if (start > end) return route.fulfill({ status: 416 });
      return route.fulfill({
        status: range ? 206 : 200,
        contentType: "video/mp4",
        headers: {
          "Accept-Ranges": "bytes",
          ...(range ? { "Content-Range": "bytes " + start + "-" + end + "/" + media.length } : {}),
        },
        body: media.subarray(start, end + 1),
      });
    }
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
  await page.getByRole("button",{name:"Assistir · T2 · E01",exact:true}).waitFor();
  assert.equal(await page.locator(".dsEpisode").count(),1);
  for(const width of [1440,390]) {
    await page.setViewportSize({width,height:844});
    assert.ok(await page.locator(".dsPage").evaluate(e=>e.scrollWidth <= e.clientWidth+1));
  }
  await page.locator(".dsEpisode").getByText("Assistir junto",{exact:true}).click();
  await page.locator("dialog input[type=password]").first().waitFor();
  assert.equal(await page.locator(".player").count(),0);
  user = {
    id: "test-user", name: "Teste", avatar: 0,
    preferences: {volume: 75, quality: 0, speed: 1},
    library: [{movie: "bbbbbbbbbbbb", position: 8, duration: 35, stamp: 1}],
  };
  await page.setViewportSize({width:1360,height:800});
  await page.reload({waitUntil:"domcontentloaded"});
  await page.locator("nav").getByText("Séries",{exact:true}).click();
  await page.locator(".dsCard").click();
  assert.equal(await page.getByLabel("Temporada",{exact:true}).inputValue(), "2");
  await page.getByText("Favoritar",{exact:true}).click();
  await page.getByText("Favorita",{exact:true}).waitFor();
  await page.locator(".dsMain").click();
  await page.waitForFunction(() => {
    const v = document.querySelector(".player video");
    return v?.currentSrc.endsWith("bbbbbbbbbbbb") && v.currentTime >= 8 && !v.paused;
  });
  await page.getByLabel("Escolher episódio").selectOption("cccccccccccc");
  await page.waitForFunction(() => {
    const v = document.querySelector(".player video");
    return v?.currentSrc.endsWith("cccccccccccc") && v.readyState >= 3;
  });
  await page.locator(".player").getByLabel("Voltar",{exact:true}).click();
  await page.getByLabel("Temporada",{exact:true}).selectOption("2");
  await page.locator(".dsEpisode").getByText("Assistir junto",{exact:true}).click();
  assert.match(await page.getByLabel("Convite",{exact:true}).inputValue(), /#bbbbbbbbbbbb\/[a-f0-9-]{36}$/);
  console.log("Perfil simulado: favorito, retomada aos 8 s, troca de temporada e convite da série OK");
  assert.deepEqual(errors,[]);
  console.log("Séries no build: catálogo vazio, atualização, busca, temporada, sinopse, desktop, celular e login OK");
} finally {
  await browser.close();
  await server.close();
}
