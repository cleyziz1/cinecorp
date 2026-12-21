import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { episodeNumber, seasonNumber } from "./series-drive.mjs";

const VIDEO_EXTS = new Set([".mp4", ".mkv", ".avi", ".mov", ".m4v", ".webm"]);
const SUB_EXTS = new Set([".srt", ".vtt", ".ass"]);
const MEDIA_EXTS = new Set([...VIDEO_EXTS, ...SUB_EXTS]);
const ARCHIVE_EXTS = new Set([".zip"]);

const pad2 = (n) => String(Math.max(0, Number(n) || 0)).padStart(2, "0");

export function cleanName(raw) {
  return String(raw || "")
    .replace(/\.[^.]+$/, "")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/[._]+/g, " ")
    .replace(/\s*[-–—]\s*(?:todas\s+as\s+temporadas|completo)\s*$/i, "")
    .replace(
      /\s*(?:[-–—]\s*)?(?:S\d{1,2}\s*E\d{1,4}|T\d{1,2}\s*[-–—·]?\s*E\d{1,4}|\d{1,2}\s*[ªa]?\s*temporada|\btemporada\s*\d{1,2}|\bseason\s*\d{1,2}|\bepis[oó]dio\s*\d{1,4}|\bep\.?\s*\d{1,4}).*$/i,
      "",
    )
    .replace(
      /\s+(?:dual|dublad[oa]|legendad[oa]|1080p|720p|2160p|4k|web-?dl|bluray|bdrip|hdtv|x264|x265|hevc|aac).*$/i,
      "",
    )
    .replace(/[<>:"/\\|?*]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function classifyFile(relPath, options = {}) {
  const animeHints = new Set(
    (options.animes || []).map((s) => s.trim().toLowerCase()).filter(Boolean),
  );
  const ext = path.extname(relPath).toLowerCase();
  const parts = relPath.split(/[\\/]+/).filter(Boolean);
  const fileName = parts[parts.length - 1] || "";
  const parentDirs = parts.slice(0, -1);
  const baseName = fileName.slice(0, -ext.length);

  const normalizedPath = relPath.toLowerCase();
  let dirSeason = null;
  for (const dir of parentDirs) {
    const s = seasonNumber(dir);
    if (s !== null) dirSeason = s;
  }

  const fileSeasonMatch = /(\d{1,2})\s*[ªa]\s*temporada\b/i.exec(fileName);
  const seasonHint =
    (fileSeasonMatch ? Number(fileSeasonMatch[1]) : null) ?? dirSeason ?? 1;
  const epInfo = episodeNumber(fileName, seasonHint);
  const isEpisodic =
    epInfo.episode !== null ||
    /\b(?:temporada|season)\s*\d{1,2}\b/i.test(normalizedPath) ||
    /\b(?:ep|epis[oó]dio|cap[ií]tulo)\s*[-#.]?\s*\d{1,4}\b/i.test(fileName);

  const isAnime =
    /(?:^|[\\/\[\s(])animes?(?:[\\/\]\s)]|$)/i.test(normalizedPath) ||
    [...animeHints].some((hint) => normalizedPath.includes(hint));

  let title = cleanName(baseName);
  if (isEpisodic && parentDirs.length > 0) {
    const nonGeneric = parentDirs
      .filter(
        (d) =>
          !/^(?:filmes?|series?|s[eé]ries?|animes?|downloads?|entrada|temp|temporada\s*\d+|season\s*\d+|\d+[ªa]?\s*temporada)$/i.test(
            d.trim(),
          ) && seasonNumber(d) === null,
      )
      .pop();
    if (
      !title ||
      title.length < 2 ||
      /^(?:[st]\d{1,2}|ep\.?\s*\d+)$/i.test(title)
    )
      title = cleanName(nonGeneric || "Sem Titulo");
  }
  if (!title) title = "Sem Titulo";

  const kind = isAnime ? "Animes" : isEpisodic ? "Series" : "Filmes";
  const season = epInfo.season ?? seasonHint;
  const episode = epInfo.episode;

  if (kind === "Filmes") {
    const destRel = path.join("Filmes", `${title}${ext}`);
    return { kind, title, season: null, episode: null, ext, destRel };
  }

  const code = episode
    ? `S${pad2(season)}E${pad2(episode)}`
    : cleanName(baseName) || "Episodio";
  const folder = path.join(kind, title, `Temporada ${season}`);
  const outName = episode
    ? `${title} - ${code}${ext}`
    : `${title} - ${code}${ext}`;
  return {
    kind,
    title,
    season,
    episode,
    ext,
    destRel: path.join(folder, outName),
  };
}

function quickHash(filePath) {
  const stat = fs.statSync(filePath);
  const hash = crypto.createHash("sha256");
  hash.update(String(stat.size));
  const fd = fs.openSync(filePath, "r");
  try {
    const len = Math.min(65536, stat.size);
    const buf = Buffer.alloc(len);
    const read = fs.readSync(fd, buf, 0, len, 0);
    hash.update(buf.subarray(0, read));
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest("hex");
}

function walkFiles(dir, root = dir, list = []) {
  if (!fs.existsSync(dir)) return list;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, root, list);
    } else if (entry.isFile()) {
      list.push({ full, rel: path.relative(root, full) });
    }
  }
  return list;
}

