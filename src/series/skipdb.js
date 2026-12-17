// Adaptador da leitura pública do SkipDB (https://skipdb.tv/docs).
// A leitura não usa chave. Os dados são ODbL 1.0 e ficam só em memória.
// Fica desligado até a página receber este adaptador em markSource.
import { sameEdition } from "./marks.js";

export const MINIMUM_CONFIDENCE = 0.8;
const PER_MINUTE = 30;

// Só aceita correspondência exata de duração, sem ajuste do provedor.
function segment(row) {
  if (
    row?.match !== "exact" ||
    row.adjusted !== false ||
    !(row.confidence >= MINIMUM_CONFIDENCE && row.confidence <= 1) ||
    !Number.isFinite(row.start_ms) ||
    !Number.isFinite(row.end_ms) ||
    row.start_ms < 0 ||
    row.end_ms <= row.start_ms
  )
    return null;
  return { start: row.start_ms / 1000, end: row.end_ms / 1000 };
}
export function parseSkipDb(data, identity, duration) {
  if (
    data?.imdb_id !== identity.imdb ||
    data.season !== identity.season ||
    data.episode !== identity.episode
  )
    return null;
  const intro = segment(data.segments?.intro);
  const credits = segment(data.segments?.outro);
  return intro || credits
    ? { intro, credits, duration, source: "SkipDB" }
    : null;
}
export function createSkipDb({
  request = (...args) => fetch(...args),
  now = Date.now,
} = {}) {
  const cache = new Map();
  let calls = [],
    paused = 0;
  return {
    name: "SkipDB",
    url: "https://skipdb.tv",
    async lookup(identity, duration, signal) {
      if (
        !/^tt\d{7,8}$/.test(identity?.imdb) ||
        !(Number.isInteger(identity.season) && identity.season > 0) ||
        !(Number.isInteger(identity.episode) && identity.episode > 0) ||
        !sameEdition(identity.duration, duration)
      )
        return null;
      const key = [identity.imdb, identity.season, identity.episode].join("/");
      if (cache.has(key)) return cache.get(key);
      const time = now();
      calls = calls.filter((t) => time - t < 60000);
      if (time < paused || calls.length >= PER_MINUTE) return null;
      calls.push(time);
      const query = new URLSearchParams({
        imdb_id: identity.imdb,
        season: identity.season,
        episode: identity.episode,
        duration: Math.round(duration),
        adjust: "none",
      });
      try {
        const response = await request(
          "https://api.skipdb.tv/api/segments?" + query,
          {
            signal,
            credentials: "omit",
            referrerPolicy: "no-referrer",
            cache: "no-store",
          },
        );
        if (!response.ok) {
          const wait = Number(response.headers.get("retry-after"));
          if (response.status === 429 || response.status >= 500)
            paused = now() + Math.min(3600, Math.max(60, wait || 0)) * 1000;
          return null;
        }
        const result = parseSkipDb(await response.json(), identity, duration);
        cache.set(key, result);
        return result;
      } catch {
        if (!signal?.aborted) paused = now() + 60000;
        return null;
      }
    },
  };
}
