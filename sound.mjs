import { execFileSync } from "node:child_process";
import { authorized, inspect } from "./avi.mjs";
import { portugueseTrack } from "./src/audioChoice.js";
const site = "https://cinecorp.cz-santosf.workers.dev";
async function request(path) {
  const response = await fetch(site + path, {
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw Error("Falha de leitura");
  return response.json();
}
for (const m of await request("/api/catalog")) {
  if (!m.probeAudio || m.probeVideo) continue;
  try {
    if (!/^[a-f0-9]{12}$/.test(m.id)) throw Error();
    const plan = await request("/api/play/" + m.id + "/plan");
    if (plan.converting) continue;
    const asset = plan.audio ? "sidecar" : plan.compat ? "compat" : "direct";
    const suffix = {
      sidecar: "/audio-pt.m4a",
      compat: "/compat.mp4",
      direct: "",
    }[asset];
    const tracks = inspect(m.id, suffix)
      .streams.filter((t) => t.codec_type === "audio")
      .map((t, index) => ({
        index,
        language: t.tags?.language,
        label: t.tags?.title,
        main: t.disposition?.default,
        commentary: t.disposition?.comment,
        description: t.disposition?.visual_impaired,
      }));
    const track = portugueseTrack(tracks) || tracks[0];
    const sound = track
      ? execFileSync(
          "python",
          ["verify-sound.py", m.id, suffix, String(track.index)],
          {
            encoding: "utf8",
            timeout: 600000,
            env: { PATH: process.env.PATH, HOME: process.env.HOME },
            stdio: ["ignore", "pipe", "inherit"],
          },
        ).trim()
      : "missing";
    await authorized(m, { sound, asset });
    console.log(m.id, sound);
  } catch {
    console.error("Verificação de áudio pendente", m.id);
    process.exitCode = 1;
  }
}