function extractZip(zipPath, targetDir) {
  fs.mkdirSync(targetDir, { recursive: true });
  const tar = spawnSync("tar", ["-xf", zipPath, "-C", targetDir], {
    stdio: "pipe",
  });
  if (tar.status === 0) return true;
  if (process.platform === "win32") {
    const ps = spawnSync(
      "powershell",
      [
        "-NoProfile",
        "-Command",
        `Expand-Archive -LiteralPath '${zipPath.replace(/'/g, "''")}' -DestinationPath '${targetDir.replace(/'/g, "''")}' -Force`,
      ],
      { stdio: "pipe" },
    );
    return ps.status === 0;
  }
  return false;
}

function loadState(stateFile) {
  try {
    const data = JSON.parse(fs.readFileSync(stateFile, "utf8"));
    return {
      processedHashes: Array.isArray(data.processedHashes)
        ? data.processedHashes
        : [],
      extractedZips: Array.isArray(data.extractedZips)
        ? data.extractedZips
        : [],
    };
  } catch {
    return { processedHashes: [], extractedZips: [] };
  }
}

function saveState(stateFile, state) {
  fs.mkdirSync(path.dirname(stateFile), { recursive: true });
  fs.writeFileSync(stateFile, JSON.stringify(state, null, 2), "utf8");
}

function uniqueDest(destPath) {
  if (!fs.existsSync(destPath)) return destPath;
  const ext = path.extname(destPath);
  const base = destPath.slice(0, -ext.length);
  let i = 2;
  while (fs.existsSync(`${base} (${i})${ext}`)) i++;
  return `${base} (${i})${ext}`;
}

