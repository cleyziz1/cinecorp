import { fingerprint } from "./inventory.mjs";
import { scanAnimeFolder, fetchAnimeSeasonEpisodes } from "./anime-drive.mjs";

const folder = (f) =>
  f.mimeType === "application/vnd.google-apps.folder" &&
  /^[\w-]{10,128}$/.test(f.id);
const order = (a, b) =>
  a.name.localeCompare(b.name, "pt-BR", { numeric: true }) ||
  a.id.localeCompare(b.id);
const normalize = (s) =>
  String(s || "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const yearOf = (s) => String(s || "").match(/\b(?:19|20)\d{2}\b/)?.[0] || "";
const titleOf = (s) =>
  String(s)
    .replace(/\s*[-–—]\s*todas\s+as\s+temporadas\s*$/i, "")
    .replace(/[._]+/g, " ")
    .replace(/\s*[\[(]?(?:19|20)\d{2}[\])]?\s*$/, "")
    .replace(
      /\s+(?:S\d{1,2}|T\d{1,2}|temporadas?|season|dual|dublad[oa]|legendad[oa]|1080p|720p|2160p|4k|web-dl|bluray)\b.*$/i,
      "",
    )
    .trim()
    .slice(0, 120) || s.slice(0, 120);

export function seasonNumber(raw) {
  const name = normalize(raw);
  if (/^(especiais|specials|extras)$/.test(name)) return 0;
  const m =
    /\b(?:temporada|temp|season|s|t)\s*(\d{1,2})\b/.exec(name) ||
    /^(\d{1,2})\s*(?:a|st|nd|rd|th)?\s*(?:temporada|season)?$/.exec(name);
  return m ? Number(m[1]) : null;
}

export function episodeNumber(raw, season = 1) {
  const s = raw
    .replace(/\.[^.]+$/, "")
    .replace(/[._]+/g, " ")
    .trim();
  const full =
    /\b[st]\s*(\d{1,2})[\s-]*ep?\s*(\d{1,4})\b/i.exec(s) ||
    /\b(\d{1,2})\s*x\s*(\d{1,4})\b/i.exec(s);
  const short =
    /\b(?:epis[oó]dio|episode|ep?|cap[ií]tulo|cap)\s*[-#]?\s*(\d{1,4})\b/i.exec(
      s,
    ) ||
    /^(?:\[)?(\d{1,3})\b/.exec(s) ||
    /\s[-–]\s*(\d{1,3})\b/.exec(s);
  const marker = full || short;
  const episode = Number(full?.[2] || short?.[1]) || null;
  const tail = s
    .slice(marker ? marker.index + marker[0].length : 0)
    .replace(/\[.*?\]/g, " ")
    .replace(/^[-–: \]]+/, "")
    .replace(
      /\b(?:\d{3,4}p|4k|WEB|h ?26[45]|x26[45]|dual|bluray|dublado|legendado|pt br)\b.*$/i,
      "",
    )
    .replace(/[-– ]+$/, "")
    .trim()
    .slice(0, 100);
  return { season: full ? Number(full[1]) : season, episode, tail };
}

const image = (f) =>
  /^[\w-]{10,128}$/.test(f.id) &&
  /\.(jpe?g|webp|png)$/i.test(f.name) &&
  f.mimeType?.startsWith("image/") &&
  f.capabilities?.canDownload !== false &&
  Number(f.size) > 0 &&
  Number(f.size) <= 12000000;
const online = (s) => (/^https:\/\/[a-z0-9.-]+\//i.test(s || "") ? s : "");
const art = (path, size) =>
  /^\/[\w.-]+$/.test(path || "")
    ? "https://image.tmdb.org/t/p/" + size + path
    : "";

const LOOKUP_VERSION = 2;
const sharpStill = (url) =>
  String(url || "").replace(
    "https://image.tmdb.org/t/p/w300/",
    "https://image.tmdb.org/t/p/w780/",
  );

async function lookup(title, year, env, request) {
  const key = normalize(title);
  const token = env.TMDB_TOKEN?.trim();
  async function json(url, headers = {}) {
    const response = await request(url, {
      headers,
      signal: AbortSignal.timeout(4500),
      redirect: "manual",
    });
    if (!response.ok) throw Error("metadata");
    return response.json();
  }
  const choose = (list) => {
    const exact = list.filter(
      (r) =>
        [r.name, r.original_name].some((n) => normalize(n) === key) &&
        (!year || yearOf(r.first_air_date || r.releaseInfo || r.year) === year),
    );
    if (exact.length === 1) return exact[0];
    if (exact.length > 1) {
      return [...exact].sort(
        (a, b) =>
          Number(Boolean(b.poster_path || b.poster)) -
            Number(Boolean(a.poster_path || a.poster)) ||
          (Number(b.vote_count) || 0) - (Number(a.vote_count) || 0) ||
          (Number(b.popularity) || 0) - (Number(a.popularity) || 0),
      )[0];
    }
    return null;
  };
  if (token) {
    try {
      const query = new URLSearchParams({
        query: title,
        language: "pt-BR",
        include_adult: "false",
      });
      if (year) query.set("first_air_date_year", year);
      const data = await json(
        "https://api.themoviedb.org/3/search/tv?" + query,
        { Authorization: "Bearer " + token },
      );
      const show = choose(data.results || []);
      if (show && Number.isInteger(show.id))
        return {
          tmdbId: show.id,
          poster: art(show.poster_path, "w500"),
          backdrop: art(show.backdrop_path, "w1280"),
          name: show.name,
          overview: String(show.overview || "").slice(0, 650),
          year: yearOf(show.first_air_date),
          rating:
            Number(show.vote_average) > 0
              ? Number(show.vote_average).toFixed(1)
              : "",
        };
    } catch {
      /* Tenta a segunda fonte do catálogo. */
    }
  }
  try {
    const base = "https://v3-cinemeta.strem.io/";
    const show = choose(
      (
        await json(
          base +
            "catalog/series/top/search=" +
            encodeURIComponent(title) +
            ".json",
        )
      ).metas || [],
    );
    if (!show || !/^tt\d+$/.test(show.id)) return null;
    const seasons = {};
    let detail;
    try {
      detail = (await json(base + "meta/series/" + show.id + ".json")).meta;
    } catch {}
    for (const e of detail?.videos || []) {
      if (!Number.isInteger(e.season) || !Number.isInteger(e.episode)) continue;
      (seasons[e.season] ||= {})[e.episode] = {
        name: e.title,
        still: online(e.thumbnail),
        overview: String(e.overview || e.description || "").slice(0, 400),
        date: String(e.released || "").slice(0, 10),
      };
    }
    return {
      name: show.name,
      poster: online(show.poster),
      backdrop: online(show.background),
      overview: String(detail?.description || show.description || "").slice(
        0,
        650,
      ),
      year: yearOf(show.releaseInfo || show.year),
      seasons,
    };
  } catch {
    return null;
  }
}

// Keep identifiers and media rows private. Every public episode has a playable row.
export async function scanSeries(env, list, previous = {}, request = fetch) {
  const root = JSON.parse(env.CINECORP_READER).folder;
  const roots = (await list(env, root)).filter(
    (f) => folder(f) && normalize(f.name) === "series",
  );
  if (roots.length > 1) throw Error("duplicate series roots");
  const result = {
    shows: [],
    checked: Date.now(),
    rows: {},
    covers: {},
    metadata: {},
    issues: [],
  };
  if (!roots.length) {
    result.issues.push("Pasta Séries não encontrada no Drive.");
    return result;
  }
  const groups = (await list(env, roots[0].id)).filter(folder).sort(order);
  for (const group of groups) {
    const id = await fingerprint("series:" + group.id);
    const title = titleOf(group.name);
    const year = yearOf(group.name.slice(title.length));
    const files = [],
      pictures = new Map(),
      visited = new Set();
    async function walk(dir, hint, depth) {
      if (visited.has(dir.id)) return;
      visited.add(dir.id);
      const entries = (await list(env, dir.id)).sort(order);
      for (const file of entries) {
        if (folder(file)) {
          if (
            depth < 3 &&
            !/^(trailers?|samples?|bastidores|featurettes?)$/i.test(
              file.name.trim(),
            )
          )
            await walk(file, seasonNumber(file.name) ?? hint, depth + 1);
          continue;
        }
        const info = episodeNumber(file.name, hint);
        if (image(file)) {
          const key = /^(poster|capa|cover|folder)\./i.test(file.name)
            ? depth
              ? "season:" + hint
              : "poster"
            : /^(backdrop|banner|fanart|fundo)\./i.test(file.name)
              ? "backdrop"
              : info.episode
                ? info.season + ":" + info.episode
                : "";
          if (key && !pictures.has(key)) {
            const hash = await fingerprint("series-art:" + file.id);
            result.covers[hash] = file.id;
            pictures.set(key, "/api/series-cover/" + hash);
          }
        } else if (
          /\.(mp4|m4v|webm|mov|mkv|avi|srt|vtt)$/i.test(file.name) &&
          !/\b(sample|trailer|preview)\b/i.test(
            file.name.replace(/[._]/g, " "),
          ) &&
          Number(file.size) > 0 &&
          file.capabilities?.canDownload !== false
        )
          files.push({ file, ...info });
      }
    }
    await walk(group, seasonNumber(group.name) ?? 1, 0);
    const known = new Set(
      files.filter((f) => f.episode).map((f) => f.season + ":" + f.episode),
    );
    const source = new Map();
    const buckets = new Map();
    for (const f of files) {
      const subtitle = /\.(srt|vtt)$/i.test(f.file.name);
      if (!f.episode && !subtitle) {
        let n = 1;
        while (known.has(f.season + ":" + n)) n++;
        known.add(f.season + ":" + n);
        f.episode = n;
        result.issues.push(
          "Alguns episódios foram numerados pela ordem dos arquivos.",
        );
      }
      const name = f.episode
        ? "S" + f.season + "E" + f.episode + " - " + f.file.name
        : f.file.name;
      source.set(f.file.id, f);
      if (!buckets.has(f.season)) buckets.set(f.season, []);
      buckets.get(f.season).push({ ...f.file, name });
    }
    const scan = { rows: [] };
    for (const bucket of buckets.values()) {
      const part = await scanAnimeFolder(
        env,
        group.id,
        title,
        async () => bucket,
      );
      scan.rows.push(...part.rows);
    }
    if (!scan.rows.length) continue;
    const prior = previous[id];
    const identity = group.name.trim();
    const current =
      prior?.identity === identity ? structuredClone(prior) : null;
    const expired =
      !current ||
      current.v !== LOOKUP_VERSION ||
      Date.now() - current.at >
        (current.name && current.poster ? 86400000 : 900000);
    const found = expired ? await lookup(title, year, env, request) : null;
    const meta = (result.metadata[id] = found
      ? { ...found, identity, v: LOOKUP_VERSION, at: Date.now() }
      : {
          ...current,
          identity,
          v: current?.v || 0,
          at: expired ? Date.now() : current.at,
        });
    meta.seasons ||= {};
    const seasons = [
      ...new Set(scan.rows.map((r) => source.get(r.file).season)),
    ].sort((a, b) => a - b);
    if (meta.tmdbId)
      for (const season of seasons) {
        if (meta.seasons[season] || (meta.retry?.[season] || 0) > Date.now())
          continue;
        const detail = await fetchAnimeSeasonEpisodes(
          meta.tmdbId,
          season,
          env,
          request,
        );
        if (detail) meta.seasons[season] = detail;
        else {
          (meta.retry ||= {})[season] = Date.now() + 300000;
          if (current?.tmdbId === meta.tmdbId && current.seasons?.[season])
            meta.seasons[season] = current.seasons[season];
        }
      }
    const poster =
      pictures.get("poster") ||
      meta.poster ||
      pictures.get("season:" + seasons[0]) ||
      "";
    const backdrop = pictures.get("backdrop") || meta.backdrop || poster;
    const show = {
      id,
      title: meta.name || title,
      year: meta.year || year,
      rating: meta.rating,
      overview: meta.overview || "",
      poster,
      backdrop,
      seasons,
      episodes: [],
    };
    const best = new Map();
    for (const row of scan.rows) {
      const { season, episode, tail } = source.get(row.file);
      const key = season + ":" + episode;
      const data = meta.seasons[season]?.[episode] || {};
      const label = data.name || tail || "Episódio " + episode;
      const ep = {
        id: row.movie.id,
        episode,
        season,
        seriesId: id,
        isSeries: true,
        title: label,
        episodeTitle: label,
        overview: data.overview || "",
        date: data.date || "",
        quality: row.movie.quality,
        minutes: row.movie.minutes || data.runtime || null,
        avi: row.movie.avi,
        addedAt: row.movie.addedAt,
        roomDirect: row.movie.roomDirect,
        still:
          pictures.get(key) ||
          sharpStill(data.still) ||
          pictures.get("season:" + season) ||
          backdrop,
        subtitleCount: row.subtitles.length,
      };
      const old = best.get(key);
      if (old) {
        const prior = result.rows[old.id];
        const subtitles = [
          ...new Map(
            [...prior.subtitles, ...row.subtitles].map((s) => [s.id, s]),
          ).values(),
        ];
        if ((old.quality || 0) >= (ep.quality || 0)) {
          prior.subtitles = subtitles;
          old.subtitleCount = subtitles.length;
          continue;
        }
        row.subtitles = subtitles;
        ep.subtitleCount = subtitles.length;
        delete result.rows[old.id];
      }
      best.set(key, ep);
      row.movie = {
        ...ep,
        title: show.title + " · " + label,
        poster,
        backdrop,
        genres: ["Série"],
      };
      result.rows[ep.id] = row;
    }
    show.episodes = [...best.values()].sort(
      (a, b) => a.season - b.season || a.episode - b.episode,
    );
    result.shows.push(show);
  }
  result.issues = [...new Set(result.issues)];
  return result;
}
