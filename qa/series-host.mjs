// Monta SeriesPage, InstallPage e Animes fora do main.jsx, com dados de teste.
// O HTML é servido na origem do servidor isolado para as salas funcionarem.
import fs from "node:fs";
import path from "node:path";
import { build } from "vite";
import { page, root, video, out } from "./harness.mjs";

const ID = "\0series-host";
const entry = `
import React, { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/manrope";
import "@fontsource/barlow-condensed/800.css";
import "/src/style.css";
import Animes from "/src/Animes.jsx";
import SeriesPage from "/src/series/SeriesPage.jsx";
import InstallPage from "/src/install/InstallPage.jsx";
const views = { series: SeriesPage, install: InstallPage, animes: Animes };
function Host() {
  const params = new URLSearchParams(location.search);
  const [props, set] = useState(() => ({
    profileId: params.get("profile") || "guest",
    query: params.get("query") || "",
    initialQuery: params.get("query") || "",
    markSource: window.qaMarks,
  }));
  useEffect(() => {
    window.setProps = (next) => set((old) => ({ ...old, ...next }));
  }, []);
  const View = views[params.get("view")];
  return <View {...props} onClose={() => (window.wentBack = true)} />;
}
createRoot(document.getElementById("root")).render(<Host />);
`;
let files;
async function bundle() {
  if (files) return files;
  const result = await build({
    root,
    configFile: false,
    logLevel: "silent",
    publicDir: false,
    base: "/series-host/",
    plugins: [
      {
        name: "series-host",
        resolveId: (id) => (id === "series-host.jsx" ? ID + ".jsx" : null),
        load: (id) => (id === ID + ".jsx" ? entry : null),
      },
    ],
    build: { write: false, rollupOptions: { input: "series-host.jsx" } },
  });
  files = new Map(
    result.output.map((f) => [
      "/series-host/" + f.fileName,
      f.type === "chunk" ? f.code : f.source,
    ]),
  );
  const main = result.output.find((f) => f.isEntry).fileName;
  const styles = result.output
    .filter((f) => f.fileName.endsWith(".css"))
    .map((f) => `<link rel="stylesheet" href="/series-host/${f.fileName}">`);
  files.set(
    "/series-host/",
    `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="manifest" href="/manifest.webmanifest">${styles.join("")}<body style="margin:0;background:#09090b"><div id="root"></div><script type="module" src="/series-host/${main}"></script></html>`,
  );
  return files;
}
const types = {
  ".js": "text/javascript",
  ".css": "text/css",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
};

// Player do YouTube simulado com o mesmo registro YT.get da API oficial.
const youtube = `(() => {
  const all = new Map(); let n = 0;
  class Player {
    constructor(frame, { events }) {
      frame.id ||= "qa" + ++n; all.set(frame.id, this);
      this.frame = frame; this.t = 0; this.state = 1; this.events = events;
      setInterval(() => { if (this.state === 1) { this.t += 0.1; if (this.t >= 60) { this.t = 60; this.set(0); } } }, 100);
      setTimeout(() => events.onReady({ target: this }));
    }
    set(s) { this.state = s; this.events.onStateChange({ data: s }); }
    getCurrentTime() { return this.t; } getDuration() { return 60; }
    getPlayerState() { return this.state; } getPlaybackRate() { return 1; }
    setVolume(v) { this.volume = v; } unMute() { this.muted = false; }
    setPlaybackRate() {} seekTo(t) { this.t = t; if (!this.state) this.set(1); }
    playVideo() { this.set(1); } pauseVideo() { this.set(2); }
  }
  window.YT = { Player, get: (id) => all.get(id) };
  window.onYouTubeIframeAPIReady();
})()`;

export const media = { down: false };
// Mídia sintética no lugar do Wikimedia e do YouTube. Nada sai da máquina.
export async function fixtures(p) {
  const bytes = fs.readFileSync(video);
  await p.route("https://upload.wikimedia.org/**", (route) => {
    if (media.down) return route.abort();
    const range = /bytes=(\d+)-(\d*)/.exec(route.request().headers().range);
    const start = range ? +range[1] : 0;
    const end = range?.[2] ? +range[2] : bytes.length - 1;
    return route.fulfill({
      status: range ? 206 : 200,
      headers: {
        "content-type": "video/webm",
        "accept-ranges": "bytes",
        ...(range && {
          "content-range": `bytes ${start}-${end}/${bytes.length}`,
        }),
      },
      body: bytes.subarray(start, end + 1),
    });
  });
  const picture = (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#3a241d"/><circle cx="160" cy="90" r="46" fill="#ff582d"/></svg>`,
    });
  await p.route("https://thumb.wikimedia.org/**", picture);
  await p.route("https://i.ytimg.com/**", picture);
  await p.route("https://www.youtube.com/iframe_api", (r) =>
    r.fulfill({ contentType: "text/javascript", body: youtube }),
  );
  await p.route("https://www.youtube-nocookie.com/**", (r) =>
    r.fulfill({ contentType: "text/html", body: "<p>YouTube de teste</p>" }),
  );
}
export async function host(browser, base, query, options = {}) {
  const built = await bundle();
  const p = options.page || (await page(browser, options.viewport));
  if (!options.page) {
    // Um HTML interceptado não tem endereço de rede. Sem esta permissão o Chrome
    // recusa o WebSocket do próprio servidor de teste em 127.0.0.1.
    await p.context().grantPermissions(["local-network-access"]);
    await fixtures(p);
    await p.route("**/series-host/**", (route) => {
      const { pathname } = new URL(route.request().url());
      const body = built.get(pathname);
      if (body === undefined) return route.fulfill({ status: 404 });
      return route.fulfill({
        contentType: types[path.extname(pathname)] || "text/html",
        body: typeof body === "string" ? body : Buffer.from(body),
      });
    });
    if (options.init) await p.addInitScript(options.init);
  }
  await p.goto(base + "/series-host/?" + new URLSearchParams(query));
  await p.locator("main").waitFor();
  return p;
}
export async function capture(p, name, fullPage = false) {
  fs.mkdirSync(out, { recursive: true });
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: path.join(out, name + ".png"), fullPage });
}
export const fits = (p) =>
  p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
