import { cleanTitle, editorial, complete } from "./identification.mjs";
import seed from "./src/films.json" with { type: "json" };
import streams from "./streams.json" with { type: "json" };
const origin = "https://cine-pomp.cz-santosf.workers.dev";
const fileOf = (path) =>
  path?.split("/").find((part) => /^[\w-]{10,128}$/.test(part));
const originals = new Map(seed.map((m) => [fileOf(streams[m.id]), m]));
const clean = (v) => (typeof v === "string" ? v.trim() : "");
function art(url, id) {
  if (
    /^https:\/\/image\.tmdb\.org\/t\/p\/(?:w\d+|original)\/[\w.-]+$/i.test(url)
  )
    return url;
  if (
    new RegExp(
      "^/(?:api/catalog/artwork/" +
        id +
        "/(?:poster|backdrop|posterLocal)|api/drive/movies/" +
        id +
        "/poster-local/[\\w-]+\\.jpg|media_cache/" +
        id +
        "/poster_fallback\\.jpg)(?:\\?v=[\\w.-]+)?$",
    ).test(url)
  )
    return origin + url;
}
async function stableId(file) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode("/api/videos/" + file + "/stream"),
  );
  return Array.from(new Uint8Array(bytes, 0, 6), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}
async function normalize(rows) {
  const paths = new Map(),
    films = [],
    seen = new Set();
  for (const m of rows) {
    const file = m?.driveFileId;
    if (
      typeof file !== "string" ||
      !/^[\w-]{10,128}$/.test(file) ||
      seen.has(file)
    )
      continue;
    if (
      ![
        "/api/videos/" + file + "/stream",
        "/api/gdrive/stream/" + file,
      ].includes(m.streamUrl)
    )
      continue;
    seen.add(file);
    const old = originals.get(file),
      id = old?.id || (await stableId(file));
    const poster =
      old?.poster || art(m.poster, file) || art(m.posterFallbackUrl, file);
    const genres = Array.isArray(m.genres)
      ? m.genres.map(clean).filter(Boolean)
      : [];
    const title =
      old?.title ||
      cleanTitle(clean(m.title) || clean(m.fileName)) ||
      "Filme em processamento";
    paths.set(id, m.streamUrl);
    films.push({
      ...(/\.avi$/i.test(clean(m.fileName)) ? { avi: true } : {}),
      id,
      title,
      ...(clean(m.originalTitle)
        ? { originalTitle: clean(m.originalTitle) }
        : {}),
      ...(clean(m.originalLanguage)
        ? { originalLanguage: clean(m.originalLanguage) }
        : {}),
      year: String(m.year || old?.year || ""),
      genres: genres.length ? genres : old?.genres || [],
      overview:
        (old && !m.tmdbId
          ? old.overview
          : clean(m.overview).replace(
              /^Arquivo sincronizado automaticamente.*/i,
              "",
            )) ||
        old?.overview ||
        "Sinopse em processamento.",
      rating:
        +m.rating > 0 && +m.rating <= 10
          ? String(+m.rating)
          : old?.rating || null,
      minutes:
        Math.round(
          +m.runtimeMinutes || +m.duration / 60 || old?.minutes || 0,
        ) || null,
      poster,
      backdrop: old?.backdrop || art(m.backdrop, file) || poster,
      ...(!old && !m.tmdbId ? editorial(title, m.year) : {}),
      addedAt: Number(m.addedAt) || Date.parse(m.detectedAt) || 0,
    });
  }
  if (!films.length) throw Error("Catálogo indisponível");
  return { films: films.sort((a, b) => b.addedAt - a.addedAt), paths };
}
export function createCatalog() {
  let cached,
    until = 0;
  async function read(source) {
    if (Date.now() >= until) {
      try {
        const response = await source.fetch(
          origin + "/api/drive/catalog?layout=ids",
          { redirect: "manual", signal: AbortSignal.timeout(9000) },
        );
        if (!response.ok) throw Error();
        cached = await normalize((await response.json()).movies);
        until = Date.now() + 60000;
      } catch {
        until = Date.now() + 15000;
      }
    }
    return cached;
  }
  async function lookup(source, id) {
    if (typeof id !== "string" || !/^[a-f0-9]{12}$/.test(id)) return;
    return (
      (await read(source))?.paths.get(id) ?? (!cached ? streams[id] : undefined)
    );
  }
  return {
    lookup,
    list: async (source) => (await read(source))?.films || seed,
  };
}
export async function playback(source, path) {
  const file = fileOf(path),
    base = "/api/videos/" + file + "/",
    cache = "/media_cache/" + file + "/";
  const response = await source.fetch(origin + base + "diagnostics", {
    redirect: "manual",
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw Error();
  const d = await response.json();
  if (d.fileId && d.fileId !== file) throw Error();
  const compat = !!(
    d.hasCompatMp4 &&
    d.compatComplete !== false &&
    d.compatMp4Url === base + "compat.mp4"
  );
  const tracks = d.audioTracks || [];
  const portuguese = tracks.some((t) => /^(pt|por)(-|$)/i.test(t.language));
  const absent = d.portugueseStatus === "absent";
  let audio = null;
  if (
    !absent &&
    d.requiresSidecarAudio &&
    d.sidecarAudioComplete === true &&
    (portuguese || d.portugueseStatus === "prepared")
  ) {
    if (d.sidecarAudioUrl === base + "audio-pt.m4a") audio = "audio-pt.m4a";
    if (d.sidecarAudioUrl === cache + "audio_0.m4a") audio = "audio_0.m4a";
    if (d.sidecarAudioUrl === cache + "audio_0/index.m3u8")
      audio = "index.m3u8";
  }
  const status = absent
    ? "absent"
    : audio
      ? "prepared"
      : d.requiresSidecarAudio || d.portugueseStatus === "needs_conversion"
        ? "pending"
        : d.portugueseStatus === "native" || portuguese
          ? "native"
          : "unknown";
  return {
    audio,
    status,
    compat,
    videoPending: !!(d.videoNeedsCompat && !compat),
  };
}
export async function media(source, path, asset, range, signal) {
  const file = fileOf(path);
  if (asset !== undefined) {
    if (["compat.mp4", "audio-pt.m4a"].includes(asset))
      path = "/api/videos/" + file + "/" + asset;
    else if (asset === "audio_0.m4a")
      path = "/media_cache/" + file + "/" + asset;
    else if (/^(index\.m3u8|seg_\d{1,8}\.ts)$/.test(asset))
      path = "/media_cache/" + file + "/audio_0/" + asset;
    else return new Response(null, { status: 404 });
  }
  if (range && !/^bytes=(?:\d+-\d*|-\d+)$/.test(range))
    return new Response(null, { status: 416 });
  const upstream = await source.fetch(origin + path, {
    headers: range ? { range } : {},
    signal,
    redirect: "manual",
  });
  const headers = new Headers({
    "cache-control": "private, no-store",
    "x-content-type-options": "nosniff",
  });
  for (const h of [
    "content-length",
    "content-range",
    "accept-ranges",
    "content-type",
  ])
    if (upstream.headers.has(h)) headers.set(h, upstream.headers.get(h));
  if (
    !upstream.ok ||
    !/^(video\/|audio\/|application\/(?:octet-stream|(?:vnd\.apple\.|x-)?mpegurl))/i.test(
      headers.get("content-type"),
    )
  ) {
    await upstream.body?.cancel();
    return new Response(null, { status: upstream.status === 416 ? 416 : 502 });
  }
  return new Response(upstream.body, { status: upstream.status, headers });
}

// A grade é pública, mas o cliente só precisa da imagem e da geometria.
async function storyboard(source, path, signal) {
  const base = origin + "/api/videos/" + fileOf(path) + "/";
  const options = { redirect: "manual", signal };
  const missing = () => new Response(null, { status: 404 });
  const meta = await source.fetch(base + "thumbnails/meta", options);
  if (!meta.ok) {
    await meta.body?.cancel();
    return missing();
  }
  const { available, source: kind, cols, rows, count } = await meta.json();
  if (
    !available ||
    kind !== "storyboard" ||
    ![cols, rows, count].every((n) => Number.isInteger(n) && n > 0) ||
    cols > 64 ||
    rows > 64 ||
    count > cols * rows
  )
    return missing();
  const image = await source.fetch(base + "storyboard.jpg", options);
  if (
    image.status !== 200 ||
    image.headers.get("content-type")?.split(";")[0] !== "image/jpeg"
  ) {
    await image.body?.cancel();
    return missing();
  }
  return new Response(image.body, {
    headers: {
      "content-type": "image/jpeg",
      "x-content-type-options": "nosniff",
      "cache-control": "private, max-age=3600",
      "x-storyboard": [cols, rows, count].join(","),
      "access-control-expose-headers": "X-Storyboard",
    },
  });
}

export async function serveCatalog(
  catalog,
  source,
  pathname,
  range,
  signal,
  converted,
) {
  const json = (data) =>
    Response.json(data, { headers: { "cache-control": "no-store" } });
  if (pathname === "/api/catalog")
    return json(await complete(await catalog.list(source)));
  const match = /^\/api\/play\/([a-f0-9]{12})(?:\/([\w.-]+))?$/.exec(pathname);
  const path = match && (await catalog.lookup(source, match[1]));
  if (!path) return new Response(null, { status: 404 });
  try {
    if (match[2] === "storyboard.jpg")
      return await storyboard(source, path, signal);
    if (converted && (!match[2] || ["plan", "compat.mp4"].includes(match[2]))) {
      const film = (await catalog.list(source)).find((m) => m.id === match[1]);
      if (film?.avi) {
        const result = await converted(film, match[2], range).catch(() => null);
        if (match[2] === "plan") {
          if (result?.ok && !(await result.clone().json()).converting)
            return result;
          const ready = await playback(source, path).catch(() => null);
          if (ready?.compat) return json(ready);
          return result || new Response(null, { status: 502 });
        }
        if (result && result.status !== 409) return result;
        if (match[2] === "compat.mp4")
          return await media(source, path, match[2], range, signal);
        return result || new Response(null, { status: 502 });
      }
    }
    if (match[2] === "plan") return json(await playback(source, path));
    return await media(source, path, match[2], range, signal);
  } catch {
    return new Response(null, { status: 502 });
  }
}
