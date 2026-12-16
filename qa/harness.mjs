// Ambiente isolado para os testes de desktop do CineCorp.
// - Servidor Fastify com SQLite em memória, sem disco e sem cine.sqlite.
// - Fonte de catálogo e mídia simulada: nenhuma chamada sai da máquina.
// - Qualquer tentativa de alcançar produção é bloqueada e registrada.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { pathToFileURL, fileURLToPath } from "node:url";
import { chromium } from "playwright";

const here = path.dirname(fileURLToPath(import.meta.url));
export const root = path.resolve(process.env.QA_ROOT || path.join(here, ".."));
export const out = path.join(here, "out");

// Hosts de produção do CineCorp e da origem de mídia (Cine Pompeia).
export const production = [
  "cinecorp.cz-santosf.workers.dev",
  "cinecorpomp.vercel.app",
  "cine-pomp.cz-santosf.workers.dev",
];
const loopback = (host) => ["127.0.0.1", "localhost", "[::1]"].includes(host);
// browser/server: tentativas reais bloqueadas; simulated: atendidas pela fonte simulada.
export const blocked = { browser: [], server: [], simulated: [] };

// Bloqueia o fetch global do processo (o servidor usa fetch direto para AVI).
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (!loopback(url.hostname)) {
    blocked.server.push(url.href);
    throw Error("QA offline: " + url.hostname);
  }
  return realFetch(input, init);
};

// Vídeo de teste gerado localmente (40 s, VP8/Opus).
function fixtureVideo() {
  const file = path.join(os.tmpdir(), "cinecorp-qa-40s.webm");
  if (fs.existsSync(file)) return file;
  try {
    execFileSync(
      "ffmpeg",
      [
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-f",
        "lavfi",
        "-i",
        "testsrc=size=640x360:rate=24",
        "-f",
        "lavfi",
        "-i",
        "sine=frequency=440",
        "-t",
        "40",
        "-c:v",
        "libvpx",
        "-b:v",
        "300k",
        "-c:a",
        "libopus",
        file,
      ],
      { stdio: "ignore" },
    );
    return file;
  } catch {
    return null;
  }
}
export const video = fixtureVideo();

// Fonte simulada injetada em createApp(path, source).
const source = {
  async fetch(input, init = {}) {
    const url = new URL(input);
    const m = /^\/api\/videos\/([\w-]{10,128})\/(diagnostics|stream)$/.exec(
      url.pathname,
    );
    if (url.hostname === "cine-pomp.cz-santosf.workers.dev" && m) {
      if (m[2] === "diagnostics")
        return Response.json({
          fileId: m[1],
          audioTracks: [{ language: "por" }],
          portugueseStatus: "native",
        });
      if (!video) return new Response(null, { status: 404 });
      const bytes = fs.readFileSync(video);
      const range = /bytes=(\d+)-(\d*)/.exec(
        new Headers(init.headers).get("range") || "",
      );
      if (!range)
        return new Response(bytes, {
          headers: {
            "content-type": "video/webm",
            "content-length": String(bytes.length),
            "accept-ranges": "bytes",
          },
        });
      const start = +range[1],
        end = range[2] ? +range[2] : bytes.length - 1;
      return new Response(bytes.subarray(start, end + 1), {
        status: 206,
        headers: {
          "content-type": "video/webm",
          "content-length": String(end - start + 1),
          "content-range": `bytes ${start}-${end}/${bytes.length}`,
          "accept-ranges": "bytes",
        },
      });
    }
    // Catálogo remoto, grade de cenas e o restante: indisponível no QA.
    // O servidor cai na cópia da instalação (src/films.json).
    blocked.simulated.push(url.href);
    throw Error("QA offline");
  },
};

export async function startServer() {
  // streams.json é gerado (ignorado pelo Git). Sem ele o servidor não sobe.
  const streams = path.join(root, "streams.json");
  if (!fs.existsSync(streams)) {
    const films = JSON.parse(
      fs.readFileSync(path.join(root, "src/films.json"), "utf8"),
    );
    fs.writeFileSync(
      streams,
      JSON.stringify(
        Object.fromEntries(
          films.map((f) => [f.id, "/api/videos/qa" + f.id + "fixture/stream"]),
        ),
      ),
    );
    console.log("# QA: streams.json de teste criado em " + streams);
  }
  if (!fs.existsSync(path.join(root, "dist/index.html")))
    throw Error("Rode npm run build em " + root + " antes do QA.");
  const { createApp } = await import(
    pathToFileURL(path.join(root, "server.mjs")).href
  );
  const app = await createApp(":memory:", source);
  const base = await app.listen({ host: "127.0.0.1", port: 0 });
  return { app, base };
}

export async function launch() {
  const executablePath = process.env.QA_CHROME;
  return chromium.launch({
    ...(executablePath ? { executablePath } : { channel: "chrome" }),
    args: [
      "--enable-unsafe-swiftshader",
      "--autoplay-policy=no-user-gesture-required",
    ],
  });
}

// Página com guarda de rede e coleta de erros.
export async function page(browser, viewport = { width: 1440, height: 900 }) {
  const context = await browser.newContext({ viewport, locale: "pt-BR" });
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (
      ["http:", "https:", "ws:", "wss:"].includes(url.protocol) &&
      !loopback(url.hostname)
    ) {
      blocked.browser.push(url.href);
      return route.abort("blockedbyclient");
    }
    return route.continue();
  });
  const p = await context.newPage();
  p.errors = [];
  p.on("pageerror", (e) => p.errors.push("pageerror: " + e.message));
  p.on("console", (e) => {
    // Recursos externos bloqueados pelo QA geram erros de rede esperados.
    if (
      e.type() === "error" &&
      !/ERR_BLOCKED_BY_CLIENT|Failed to load resource/.test(e.text())
    )
      p.errors.push("console: " + e.text());
  });
  p.setDefaultTimeout(8000);
  return p;
}

export const productionHits = (list) =>
  list.filter((u) => production.includes(new URL(u).hostname));

export function shot(p, name) {
  fs.mkdirSync(out, { recursive: true });
  return p.screenshot({ path: path.join(out, name + ".png") });
}
