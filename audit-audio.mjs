// Auditoria manual de metadados sem alterar o site. Não transcreve nem grava mídia.
import { Input, UrlSource, ALL_FORMATS } from "mediabunny";
import { portugueseTrack } from "./src/audioChoice.js";
import { writeFile } from "node:fs/promises";
const api = "https://cinecorp.cz-santosf.workers.dev/api/";
const response = await fetch(api + "catalog", {
  signal: AbortSignal.timeout(15000),
});
if (!response.ok) throw Error("Catálogo indisponível");
const movies = await response.json();
const queue = movies.filter(
  (m) => !process.argv[2] || process.argv.slice(2).includes(m.id),
);
const hints = {};
async function inspect(m) {
  if (!/^[a-f0-9]{12}$/.test(m.id)) throw Error();
  const url = api + "play/" + m.id;
  const plan = await (
    await fetch(url + "/plan", { signal: AbortSignal.timeout(16000) })
  ).json();
  if (plan.converting) throw Error();
  const separate = plan.audio === "audio-pt.m4a";
  const input = new Input({
    formats: ALL_FORMATS,
    source: new UrlSource(
      url + (separate ? "/audio-pt.m4a" : plan.compat ? "/compat.mp4" : ""),
      { getRetryDelay: () => null, maxCacheSize: 4194304, parallelism: 1 },
    ),
  });
  const timer = setTimeout(() => input.dispose(), 30000);
  try {
    const options = await Promise.all(
      (await input.getAudioTracks()).map(async (t) => {
        const d = await t.getDisposition();
        return {
          language: await t.getLanguageCode(),
          label: await t.getName(),
          codec: await t.getCodec(),
          main: d.default,
          description: d.visuallyImpaired,
          commentary: d.commentary,
        };
      }),
    );
    const pt = portugueseTrack(options);
    const chosen = pt || options[0];
    if (!chosen) throw Error();
    const mode = separate
      ? "sidecar"
      : ["ac3", "eac3"].includes(chosen.codec) ||
          (pt && options.length > 1 && (chosen !== options[0] || !chosen.main))
        ? "decode"
        : pt
          ? "native"
          : options.length === 1
            ? "single"
            : "inspect";
    hints[m.id] = [m.addedAt, mode];
    console.log(
      m.id,
      m.title,
      mode,
      chosen.codec,
      chosen.language || "indefinido",
    );
  } finally {
    clearTimeout(timer);
    input.dispose();
  }
}
await Promise.all(
  [1, 2, 3].map(async () => {
    while (queue.length) {
      const m = queue.shift();
      try {
        await inspect(m);
      } catch {
        console.warn(m.id, "verificar manualmente");
        process.exitCode = 1;
      }
    }
  }),
);
await writeFile("audio-review.log", JSON.stringify(hints, null, 2));
