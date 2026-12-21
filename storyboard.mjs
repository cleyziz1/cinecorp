// Gerador local e gratuito de storyboard.jpg (12x12 = 144 miniaturas)
// para a pasta "_Previews Cine Pompeia" no Google Drive.
// Uso: node storyboard.mjs <arquivo-de-video-ou-pasta> [pasta-de-saida]
// Requer FFmpeg/FFprobe instalados localmente. Sem nenhum custo de API.

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readdir, stat, mkdir } from "node:fs/promises";
import path from "node:path";

const run = promisify(execFile);
const VIDEO_EXT = /\.(mp4|mkv|webm|mov|m4v|avi)$/i;
const COLS = 12;
const ROWS = 12;
const TOTAL = COLS * ROWS;
const TILE_W = 160;
const TILE_H = 90;

async function durationOf(file) {
  const { stdout } = await run("ffprobe", [
    "-v",
    "error",
    "-show_entries",
    "format=duration",
    "-of",
    "default=noprint_wrappers=1:nokey=1",
    file,
  ]);
  const sec = Number(stdout.trim());
  if (!Number.isFinite(sec) || sec <= 1) throw Error("Duração inválida");
  return sec;
}

async function buildStoryboard(inputFile, outDir) {
  const dur = await durationOf(inputFile);
  const fps = (TOTAL / dur).toFixed(6);
  const base = path.basename(inputFile, path.extname(inputFile));
  const outFile = path.join(outDir, `${base}.storyboard.jpg`);
  await run("ffmpeg", [
    "-y",
    "-loglevel",
    "error",
    "-i",
    inputFile,
    "-vf",
    `fps=${fps},scale=${TILE_W}:${TILE_H}:force_original_aspect_ratio=decrease,pad=${TILE_W}:${TILE_H}:(ow-iw)/2:(oh-ih)/2,tile=${COLS}x${ROWS}`,
    "-frames:v",
    "1",
    "-q:v",
    "6",
    outFile,
  ]);
  return outFile;
}

async function main() {
  const target = process.argv[2];
  if (!target) {
    console.log("Uso: node storyboard.mjs <video-ou-pasta> [pasta-de-saida]");
    process.exit(1);
  }
  const outDir = process.argv[3] || path.join(path.dirname(target), "_previews");
  await mkdir(outDir, { recursive: true });
  const info = await stat(target);
  const files = info.isDirectory()
    ? (await readdir(target))
        .filter((name) => VIDEO_EXT.test(name))
        .map((name) => path.join(target, name))
    : [target];
  if (!files.length) {
    console.log("Nenhum arquivo de vídeo encontrado.");
    return;
  }
  for (const file of files) {
    try {
      const out = await buildStoryboard(file, outDir);
      console.log("OK:", path.basename(out));
    } catch (err) {
      console.error("ERRO:", path.basename(file), err.message);
    }
  }
}

main();
