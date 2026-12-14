import { chromium } from "playwright";
import { createApp } from "./server.mjs";
import assert from "node:assert/strict";
const app = await createApp(":memory:");
const base = process.argv.includes("--production")
  ? "https://cinecorpomp.vercel.app"
  : await app.listen({ host: "127.0.0.1", port: 0 });
const browser = await chromium.launch({ channel: "chrome" });
try {
  const context = await browser.newContext();
  await context.route("https://www.youtube.com/iframe_api", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `
 window.YT={Player:class {
 constructor(node,options){
 this.time=100;this.started=Date.now();this.state=-1;this.seeks=0;this.events=options.events;window.liveTest=this;
 setTimeout(()=>this.events.onReady(),10)
 }
 mute(){} destroy(){}
 getCurrentTime(){return this.time+(this.state===1?(Date.now()-this.started)/1000:0)}
 getPlayerState(){return this.state}
 playVideo(){this.time=this.getCurrentTime();this.started=Date.now();this.state=1;this.events.onStateChange()}
 pauseVideo(){this.time=this.getCurrentTime();this.state=2;this.events.onStateChange()}
 seekTo(t){this.time=t;this.started=Date.now();this.seeks++}
 }};
 window.onYouTubeIframeAPIReady();
 `,
    }),
  );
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
  await page
    .getByRole("textbox", { name: "Link da live do YouTube" })
    .fill("https://youtube.com/live/M7lc1UVf-VE");
  await page.getByText("Abrir live").click();
  await page.getByText("Aba principal", { exact: true }).waitFor();
  const opened = context.waitForEvent("page");
  await page.getByText("Abrir segunda aba").click();
  const other = await opened;
  await other.getByText("Em sincronia").waitFor();
  const initial = await other.evaluate(() => window.liveTest.seeks);
  await other.evaluate(() => (window.liveTest.time -= 6));
  await other.waitForFunction((n) => window.liveTest.seeks === n + 1, initial);
  await other.getByText("Em sincronia").waitFor();
  await page.waitForTimeout(6500);
  assert.equal(await other.evaluate(() => window.liveTest.seeks), initial + 1);
  assert.equal(await page.evaluate(() => window.liveTest.seeks), 0);
  await page.evaluate(() => window.liveTest.pauseVideo());
  await other.waitForFunction(() => window.liveTest.state === 2);
  await page.evaluate(() => window.liveTest.playVideo());
  await other.waitForFunction(() => window.liveTest.state === 1);
  await page.close();
  await other.getByText("Aba principal", { exact: true }).waitFor();
  console.log(
    "OK",
    base,
    "duas abas, atraso de 6 s, sem repetição, pausa, retomada e troca de controle",
  );
} finally {
  await browser.close();
  await app.close();
}
