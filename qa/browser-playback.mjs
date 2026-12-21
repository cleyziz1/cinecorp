// Two separate Chrome contexts, a generated video, and the real room state
// machine. No production accounts, media, WebSockets or cookies.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chromium } from "playwright";
import { createServer } from "vite";
import { createMkvSubtitleReader } from "../src/mkvSubs.js";
import { filmSession } from "../film-session.js";

const media = execFileSync("ffmpeg", [
  "-v", "error", "-f", "lavfi", "-i", "testsrc2=size=192x108:rate=12",
  "-f", "lavfi", "-i", "sine=frequency=440",
  "-f", "lavfi", "-i", "sine=frequency=880", "-t", "35",
  "-map", "0:v", "-map", "1:a", "-map", "2:a",
  "-metadata:s:a:0", "language=jpn", "-metadata:s:a:1", "language=por",
  "-disposition:a:0", "default", "-disposition:a:1", "0",
  "-c:v", "libx264", "-preset", "ultrafast", "-g", "12", "-c:a", "aac",
  "-movflags", "frag_keyframe+empty_moov+default_base_moof", "-f", "mp4", "pipe:1",
], { maxBuffer: 8 * 1024 * 1024 });

const mkv = execFileSync("ffmpeg", [
  "-v", "error", "-f", "lavfi", "-i", "color=size=96x64:duration=6",
  "-f", "srt", "-i", "pipe:0", "-c:v", "libx264", "-c:s", "srt",
  "-metadata:s:s:0", "language=por", "-f", "matroska", "pipe:1",
], { input: "1\n00:00:01,000 --> 00:00:05,000\nTexto em português\n\n" });
const reader = createMkvSubtitleReader("fixture", async (_, { headers }) => {
  const [, a, b] = /bytes=(\d+)-(\d+)/.exec(headers.Range);
  const end = Math.min(+b, mkv.length - 1);
  return new Response(mkv.subarray(+a, end + 1), {
    status: 206,
    headers: { "Content-Range": "bytes " + a + "-" + end + "/" + mkv.length },
  });
});
assert.equal((await reader.init())?.code, "PT");
await reader.loadAround(2, 6);
assert.equal(reader.cueAt(2), "Texto em português");
reader.dispose();
console.log("Legenda MKV gerada pelo FFmpeg OK");

