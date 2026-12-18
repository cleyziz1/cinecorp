import { chromium } from "playwright";
import { createApp } from "./server.mjs";
import assert from "node:assert/strict";
const app = await createApp(":memory:");
const base = process.argv.includes("--production")
  ? "https://cinecorpomp.vercel.app"
  : process.argv.includes("--edge")
    ? "http://127.0.0.1:5197"
    : await app.listen({ host: "127.0.0.1", port: 0 });
const browser = await chromium.launch({ channel: "chrome" });
try {
  const context = await browser.newContext();
  const mockYoutube = (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `
 window.YT={Player:class {
 constructor(node,options){
 this.id=options.videoId;this.time=100;this.started=Date.now();this.state=-1;this.seeks=0;this.events=options.events;window.liveTest=this;
 setTimeout(()=>this.events.onReady(),10)
 }
 setVolume(v){this.volume=v} unMute(){this.muted=false} mute(){this.muted=true} destroy(){}
 getCurrentTime(){return this.time+(this.state===1?(Date.now()-this.started)/1000:0)}
 getPlayerState(){return this.state}
 playVideo(){this.time=this.getCurrentTime();this.started=Date.now();this.state=1;this.events.onStateChange()}
 pauseVideo(){this.time=this.getCurrentTime();this.state=2;this.events.onStateChange()}
 seekTo(t){this.time=t;this.started=Date.now();this.seeks++}
 }};
 window.onYouTubeIframeAPIReady();
 `,
    });
  await context.route("https://www.youtube.com/iframe_api", mockYoutube);
  const page = await context.newPage();
  context.setDefaultTimeout(9000);
  await page.goto(base);
  await page.getByRole("button", { name: "Lives", exact: true }).click();
  for (const width of [1280, 768, 320, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await page.evaluate(() => document.fonts.ready);
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "largura " + width,
    );
    if ([1280, 390].includes(width))
      await page.screenshot({ path: "lives-" + width + ".jpg", quality: 88 });
  }
  for (const domain of ["player.kick.com", "player.twitch.tv"]) {
    await context.route("https://" + domain + "/**", (route) =>
      route.fulfill({ contentType: "text/html", body: "player" }),
    );
  }
  const field = page.getByRole("textbox", { name: "Link da live ou do vídeo" });
  const watch = page.getByRole("button", { name: "Assistir", exact: true });
  for (const [url, expected] of [
    ["https://kick.com/cine-test", "player.kick.com"],
    ["https://www.twitch.tv/gaules", "player.twitch.tv"],
    ["https://twitch.tv/videos/123", "player.twitch.tv"],
  ]) {
    await field.fill(url);
    await watch.click();
    if (expected === "player.twitch.tv") {
      await page.getByText(/Gire o celular/).waitFor();
      await page.setViewportSize({ width: 768, height: 600 });
    }
    const frame = page.locator(".liveScreen iframe");
    const src = await frame.getAttribute("src");
    assert.equal(new URL(src).hostname, expected);
    const popup = context.waitForEvent("page");
    await page.getByText("Abrir segunda aba").click();
    const copy = await popup;
    assert.equal(
      await copy.locator(".liveScreen iframe").getAttribute("src"),
      src,
    );
    await copy.close();
    await page.locator(".liveTools button").first().click();
    await page.setViewportSize({ width: 390, height: 800 });
  }
  await field.fill("https://youtube.com/live/M7lc1UVf-VE");
  await watch.click();
  await page.getByText("Aba principal", { exact: true }).waitFor();
  const opened = context.waitForEvent("page");
  await page.getByText("Abrir segunda aba").click();
  let other = await opened;
  await other.getByText("Em sincronia", { exact: true }).waitFor();
  const initial = await other.evaluate(() => window.liveTest.seeks);
  await other.evaluate(() => (window.liveTest.time -= 6));
  await other.waitForFunction((n) => window.liveTest.seeks === n + 1, initial);
  await other.getByText("Em sincronia", { exact: true }).waitFor();
  await page.waitForTimeout(6500);
  assert.equal(await other.evaluate(() => window.liveTest.seeks), initial + 1);
  assert.equal(await page.evaluate(() => window.liveTest.seeks), 0);
  await page.evaluate(() => window.liveTest.pauseVideo());
  await other.waitForFunction(() => window.liveTest.state === 2);
  await page.evaluate(() => window.liveTest.playVideo());
  await other.waitForFunction(() => window.liveTest.state === 1);
  await page.close();
  await other.getByText("Aba principal", { exact: true }).waitFor();
  if (!process.argv.includes("--production")) {
    await other.setViewportSize({ width: 1280, height: 820 });
    const viewer = await browser.newPage({
      viewport: { width: 390, height: 844 },
    });
    viewer.setDefaultTimeout(9000);
    await viewer.route("https://www.youtube.com/iframe_api", mockYoutube);
    await viewer.goto(base + "/#live/");
    await viewer.getByText("Lives e vídeos").waitFor();
    assert.equal(await viewer.locator(".roomBanner").count(), 0);
    const add = async (url) => {
      await other.getByLabel("Link para adicionar à fila").fill(url);
      await other.getByLabel("Adicionar à fila", { exact: true }).click();
    };
    await other.evaluate(() => {
      window.first = window.liveTest;
      window.first.time += 45;
    });
    await add("https://kick.com/gaules");
    await add("https://youtu.be/aqz-KE-bpKQ");
    await add("https://www.twitch.tv/gaules");
    await other.getByLabel("Subir item 2").click();
    await other.getByLabel("Descer item 2").click();
    await add("https://kick.com/gaules");
    await other.getByText("Este item já está na fila.").waitFor();
    assert.equal(await other.locator(".liveQueue li").count(), 3);
    assert.ok(await other.evaluate(() => window.first === window.liveTest));
    await other.getByText("Abrir sala pública").click();
    await viewer.locator(".roomBanner").waitFor();
    await viewer.screenshot({ path: "lobby.jpg" });
    await viewer.locator(".roomBanner button").click();
    await viewer.getByText("Em sincronia", { exact: true }).waitFor();
    for (const client of [other, viewer]) {
      assert.deepEqual(
        await client.evaluate(() => [
          window.liveTest.volume,
          window.liveTest.muted,
        ]),
        [50, false],
      );
    }
    const times = await Promise.all(
      [viewer, other].map((p) =>
        p.evaluate(() => window.liveTest.getCurrentTime()),
      ),
    );
    assert.ok(Math.abs(times[0] - times[1]) < 1, JSON.stringify(times));
    assert.equal(await viewer.locator(".liveQueue input").count(), 0);
    await other.close();
    await viewer.getByText("Reconectando o anfitrião…").waitFor();
    const outsider = await browser.newPage();
    await outsider.goto(base + "/#live/");
    await outsider.locator(".roomBanner button:disabled").waitFor();
    assert.equal(
      await outsider.getByText("Reconectar como anfitrião").count(),
      0,
    );
    await outsider.close();
    other = await context.newPage();
    await other.goto(base + "/#live/");
    await other.getByText("Reconectar como anfitrião").click();
    await other.getByText("Encerrar sala").waitFor();
    await viewer.getByText("O anfitrião controla a fila.").waitFor();
    assert.equal(await other.locator(".liveQueue li").count(), 3);
    await other.getByLabel("Link para adicionar à fila").fill("");
    await other.screenshot({ path: "queue.jpg" });
    await other.getByLabel("Remover item 3").click();
    await viewer.waitForFunction(
      () => document.querySelectorAll(".liveQueue li").length === 2,
    );
    await other.evaluate(() => window.liveTest.pauseVideo());
    await viewer.waitForFunction(() => window.liveTest.state === 2);
    await other.evaluate(() =>
      window.liveTest.events.onStateChange({ data: 0 }),
    );
    for (const p of [other, viewer])
      await p.waitForFunction(() => window.liveTest.id === "aqz-KE-bpKQ");
    await other.getByText("Próximo", { exact: true }).click();

    await viewer.getByText(/Gire o celular/).waitFor();
    assert.equal(await viewer.locator(".liveQueue li").count(), 0);
    await other.getByText("Encerrar sala").click();
    await viewer.getByText("Lives e vídeos").waitFor();
    assert.equal(await viewer.locator(".roomBanner").count(), 0);
    await viewer.close();
    console.log(
      "Fila, entrada sem convite, posição, pausa, avanço e encerramento OK",
      times,
    );
  }
  console.log(
    "OK",
    base,
    "duas abas, atraso de 6 s, sem repetição, pausa, retomada e troca de controle",
  );
} finally {
  await browser.close();
  await app.close();
}
