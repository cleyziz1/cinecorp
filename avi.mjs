import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { open, mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
const site = "https://cinecorp.cz-santosf.workers.dev";
const driveSource = "https://cine-pomp.cz-santosf.workers.dev";
const part = 8 * 1024 ** 2;
const probe = (file) =>
  JSON.parse(
    execFileSync(
      "ffprobe",
      [
        "-v",
        "error",
        "-protocol_whitelist",
        "file",
        "-show_format",
        "-show_streams",
        "-of",
        "json",
        file,
      ],
      { encoding: "utf8" },
    ),
  );
export function convert(input, output) {
  const info = probe(input);
  const demuxer = {
    avi: "avi",
    "matroska,webm": "matroska",
    "mov,mp4,m4a,3gp,3g2,mj2": "mov",
  }[info.format.format_name];
  if (!demuxer || !(+info.format.duration > 0))
    throw Error("Origem AVI inválida");
  const audio = info.streams.filter((t) => t.codec_type === "audio");
  const pt = audio.find(
    (t) =>
      /^(pt|por)(-|$)/i.test(t.tags?.language) ||
      /portugu[eê]s|dublad/i.test(t.tags?.title),
  );
  const track = pt || audio[0];
  execFileSync(
    "ffmpeg",
    [
      "-nostdin",
      "-v",
      "error",
      "-n",
      "-protocol_whitelist",
      "file",
      "-f",
      demuxer,
      "-i",
      input,
      "-map",
      "0:v:0",
      ...(track ? ["-map", "0:" + track.index] : []),
      "-vf",
      "scale=w='min(1920,iw)':h='min(1080,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "21",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-ac",
      "2",
      "-b:a",
      "160k",
      "-map_metadata",
      "-1",
      "-movflags",
      "+faststart",
      output,
    ],
    { stdio: "inherit", env: process.env },
  );
  const result = probe(output);
  if (
    !result.streams.some((t) => t.codec_name === "h264") ||
    (track && !result.streams.some((t) => t.codec_name === "aac")) ||
    !(Math.abs(+result.format.duration - Number(info.format.duration)) < 3)
  )
    throw Error("MP4 incompleto");
  return !!pt;
}
async function download(path, input) {
  if (!/^\/api\/(?:gdrive\/stream\/[\w-]+|videos\/[\w-]+\/stream)$/.test(path))
    throw Error("Origem inválida");
  const out = await open(input, "wx");
  try {
    let pos = 0,
      total;
    do {
      const r = await fetch(driveSource + path, {
        headers: { range: "bytes=" + pos + "-" + (pos + part - 1) },
        redirect: "error",
        signal: AbortSignal.timeout(120000),
      });
      const match = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(
        r.headers.get("content-range"),
      );
      if (
        r.status !== 206 ||
        !match ||
        +match[1] !== pos ||
        +match[3] > 40 * 1024 ** 3 ||
        (total && total !== +match[3])
      )
        throw Error("Intervalo de origem inválido");
      total = +match[3];
      const chunk = Buffer.from(await r.arrayBuffer());
      if (pos + chunk.length !== +match[2] + 1 || !chunk.length)
        throw Error("Download parcial");
      await out.writeFile(chunk);
      pos += chunk.length;
    } while (pos < total);
  } finally {
    await out.close();
  }
}
async function json(url, options) {
  const r = await fetch(url, options);
  if (!r.ok) throw Error("HTTP " + r.status);
  return r.json();
}
async function send(movie, file, pt) {
  const bytes = (await stat(file)).size;
  const { value } = await json(
    process.env.ACTIONS_ID_TOKEN_REQUEST_URL + "&audience=cinecorp-avi",
    {
      headers: {
        Authorization: "Bearer " + process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN,
      },
    },
  );
  const { url } = await json(site + "/api/avi/" + movie.id, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + value,
      "content-type": "application/json",
    },
    body: JSON.stringify({ bytes, pt, addedAt: movie.addedAt }),
  });
  if (new URL(url).origin !== "https://www.googleapis.com")
    throw Error("Sessão inválida");
  const stream = await open(file, "r");
  try {
    for (let pos = 0; pos < bytes; pos += part) {
      const body = Buffer.alloc(Math.min(part, bytes - pos));
      if (
        (await stream.read(body, 0, body.length, pos)).bytesRead !== body.length
      )
        throw Error("Leitura incompleta");
      const end = pos + body.length;
      const r = await fetch(url, {
        method: "PUT",
        redirect: "manual",
        headers: {
          "content-type": "video/mp4",
          "content-range": "bytes " + pos + "-" + (end - 1) + "/" + bytes,
        },
        body,
      });
      if (end === bytes ? !r.ok : r.status !== 308)
        throw Error("Falha de envio " + r.status);
    }
  } finally {
    await stream.close();
  }
}
async function run() {
  const movies = (await json(site + "/api/catalog")).filter((m) => m.avi);
  if (!movies.length) return console.log("Sem AVI na fila.");
  const { movies: source } = await json(
    driveSource + "/api/drive/catalog?layout=ids",
  );
  for (const m of movies) {
    const plan = await json(site + "/api/play/" + m.id + "/plan");
    if (!plan.converting || plan.drivePending) continue;
    const raw = source.find(
      (x) =>
        createHash("sha256")
          .update("/api/videos/" + x.driveFileId + "/stream")
          .digest("hex")
          .slice(0, 12) === m.id && /\.avi$/i.test(x.fileName),
    );
    if (!raw) throw Error("Arquivo AVI ausente na origem");
    const dir = await mkdtemp(join(tmpdir(), "cinecorp-"));
    let stage = "download";
    try {
      const input = join(dir, "in.avi"),
        output = join(dir, "out.mp4");
      await download(raw.streamUrl, input);
      stage = "transcodificação";
      const pt = convert(input, output);
      stage = "envio";
      await send(m, output, pt);
      console.log("MP4 concluído", m.id);
    } catch (err) {
      console.error(
        "Falha ao converter",
        m.id,
        stage,
        /^HTTP \d+$/.test(err.message) ? err.message : "",
      );
      process.exitCode = 1;
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await run();
