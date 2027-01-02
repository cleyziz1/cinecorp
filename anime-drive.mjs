import { fingerprint } from "./inventory.mjs";

const safeId = /^[\w-]{10,128}$/;
const folderMime = "application/vnd.google-apps.folder";
const videoExt = /\.(mp4|m4v|mkv|avi|webm|mov)$/i;
const subExt = /\.(srt|vtt)$/i;
const imageExt = /\.(jpe?g|png|webp)$/i;
const coverNames = /^(capa|poster|cover|folder|thumb|thumbnail|art)\./i;
const backdropNames = /^(fundo|backdrop|banner|fanart|hero|wall|wallpaper)\./i;

export function extractFolderId(input) {
  if (typeof input !== "string") return null;
  const trimmed = input.trim();
  if (!trimmed || trimmed.length > 500) return null;
  if (safeId.test(trimmed)) return trimmed;
  try {
    const url = new URL(trimmed);
    if (
      url.protocol !== "https:" ||
      !/(^|\.)drive\.google\.com$/i.test(url.hostname)
    )
      return null;
    const m =
      /\/folders\/([\w-]{10,128})/i.exec(url.pathname) ||
      /\/drive\/u\/\d+\/folders\/([\w-]{10,128})/i.exec(url.pathname);
    const id = m?.[1] || url.searchParams.get("id");
    return id && safeId.test(id) ? id : null;
  } catch {
    return null;
  }
}

export function cleanAnimeTitle(raw) {
  return (
    String(raw || "")
      .replace(/\.[a-z0-9]{2,4}$/i, "")
      .replace(/\[[^\]]*]/g, " ")
      .replace(
        /\(\s*(?:cr|nf|hidive|amz|dsnp|fun|sub|dub|\d{3,4}p|4k|av1|aac(?:\d+\s*\d+)?|dublado|legendado|dual|bd|web(?:[- ]?dl|rip)?|bluray|hevc|x26[45]|full\s*hd|hd|sd|\s)+\)/gi,
        " ",
      )
      .replace(/[._]+/g, " ")
      .replace(
        /\b(?:s0*\d{1,2}(?:e0*\d{1,4})?|season\s*0*\d{1,2}|temporada\s*0*\d{1,2}|vostfr|multi(?:sub|audio)?|msubs?|web(?:[- ]?dl|rip)?|blu[ -]?ray|brrip|remux|dual(?:\s+audio)?|dublado|legendado|x26[45]|h\.?26[45]|hevc|av1|aac(?:\d+\s*\d+)?|flac|10bit|cr|nf|[248]k|(?:480|720|1080|1440|2160)p)\b/gi,
        " ",
      )
      .replace(/\(\s*\)/g, " ")
      .replace(/\s*-[A-Za-z0-9]+-[A-Za-z0-9]+\s*$/g, "")
      .replace(
        /\s*-(?:Tsundere-Raws|ToonsHub|SubsPlease|Erai-raws|Judas|ASW|EMBER|HorribleSubs|Yameii|LostYears)\b.*$/gi,
        "",
      )
      .replace(/\s*-\s*$/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 120) || "Anime"
  );
}

export function detectSeasonNumber(name) {
  const s = String(name || "").trim();
  const patterns = [
    /(?:temporada|season|temp|parte|part|cour)\s*0*(\d{1,2})\b/i,
    /\b0*(\d{1,2})\s*(?:ª|a|st|nd|rd|th)?\s*(?:temporada|season)\b/i,
    /\b[st]0*(\d{1,2})\b/i,
  ];
  for (const re of patterns) {
    const m = re.exec(s);
    if (m) return Number(m[1]) || 1;
  }
  return null;
}

