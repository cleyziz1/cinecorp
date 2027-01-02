// Detects real anime opening/ending timestamps using AniList (idMal) + AniSkip.
// Free, zero-auth, CORS-enabled, cached in memory + localStorage.

const memCache = new Map();
const CACHE_PREFIX = "cinecorp.skip.v1.";
const MAL_PREFIX = "cinecorp.mal.v1.";

function normalizeKey(str) {
  return String(str || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function readStorage(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : undefined;
  } catch {
    return undefined;
  }
}

function writeStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

export function cleanIntroTitle(title) {
  return String(title || "")
    .replace(/\s*[-–—·:]\s*(temporada|season)\s*\d+.*$/i, "")
    .replace(/\s+\b(s\d{1,2})\b.*$/i, "")
    .replace(/\s+\b(dublado|legendado|dub|leg)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

async function queryAniList(search, signal) {
  const res = await fetch("https://graphql.anilist.co", {
    method: "POST",
    signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      query:
        "query($s:String){Media(search:$s,type:ANIME){idMal title{romaji english}}}",
      variables: { s: search },
    }),
  });
  if (!res.ok) return null;
  const json = await res.json().catch(() => null);
  const media = json?.data?.Media;
  return media?.idMal ? media.idMal : null;
}

export async function lookupMalId(rawTitle, season = 1, signal) {
  const base = cleanIntroTitle(rawTitle);
  if (!base) return null;
  const s = Number.isInteger(season) && season > 0 ? season : 1;
  const key = `${MAL_PREFIX}${normalizeKey(base)}.s${s}`;
  if (memCache.has(key)) return memCache.get(key);
  const stored = readStorage(key);
  if (stored !== undefined) {
    memCache.set(key, stored);
    return stored;
  }

  let idMal = null;
  try {
    if (s > 1) {
      idMal = await queryAniList(`${base} Season ${s}`, signal);
    }
    if (!idMal) {
      idMal = await queryAniList(base, signal);
    }
  } catch (err) {
    if (err?.name === "AbortError") throw err;
    return null;
  }

  if (idMal) {
    memCache.set(key, idMal);
    writeStorage(key, idMal);
  }
  return idMal;
}

export async function fetchAnimeSkipTimes(
  { title, season = 1, episode = 1, duration = 0 },
  signal,
) {
  if (!title || !Number.isInteger(episode) || episode <= 0) return null;
  const idMal = await lookupMalId(title, season, signal);
  if (!idMal) return null;

  const key = `${CACHE_PREFIX}${idMal}.e${episode}`;
  if (memCache.has(key)) return memCache.get(key);
  const stored = readStorage(key);
  if (stored !== undefined) {
    memCache.set(key, stored);
    return stored;
  }

  const epLen =
    Number.isFinite(duration) && duration > 60 ? Math.round(duration) : 1420;
  const url =
    `https://api.aniskip.com/v2/skip-times/${idMal}/${episode}` +
    `?types[]=op&types[]=ed&episodeLength=${epLen}`;

  let json = null;
  try {
    const res = await fetch(url, { signal });
    if (res.status === 404) {
      const empty = { op: null, ed: null };
      memCache.set(key, empty);
      writeStorage(key, empty);
      return empty;
    }
    if (!res.ok) return null;
    json = await res.json().catch(() => null);
  } catch (err) {
    if (err?.name === "AbortError") throw err;
    return null;
  }

  const results = Array.isArray(json?.results) ? json.results : [];
  const opItem = results.find((r) => r?.skipType === "op");
  const edItem = results.find((r) => r?.skipType === "ed");
  const op =
    opItem?.interval &&
    Number.isFinite(opItem.interval.startTime) &&
    Number.isFinite(opItem.interval.endTime) &&
    opItem.interval.endTime - opItem.interval.startTime >= 10
      ? [opItem.interval.startTime, opItem.interval.endTime]
      : null;
  const ed =
    edItem?.interval &&
    Number.isFinite(edItem.interval.startTime) &&
    Number.isFinite(edItem.interval.endTime) &&
    edItem.interval.endTime - edItem.interval.startTime >= 10
      ? [edItem.interval.startTime, edItem.interval.endTime]
      : null;

  const value = { op, ed };
  memCache.set(key, value);
  writeStorage(key, value);
  return value;
}

export function normalizeIntroRange(raw) {
  if (
    Array.isArray(raw) &&
    raw.length === 2 &&
    Number.isFinite(raw[0]) &&
    Number.isFinite(raw[1]) &&
    raw[1] > raw[0]
  ) {
    return raw;
  }
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 1) {
    return [0, raw];
  }
  return null;
}