const server = await createServer({
  configFile: false,
  server: { host: "127.0.0.1", hmr: false },
  optimizeDeps: { entries: ["qa/playback-fixture.jsx"] },
});
const peers = [];
const room = filmSession(peers, (p) => p.state, (p, s) => (p.state = s), (target) => {
  peers.splice(peers.indexOf(target), 1);
  peers.unshift(target);
  // Só o papel muda. A contagem e a sessão não podem forçar o redesenho.
  for (const p of peers) p.send(JSON.stringify({ host: p === target, count: peers.length }));
});
const errors = [];
let browser;
try {
  await server.listen();
  const base = server.resolvedUrls.local[0];
  browser = await chromium.launch({
    channel: "chrome",
    args: ["--autoplay-policy=no-user-gesture-required"],
  });
  async function join() {
    const page = await browser.newPage();
    page.setDefaultTimeout(15000);
    page.on("pageerror", (error) => {
      errors.push(error.message);
      console.error(error.stack);
    });
    await page.route("**/*", async (route) => {
      const req = route.request();
      if (!req.url().startsWith(base)) return route.abort();
      const path = new URL(req.url()).pathname;
      if (path === "/")
        return route.fulfill({
          contentType: "text/html",
          body: '<div id="root"></div><script type="module" src="/qa/playback-fixture.jsx"></script>',
        });
      if (!path.startsWith("/api/")) return route.continue();
      if (path.endsWith("/subtitles")) return route.fulfill({ json: [] });
      if (path !== "/api/play/aaaaaaaaaaaa") return route.fulfill({ status: 404 });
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
    });
    await page.routeWebSocket("**/api/room/**", (socket) => {
      const peer = {
        state: { memberId: String(peers.length) },
        send: (s) => socket.send(s),
        close: (code) => socket.close({ code }),
      };
      peers.push(peer);
      socket.onMessage((raw) => {
        const msg = JSON.parse(raw);
        if (msg.action) room.update(peer, msg.action);
        else if (Number.isFinite(msg.filmPing)) room.ping(peer, msg);
        else room.playback(peer, msg);
      });
      for (const p of peers)
        p.send(JSON.stringify({
          host: p === peers[0], count: peers.length, session: room.snapshot(),
        }));
    });
    await page.goto(base);
    await page.waitForFunction(() => document.querySelector("video")?.readyState >= 3);
    return page;
  }
  const host = await join();
  const guest = await join();
  await host.getByLabel("Tocar", { exact: true }).click();
  for (const page of [host, guest])
    await page.waitForFunction(() => document.querySelector("video").currentTime > 0.5);
  assert.equal(peers[0].state.clock.paused, false);
  // The second AAC track is an 880 Hz tone. Verify actual decoded PCM.
  const checkDub = async () => {
    await host.waitForFunction(() => {
      const v = document.querySelector("video");
      return v.cineDecoded && v.muted && v.cineGain?.context.state === "running";
    });
    const frequency = await host.evaluate(async () => {
      const gain = document.querySelector("video").cineGain;
      const analyser = gain.context.createAnalyser();
      gain.connect(analyser);
      const bins = new Uint8Array(analyser.frequencyBinCount);
      try {
        for (let i = 0; i < 25; i++) {
          await new Promise((resolve) => setTimeout(resolve, 80));
          analyser.getByteFrequencyData(bins);
          const peak = Math.max(...bins);
          if (peak > 100)
            return bins.indexOf(peak) * gain.context.sampleRate / analyser.fftSize;
        }
        return 0;
      } finally {
        gain.disconnect(analyser);
      }
    });
    assert.ok(Math.abs(frequency - 880) < 35, "Frequência medida " + frequency);
    console.log("PCM da segunda faixa AAC", frequency);
  };
  await checkDub();
  await host.getByRole("button", { name: "JP", exact: true }).click();
  await host.waitForFunction(() => {
    const v = document.querySelector("video");
    return !v.muted && !v.cineGain;
  });
  await host.getByRole("button", { name: "PT", exact: true }).click();
  await checkDub();
  await host.keyboard.press("ArrowRight");
  for (const page of [host, guest])
    await page.waitForFunction(() => {
      const v = document.querySelector("video");
      return v.currentTime > 10 && !v.paused;
    });
  await checkDub();
  await host.getByLabel("Pausar", { exact: true }).click();
  await guest.waitForFunction(() => document.querySelector("video").paused);
  const positions = await Promise.all([host, guest].map((page) =>
    page.locator("video").evaluate((v) => v.currentTime),
  ));
  assert.ok(Math.abs(positions[0] - positions[1]) < 0.25, JSON.stringify(positions));
  console.log("Play, avanço e pausa em duas janelas", positions);
  await host.keyboard.press("Control+Shift+d");
  await host.getByLabel("Diagnóstico da reprodução").waitFor();
  await host.keyboard.press("Control+Shift+d");
  await host.keyboard.press("c");
  await host.locator('input[type="file"]').setInputFiles({
    name: "pt.srt", mimeType: "text/plain",
    buffer: Buffer.from("1\n00:00:00,000 --> 00:00:34,000\nLegenda única\n"),
  });
  await host.locator(".subtitleLine").waitFor();
  assert.equal(await host.locator(".subtitleLine").count(), 1);
  await host.getByLabel("Desativar legendas", { exact: true }).first().click();
  await host.locator(".subtitleLine").waitFor({ state: "detached" });
  assert.equal(await guest.getByLabel("Escolher episódio").count(), 0);
  assert.equal(await host.getByLabel("Escolher episódio").count(), 0);
  await host.getByText(/Controle/).waitFor();
  await guest.getByText(/Espectador/).waitFor();
  const former = peers[0];
  const newHost = peers[1];
  assert.equal(
    room.update(former, { kind: "transfer", value: newHost.state.memberId }),
    true,
  );
  await host.getByText(/Espectador/).waitFor();
  await guest.getByText(/Controle/).waitFor();
  assert.equal(
    room.update(former, { kind: "episode", value: "bbbbbbbbbbbb" }),
    false,
  );
  assert.equal(
    room.update(newHost, { kind: "episode", value: "bbbbbbbbbbbb" }),
    true,
  );
  for (const page of [host, guest])
    await page.waitForFunction(() => window.destination?.id === "bbbbbbbbbbbb");
  assert.deepEqual(
    await host.evaluate(() => window.destination),
    await guest.evaluate(() => window.destination),
  );
  await newHost.close(4004);
  await guest.getByText(/Controle/).waitFor({ state: "detached" });
  assert.deepEqual(errors, []);
  console.log(
    "Diagnóstico, SRT, CC, transferência de controle, troca de episódio e desconexão OK",
  );
} finally {
  await browser?.close();
  await server.close();
}
