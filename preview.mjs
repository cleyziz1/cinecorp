import { chromium } from "playwright";
const b = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
const p = await b.newPage();
p.on("pageerror", (e) => console.log(e.message));
p.on("console", (e) => {
  if (e.type() === "error") console.log(e.text());
});
for (const [width, height] of [
  [1440, 950],
  [390, 844],
]) {
  await p.setViewportSize({ width, height });
  await p.goto("http://127.0.0.1:4173/");
  await p.waitForTimeout(1300);
  await p.screenshot({ path: width + ".jpg", quality: 85 });
}
await p.locator(".profile").click({ timeout: 2000 });
await p.waitForTimeout(900);
await p.screenshot({ path: "bot.jpg" });
await p.getByText("Criar conta", { exact: true }).click();
for (let i = 0; i < 4; i++) {
  await p.locator(".avatars button").nth(i).click();
  await p.waitForTimeout(430);
  await p.locator(".bot").screenshot({ path: "person" + i + ".jpg" });
}
await b.close();