export function organizeOnce(options = {}) {
  const inputDir =
    options.inputDir ||
    path.join(os.homedir(), "Downloads", "CineCorp-Entrada");
  const outputDir =
    options.outputDir ||
    path.join(os.homedir(), "Downloads", "CineCorp-Pronto");
  const dryRun = !!options.dryRun;
  const move = !!options.move;
  const animes = options.animes || [];
  const stateFile = path.join(outputDir, "cinecorp-organizer-state.json");
  const state = loadState(stateFile);
  const knownHashes = new Set(state.processedHashes);
  const knownZips = new Set(state.extractedZips);
  const report = { extracted: [], organized: [], skipped: [], errors: [] };

  fs.mkdirSync(inputDir, { recursive: true });
  if (!dryRun) fs.mkdirSync(outputDir, { recursive: true });

  // 1. Descompacta arquivos .zip novos
  const initialFiles = walkFiles(inputDir);
  for (const item of initialFiles) {
    const ext = path.extname(item.rel).toLowerCase();
    if (!ARCHIVE_EXTS.has(ext)) continue;
    const hash = quickHash(item.full);
    if (knownZips.has(hash)) {
      report.skipped.push({ file: item.rel, reason: "zip-ja-extraido" });
      continue;
    }
    const targetDir = path.join(
      path.dirname(item.full),
      path.basename(item.full, ext),
    );
    if (dryRun) {
      report.extracted.push({
        zip: item.rel,
        to: path.relative(inputDir, targetDir),
      });
      continue;
    }
    if (extractZip(item.full, targetDir)) {
      knownZips.add(hash);
      report.extracted.push({
        zip: item.rel,
        to: path.relative(inputDir, targetDir),
      });
    } else {
      report.errors.push({ file: item.rel, error: "falha-ao-extrair-zip" });
    }
  }

  // 2. Classifica e organiza vídeos e legendas
  const files = walkFiles(inputDir);
  for (const item of files) {
    const ext = path.extname(item.rel).toLowerCase();
    if (!MEDIA_EXTS.has(ext)) continue;
    const hash = quickHash(item.full);
    if (knownHashes.has(hash)) {
      report.skipped.push({ file: item.rel, reason: "duplicado" });
      continue;
    }
    const info = classifyFile(item.rel, { animes });
    let dest = path.join(outputDir, info.destRel);
    if (!dryRun) {
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      dest = uniqueDest(dest);
      if (move) fs.renameSync(item.full, dest);
      else fs.copyFileSync(item.full, dest);
      knownHashes.add(hash);
    }
    report.organized.push({
      from: item.rel,
      to: path.relative(outputDir, dest),
      kind: info.kind,
    });
  }

  if (!dryRun) {
    saveState(stateFile, {
      processedHashes: [...knownHashes],
      extractedZips: [...knownZips],
    });
  }

  // 3. Upload opcional para o Google Drive via rclone
  if (options.upload && !dryRun && report.organized.length > 0) {
    const res = spawnSync(
      "rclone",
      [
        "copy",
        outputDir,
        options.upload,
        "--ignore-existing",
        "--exclude",
        "cinecorp-organizer-state.json",
      ],
      { stdio: "inherit" },
    );
    if (res.status !== 0) {
      report.errors.push({
        file: options.upload,
        error: "falha-no-rclone-upload",
      });
    }
  }

  return report;
}

function parseArgs(argv) {
  const opts = { animes: [] };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--in") opts.inputDir = argv[++i];
    else if (arg === "--out") opts.outputDir = argv[++i];
    else if (arg === "--upload") opts.upload = argv[++i];
    else if (arg === "--animes") {
      opts.animes = String(argv[++i] || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    } else if (arg === "--dry-run") opts.dryRun = true;
    else if (arg === "--move") opts.move = true;
    else if (arg === "--watch") opts.watch = true;
  }
  return opts;
}

function printReport(report, dryRun) {
  const prefix = dryRun ? "[simulação] " : "";
  console.log(
    `${prefix}Extraídos: ${report.extracted.length} · Organizados: ${report.organized.length} · Ignorados: ${report.skipped.length} · Erros: ${report.errors.length}`,
  );
  for (const row of report.organized) {
    console.log(`  [${row.kind}] ${row.from} -> ${row.to}`);
  }
  for (const err of report.errors) {
    console.error(`  [ERRO] ${err.file}: ${err.error}`);
  }
}

const isMain =
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  const opts = parseArgs(process.argv.slice(2));
  const run = () => printReport(organizeOnce(opts), opts.dryRun);
  run();
  if (opts.watch) {
    console.log(
      "Monitorando pasta de entrada a cada 10s (Ctrl+C para sair)...",
    );
    setInterval(run, 10000);
  }
}