export function parseEpisodeInfo(
  filename,
  fallbackSeason = 1,
  fallbackIndex = 1,
) {
  const base = String(filename || "").replace(videoExt, "");
  const cleaned = base
    .replace(/\[[^\]]*]/g, " ")
    .replace(/(\d{3,4}p|\b4k\b|\bx26[45]\b|\bh\.?26[45]\b|\b10bit\b)/gi, " ")
    .replace(/[._]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  let season = fallbackSeason;
  let episode = null;
  let rest = "";

  // S01E02 / T01E02 / 1x02
  let m = /\b(?:s|t)0*(\d{1,2})\s*e(?:p)?\s*0*(\d{1,4})\b/i.exec(cleaned);
  if (m) {
    season = Number(m[1]) || fallbackSeason;
    episode = Number(m[2]);
    rest = cleaned.slice(m.index + m[0].length);
  } else if ((m = /\b0*(\d{1,2})\s*x\s*0*(\d{1,4})\b/i.exec(cleaned))) {
    season = Number(m[1]) || fallbackSeason;
    episode = Number(m[2]);
    rest = cleaned.slice(m.index + m[0].length);
  } else if (
    (m = /\b(?:epis[oó]dio|episode|ep\.?|cap\.?)\s*0*(\d{1,4})\b/i.exec(
      cleaned,
    ))
  ) {
    episode = Number(m[1]);
    rest = cleaned.slice(m.index + m[0].length);
  } else if ((m = /(?:^|\s)[-#]\s*0*(\d{1,4})(?:\b|$)/.exec(cleaned))) {
    episode = Number(m[1]);
    rest = cleaned.slice(m.index + m[0].length);
  } else if ((m = /\be0*(\d{1,4})\b/i.exec(cleaned))) {
    episode = Number(m[1]);
    rest = cleaned.slice(m.index + m[0].length);
  } else {
    // Último número isolado (ignorando anos como 1999/2025)
    const nums = [...cleaned.matchAll(/\b(\d{1,4})\b/g)].filter((x) => {
      const n = Number(x[1]);
      return n > 0 && !(n >= 1950 && n <= 2035 && x[1].length === 4);
    });
    if (nums.length) {
      const pick = nums[nums.length - 1];
      episode = Number(pick[1]);
      rest = cleaned.slice(pick.index + pick[0].length);
    }
  }

  if (!episode || !Number.isFinite(episode)) episode = fallbackIndex;

  const extra = cleanAnimeTitle(rest)
    .replace(/^[-–—:·.\s]+/, "")
    .replace(/\b(?:dublado|legendado|dual|pt[- ]?br|final|ova|special)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();

  const subtitleLabel =
    extra && extra.length >= 2 && extra.toLowerCase() !== "anime"
      ? extra.slice(0, 80)
      : "";

  return {
    season,
    episode,
    title: subtitleLabel
      ? `Episódio ${episode} · ${subtitleLabel}`
      : `Episódio ${episode}`,
    episodeTitle: subtitleLabel,
  };
}

function qualityFromFile(f) {
  const height = Number(f.videoMediaMetadata?.height) || 0;
  const width = Number(f.videoMediaMetadata?.width) || 0;
  const fromName =
    Number(f.name?.match(/(?:^|\D)(480|720|1080|1440|2160|4320)p/i)?.[1]) ||
    (/\b4k\b/i.test(f.name || "") ? 2160 : 0);
  const fromWidth =
    width >= 3800 ? 2160 : width >= 1900 ? 1080 : width >= 1260 ? 720 : 0;
  return height || width ? Math.max(height, fromWidth) : fromName;
}

function languageLabel(name) {
  if (/[._-](pt[-_]?br|por|portugu[eê]s|bra?)\./i.test(name))
    return "Português";
  if (/[._-](eng|en|ingl[eê]s)\./i.test(name)) return "Inglês";
  if (/[._-](es|spa|esp|espanhol)\./i.test(name)) return "Espanhol";
  if (/[._-](ja|jp|jpn|japon[eê]s)\./i.test(name)) return "Japonês";
  return "";
}

function stem(name) {
  return String(name || "")
    .replace(/\.[^.]+$/, "")
    .replace(
      /[._-](pt[-_]?br|por|portugu[eê]s|bra?|eng|en|ingl[eê]s|es|spa|esp|espanhol|ja|jp|jpn|japon[eê]s|forced|sdh|cc)$/i,
      "",
    )
    .replace(/\[[^\]]*]/g, "")
    .toLowerCase()
    .replace(/[._\s-]+/g, " ")
    .trim();
}

function isVideo(f) {
  return (
    safeId.test(f.id) &&
    Number(f.size) > 0 &&
    f.capabilities?.canDownload !== false &&
    videoExt.test(f.name || "") &&
    (f.mimeType?.startsWith("video/") ||
      f.mimeType === "application/octet-stream" ||
      f.mimeType === "application/x-matroska" ||
      !f.mimeType)
  );
}

function isSubtitle(f) {
  const size = Number(f.size);
  return (
    safeId.test(f.id) &&
    size > 0 &&
    size <= 3e6 &&
    f.capabilities?.canDownload !== false &&
    subExt.test(f.name || "")
  );
}

function isImage(f) {
  const size = Number(f.size);
  return (
    safeId.test(f.id) &&
    size > 0 &&
    size <= 12e6 &&
    f.capabilities?.canDownload !== false &&
    imageExt.test(f.name || "") &&
    (f.mimeType?.startsWith("image/") || !f.mimeType)
  );
}

export function matchSubtitles(episodes, subFiles) {
  const byStem = new Map();
  const bySeasonEp = new Map();
  for (const ep of episodes) {
    const s = stem(ep.fileName);
    if (s) byStem.set(s, ep);
    const key = `${ep.season}:${ep.episode}`;
    if (!bySeasonEp.has(key)) bySeasonEp.set(key, ep);
  }

  for (const f of subFiles) {
    if (!isSubtitle(f)) continue;
    const base = f.name.replace(subExt, "");
    let target = episodes.find(
      (ep) => base === ep.fileId || base.startsWith(ep.fileId + "."),
    );
    if (!target) target = byStem.get(stem(f.name));
    if (!target) {
      const info = parseEpisodeInfo(f.name.replace(subExt, ".mp4"), 1, 0);
      if (info.episode > 0) {
        target = bySeasonEp.get(`${info.season}:${info.episode}`);
        if (!target) {
          const sameEp = episodes.filter((ep) => ep.episode === info.episode);
          if (sameEp.length === 1) target = sameEp[0];
        }
      }
    }
    if (!target) continue;
    const lang = languageLabel(f.name);
    const ext = f.name.split(".").pop().toUpperCase();
    const label = lang ? `${lang} (${ext})` : f.name;
    if (!target.subtitles.some((s) => s.id === f.id)) {
      target.subtitles.push({ id: f.id, name: f.name, label });
    }
  }
  // Ordena Português primeiro
  for (const ep of episodes) {
    ep.subtitles.sort((a, b) => {
      const ap = a.label.startsWith("Português") ? 0 : 1;
      const bp = b.label.startsWith("Português") ? 0 : 1;
      return ap - bp || a.label.localeCompare(b.label, "pt-BR");
    });
  }
}

export async function scanAnimeFolder(
  env,
  folderId,
  folderName,
  listChildren,
  meta = {},
) {
  if (!safeId.test(folderId)) throw Error("folder");
  const rootFiles = await listChildren(env, folderId);

  const videos = [];
  const subs = [];
  let posterId = null;
  let backdropId = null;
  let fallbackCoverId = null;

  for (const f of rootFiles) {
    if (isImage(f)) {
      if (!posterId && coverNames.test(f.name)) posterId = f.id;
      else if (!backdropId && backdropNames.test(f.name)) backdropId = f.id;
      else if (!fallbackCoverId) fallbackCoverId = f.id;
    } else if (isSubtitle(f)) {
      subs.push(f);
    } else if (isVideo(f)) {
      videos.push({ file: f, seasonHint: 1 });
    }
  }

  // Lê subpastas (Temporada 1, Season 2, _Legendas, etc.) — 1 nível de profundidade
  const subfolders = rootFiles
    .filter((f) => f.mimeType === folderMime && safeId.test(f.id))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR", { numeric: true }));

  for (const sub of subfolders.slice(0, 24)) {
    const isSubFolder =
      /^_?legendas?/i.test(sub.name) || /^subtitles?$/i.test(sub.name);
    const detectedSeason = detectSeasonNumber(sub.name);
    const items = await listChildren(env, sub.id);
    for (const f of items) {
      if (isSubtitle(f)) {
        subs.push(f);
      } else if (!isSubFolder && isImage(f)) {
        if (!posterId && coverNames.test(f.name)) posterId = f.id;
        else if (!backdropId && backdropNames.test(f.name)) backdropId = f.id;
      } else if (!isSubFolder && isVideo(f)) {
        videos.push({ file: f, seasonHint: detectedSeason || 1 });
      }
    }
  }

  if (!posterId && fallbackCoverId) posterId = fallbackCoverId;

  // Ordenação natural dos arquivos para fallback de numeração
  videos.sort(
    (a, b) =>
      a.seasonHint - b.seasonHint ||
      a.file.name.localeCompare(b.file.name, "pt-BR", { numeric: true }),
  );

  const animeId = await fingerprint("anime-folder:" + folderId);
  const title = cleanAnimeTitle(meta.title || folderName);
  const poster = posterId ? `/api/anime-cover/${posterId}` : meta.poster || "";
  const backdrop = backdropId
    ? `/api/anime-cover/${backdropId}`
    : meta.backdrop || poster;

  const episodes = [];
  const seenPerSeason = new Map();
  for (const { file, seasonHint } of videos) {
    const nextIdx = (seenPerSeason.get(seasonHint) || 0) + 1;
    seenPerSeason.set(seasonHint, nextIdx);
    const info = parseEpisodeInfo(file.name, seasonHint, nextIdx);
    const epId = await fingerprint(file.id);
    const avi = /\.avi$/i.test(file.name);
    const mime =
      file.mimeType && file.mimeType.startsWith("video/")
        ? file.mimeType
        : /\.webm$/i.test(file.name)
          ? "video/webm"
          : /\.mkv$/i.test(file.name)
            ? "video/x-matroska"
            : "video/mp4";
    const quality = qualityFromFile(file);
    const minutes =
      Math.round(Number(file.videoMediaMetadata?.durationMillis) / 60000) ||
      null;
    const addedAt = Date.parse(file.createdTime) || Date.now();

    episodes.push({
      id: epId,
      fileId: file.id,
      fileName: file.name,
      season: info.season,
      episode: info.episode,
      title: info.title,
      episodeTitle: info.episodeTitle,
      mimeType: mime,
      quality,
      minutes,
      bytes: Number(file.size) || 0,
      avi,
      addedAt,
      revision: file.md5Checksum || file.modifiedTime || file.size,
      subtitles: [],
    });
  }

  // Deduplica episódios que possam ter o mesmo ID e ordena por temporada e episódio
  const unique = new Map();
  for (const ep of episodes) {
    if (!unique.has(ep.id)) unique.set(ep.id, ep);
  }
  const sorted = [...unique.values()].sort(
    (a, b) =>
      a.season - b.season ||
      a.episode - b.episode ||
      a.fileName.localeCompare(b.fileName, "pt-BR", { numeric: true }),
  );

  matchSubtitles(sorted, subs);

  const seasonsSet = new Set(sorted.map((ep) => ep.season));
  const seasons = [...seasonsSet].sort((a, b) => a - b);

  const coverIds = [posterId, backdropId].filter(Boolean);

  return {
    anime: {
      id: animeId,
      folderId,
      title,
      poster,
      backdrop,
      overview: meta.overview || "",
      year: meta.year || "",
      language: meta.language || "",
      source: meta.source || "drive",
      seasons,
      episodeCount: sorted.length,
      subtitleCount: sorted.reduce((n, ep) => n + ep.subtitles.length, 0),
      episodes: sorted.map((ep) => ({
        id: ep.id,
        season: ep.season,
        episode: ep.episode,
        title: ep.title,
        episodeTitle: ep.episodeTitle,
        quality: ep.quality,
        minutes: ep.minutes,
        overview: ep.overview || meta.overview || "",
        avi: ep.avi,
        subtitles: ep.subtitles,
        poster,
        backdrop,
        genres: ["Anime"],
        animeId,
        animeTitle: title,
        roomDirect: !ep.avi,
        isAnime: true,
        addedAt: ep.addedAt,
        bytes: ep.bytes,
      })),
    },
    rows: sorted.map((ep) => ({
      movie: {
        id: ep.id,
        title: `${title} · ${ep.title}`,
        year: meta.year || "",
        quality: ep.quality,
        minutes: ep.minutes,
        genres: ["Anime"],
        overview:
          meta.overview ||
          `${title} — Temporada ${ep.season}, Episódio ${ep.episode}.`,
        poster,
        backdrop,
        avi: ep.avi,
        roomDirect: !ep.avi,
        isAnime: true,
        animeId,
        animeTitle: title,
        season: ep.season,
        episode: ep.episode,
        episodeTitle: ep.episodeTitle,
        addedAt: ep.addedAt,
        bytes: ep.bytes,
      },
      file: ep.fileId,
      format: ep.mimeType,
      revision: ep.revision,
      subtitles: ep.subtitles,
      compat: null,
      audio: null,
      story: null,
    })),
    coverIds,
  };
}

export async function fetchAnimeMetadata(title, env = {}, request = fetch) {
  const clean = cleanAnimeTitle(title);
  if (!clean || clean === "Anime") return null;
  const token = env.TMDB_TOKEN?.trim();

  // 1. TMDB (pt-BR) — mesma fonte usada nos filmes
  if (token) {
    try {
      const url =
        "https://api.themoviedb.org/3/search/tv?" +
        new URLSearchParams({
          query: clean,
          language: "pt-BR",
          include_adult: "false",
        });
      const r = await request(url, {
        headers: { Authorization: "Bearer " + token },
        redirect: "manual",
        signal: AbortSignal.timeout(5000),
      });
      if (r.ok) {
        const data = await r.json();
        const rows = Array.isArray(data?.results) ? data.results : [];
        if (rows.length) {
          // Prioriza animação (gênero 16 no TMDB)
          const match =
            rows.find(
              (x) => Array.isArray(x.genre_ids) && x.genre_ids.includes(16),
            ) || rows[0];
          const poster = match.poster_path
            ? `https://image.tmdb.org/t/p/w500${match.poster_path}`
            : "";
          const backdrop = match.backdrop_path
            ? `https://image.tmdb.org/t/p/w1280${match.backdrop_path}`
            : poster;
          const year = String(match.first_air_date || "").slice(0, 4);
          const overview = String(match.overview || "")
            .trim()
            .slice(0, 600);
          const rating =
            Number(match.vote_average) > 0
              ? Number(match.vote_average).toFixed(1)
              : "";
          if (poster || overview) {
            return {
              source: "TMDB",
              tmdbId: match.id || null,
              poster,
              backdrop,
              overview,
              year: /^\d{4}$/.test(year) ? year : "",
              rating,
            };
          }
        }
      }
    } catch {
      /* fallback para Cinemeta */
    }
  }

  // 2. Fallback público: Cinemeta (sem chave)
  try {
    const url =
      "https://v3-cinemeta.strem.io/catalog/series/top/search=" +
      encodeURIComponent(clean) +
      ".json";
    const r = await request(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(5000),
    });
    if (r.ok) {
      const data = await r.json();
      const metas = Array.isArray(data?.metas) ? data.metas : [];
      if (metas.length) {
        const norm = (s) =>
          String(s || "")
            .normalize("NFD")
            .replace(/\p{M}/gu, "")
            .toLowerCase()
            .trim();
        const target = norm(clean);
        const match = metas.find((m) => norm(m.name) === target) || metas[0];
        const poster =
          typeof match.poster === "string" && /^https:\/\//.test(match.poster)
            ? match.poster
            : "";
        const backdrop =
          typeof match.background === "string" &&
          /^https:\/\//.test(match.background)
            ? match.background
            : poster;
        const yearMatch = /\b(19|20)\d{2}\b/.exec(
          String(match.releaseInfo || match.year || ""),
        );
        const overview = String(match.description || "")
          .trim()
          .slice(0, 600);
        if (poster || overview) {
          return {
            source: "Cinemeta",
            poster,
            backdrop,
            overview,
            year: yearMatch?.[0] || "",
            rating: "",
          };
        }
      }
    }
  } catch {
    /* sem metadados externos */
  }
  return null;
}

export async function fetchAnimeSeasonEpisodes(
  tmdbId,
  seasonNumber,
  env = {},
  request = fetch,
) {
  const token = env.TMDB_TOKEN?.trim();
  if (!token || !tmdbId || !Number.isInteger(seasonNumber)) return null;
  try {
    const url = `https://api.themoviedb.org/3/tv/${tmdbId}/season/${seasonNumber}?language=pt-BR`;
    const r = await request(url, {
      headers: { Authorization: "Bearer " + token },
      redirect: "manual",
      signal: AbortSignal.timeout(5000),
    });
    if (!r.ok) return null;
    const data = await r.json();
    const eps = Array.isArray(data?.episodes) ? data.episodes : [];
    const map = {};
    for (const ep of eps) {
      if (!Number.isInteger(ep.episode_number)) continue;
      map[ep.episode_number] = {
        name: String(ep.name || "")
          .trim()
          .slice(0, 120),
        still: ep.still_path
          ? `https://image.tmdb.org/t/p/w300${ep.still_path}`
          : "",
        overview: String(ep.overview || "")
          .trim()
          .slice(0, 400),
        runtime: Number(ep.runtime) || null,
        date: String(ep.air_date || "").slice(0, 10),
      };
    }
    return map;
  } catch {
    return null;
  }
}

export async function scanAnimes(
  env,
  extraFolders = [],
  listChildren,
  getFolderInfo,
  metaCache = {},
) {
  const rootId = JSON.parse(env.CINECORP_READER).folder;
  const issues = [];
  const animes = [];
  const episodesById = {};
  const covers = {};
  const seenFolders = new Set();

  // 1. Procura a pasta "Animes" dentro de Cine pompeia
  let autoFolders = [];
  try {
    const rootItems = await listChildren(env, rootId);
    const animesRoot = rootItems.find(
      (f) =>
        f.mimeType === folderMime &&
        /^animes$/i.test(f.name.trim()) &&
        safeId.test(f.id),
    );
    if (animesRoot) {
      const subItems = await listChildren(env, animesRoot.id);
      const collected = [];
      for (const f of subItems) {
        if (f.mimeType !== folderMime || !safeId.test(f.id)) continue;
        const trimmed = f.name.trim();
        if (/^(?:legendados?|sub)$/i.test(trimmed)) {
          const legItems = await listChildren(env, f.id);
          for (const lf of legItems) {
            if (lf.mimeType === folderMime && safeId.test(lf.id)) {
              collected.push({
                id: lf.id,
                name: lf.name,
                language: "Legendado",
                source: "drive",
              });
            }
          }
        } else if (/^(?:dublados?|dub)$/i.test(trimmed)) {
          const dubItems = await listChildren(env, f.id);
          for (const df of dubItems) {
            if (df.mimeType === folderMime && safeId.test(df.id)) {
              collected.push({
                id: df.id,
                name: df.name,
                language: "Dublado",
                source: "drive",
              });
            }
          }
        } else {
          collected.push({
            id: f.id,
            name: f.name,
            language: /\blegendado\b/i.test(trimmed)
              ? "Legendado"
              : /\bdublado\b/i.test(trimmed)
                ? "Dublado"
                : "",
            source: "drive",
          });
        }
      }
      autoFolders = collected;
    }
  } catch (e) {
    issues.push(
      "Não foi possível ler a pasta Animes: " + (e.message || "erro"),
    );
  }

  // 2. Combina com pastas importadas diretamente pelo usuário (prioridade para o que o usuário adicionou)
  const queue = [
    ...extraFolders.map((item) => ({
      id: item.folderId,
      name: item.title || "",
      poster: item.poster || "",
      overview: item.overview || "",
      year: item.year || "",
      language: item.language || "",
      source: "import",
    })),
    ...autoFolders,
  ];

  for (const item of queue) {
    if (!safeId.test(item.id) || seenFolders.has(item.id)) continue;
    seenFolders.add(item.id);
    try {
      let folderName = item.name;
      if (!folderName && getFolderInfo) {
        const info = await getFolderInfo(env, item.id);
        folderName = info?.name || "Anime";
      }
      const cleanName = cleanAnimeTitle(item.name || folderName);
      const cachedMeta = metaCache[item.id] || null;
      const scanned = await scanAnimeFolder(
        env,
        item.id,
        folderName || "Anime",
        listChildren,
        {
          title: item.name || folderName,
          poster: item.poster || cachedMeta?.poster || "",
          backdrop: cachedMeta?.backdrop || "",
          overview: item.overview || cachedMeta?.overview || "",
          year: item.year || cachedMeta?.year || "",
          language: item.language,
          source: item.source,
        },
      );
      // Busca capa/sinopse automaticamente quando a pasta não tem capa.jpg local
      // ou quando o cache ainda não possui tmdbId (para buscar capas/títulos dos episódios)
      const needsMetaRefresh =
        !cachedMeta ||
        Date.now() - (cachedMeta.at || 0) >= 86400000 ||
        (cachedMeta.source === "TMDB" && !cachedMeta.tmdbId);
      if (
        !scanned.anime.poster ||
        !scanned.anime.overview ||
        !scanned.anime.year ||
        (needsMetaRefresh && !scanned.anime.tmdbId)
      ) {
        const fetched = !needsMetaRefresh
          ? cachedMeta
          : await fetchAnimeMetadata(cleanName, env);
        if (fetched) {
          metaCache[item.id] = { ...fetched, at: Date.now() };
          if (!scanned.anime.poster && fetched.poster) {
            scanned.anime.poster = fetched.poster;
            for (const ep of scanned.anime.episodes) ep.poster = fetched.poster;
            for (const row of scanned.rows) row.movie.poster = fetched.poster;
          }
          if (
            (!scanned.anime.backdrop ||
              scanned.anime.backdrop === scanned.anime.poster) &&
            fetched.backdrop
          ) {
            scanned.anime.backdrop = fetched.backdrop;
            for (const ep of scanned.anime.episodes)
              ep.backdrop = fetched.backdrop;
            for (const row of scanned.rows)
              row.movie.backdrop = fetched.backdrop;
          }
          if (!scanned.anime.overview && fetched.overview) {
            scanned.anime.overview = fetched.overview;
            for (const row of scanned.rows)
              row.movie.overview = fetched.overview;
          }
          if (!scanned.anime.year && fetched.year) {
            scanned.anime.year = fetched.year;
            for (const row of scanned.rows) row.movie.year = fetched.year;
          }
          if (fetched.rating) scanned.anime.rating = fetched.rating;
          if (fetched.tmdbId) scanned.anime.tmdbId = fetched.tmdbId;
        }
      }
      // Enriquece cada episódio com capa (still) e título oficial da temporada no TMDB
      const effectiveTmdbId =
        metaCache[item.id]?.tmdbId || scanned.anime.tmdbId || null;
      if (effectiveTmdbId && scanned.anime.seasons?.length) {
        const seasonMetaCache = (metaCache[item.id] ||= {});
        const seasonsMap = (seasonMetaCache.seasons ||= {});
        for (const sNum of scanned.anime.seasons) {
          let epMeta = seasonsMap[sNum];
          if (!epMeta || Date.now() - (epMeta._at || 0) > 86400000) {
            const fetchedSeason = await fetchAnimeSeasonEpisodes(
              effectiveTmdbId,
              sNum,
              env,
            );
            if (fetchedSeason) {
              epMeta = { ...fetchedSeason, _at: Date.now() };
              seasonsMap[sNum] = epMeta;
            }
          }
          if (!epMeta) continue;
          for (const ep of scanned.anime.episodes) {
            if (ep.season !== sNum) continue;
            const info = epMeta[ep.episode];
            if (!info) continue;
            if (!ep.still && info.still) ep.still = info.still;
            if (!ep.episodeTitle && info.name) {
              const generic =
                info.name.trim().toLowerCase() === `episódio ${ep.episode}`;
              ep.episodeTitle = generic ? `Episódio ${ep.episode}` : info.name;
              ep.title = generic
                ? `Episódio ${ep.episode}`
                : `Episódio ${ep.episode} · ${info.name}`;
            }
            if (!ep.minutes && info.runtime) ep.minutes = info.runtime;
            if (!ep.overview && (info.overview || scanned.anime.overview)) {
              ep.overview = info.overview || scanned.anime.overview;
            }
            const row = scanned.rows.find((r) => r.movie.id === ep.id);
            if (row) {
              if (!row.movie.episodeTitle && info.name) {
                const generic =
                  info.name.trim().toLowerCase() === `episódio ${ep.episode}`;
                row.movie.episodeTitle = generic
                  ? `Episódio ${ep.episode}`
                  : info.name;
                row.movie.title = generic
                  ? `${scanned.anime.title} · Episódio ${ep.episode}`
                  : `${scanned.anime.title} · Episódio ${ep.episode} · ${info.name}`;
              }
              if (!row.movie.minutes && info.runtime)
                row.movie.minutes = info.runtime;
              if (info.overview) row.movie.overview = info.overview;
            }
          }
        }
      }
      if (scanned.anime.episodeCount === 0) {
        issues.push(
          `${scanned.anime.title}: nenhum vídeo encontrado na pasta.`,
        );
      }
      animes.push(scanned.anime);
      for (const row of scanned.rows) {
        episodesById[row.movie.id] = row;
      }
      for (const cid of scanned.coverIds) {
        covers[cid] = true;
      }
    } catch (e) {
      issues.push(
        `Falha ao ler pasta ${item.name || item.id}: ${e.message || "acesso negado"}`,
      );
    }
  }

  // Ordena por título e, quando houver duas versões, coloca Dublado e Legendado lado a lado
  const langOrder = (l) => (l === "Dublado" ? 0 : l === "Legendado" ? 2 : 1);
  animes.sort(
    (a, b) =>
      a.title.localeCompare(b.title, "pt-BR") ||
      langOrder(a.language) - langOrder(b.language),
  );

  return {
    checked: Date.now(),
    animes,
    episodesById,
    covers,
    issues,
    metaCache,
  };
}
