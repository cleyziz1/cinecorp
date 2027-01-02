import { scanSeries } from "./series-drive.mjs";
import { reconcile } from "./inventory.mjs";
import { converted } from "./drive.mjs";
import { Metadata } from "./metadata.mjs";
import {
  extractFolderId,
  scanAnimes,
  scanAnimeFolder,
  fetchAnimeMetadata,
} from "./anime-drive.mjs";
import hints from "./src/audioHints.json" with { type: "json" };
const api = "https://www.googleapis.com/drive/v3/files";
const safe = /^[\w-]{10,128}$/;
let cached;
async function get(env, url, options = {}) {
  const { client_id, client_secret, refresh_token } = JSON.parse(
    env.CINECORP_READER,
  );
  if (!cached || cached.client_id !== client_id || Date.now() >= cached.until) {
    const r = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      body: new URLSearchParams({
        client_id,
        client_secret,
        refresh_token,
        grant_type: "refresh_token",
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) throw Error("oauth");
    const a = await r.json();
    cached = {
      client_id,
      token: a.access_token,
      until: Date.now() + Math.min(3000, a.expires_in - 90) * 1000,
    };
  }
  const r = await fetch(url, {
    ...options,
    headers: { ...options.headers, Authorization: "Bearer " + cached.token },
    redirect: "manual",
  });
  if (r.status === 401) cached = null;
  if (!r.ok && r.status !== 416) {
    await r.body?.cancel();
    throw Error("drive" + r.status);
  }
  return r;
}
export async function children(env, folder, read = get) {
  if (!safe.test(folder)) throw Error("folder");
  const all = [],
    seen = new Set();
  let pageToken = "";
  do {
    if (seen.has(pageToken) || seen.size >= 10) throw Error("page");
    seen.add(pageToken);
    const params = new URLSearchParams({
      q: "'" + folder + "' in parents and trashed=false",
      fields:
        "nextPageToken,incompleteSearch,files(id,name,mimeType,size,createdTime,modifiedTime,md5Checksum,videoMediaMetadata,capabilities(canDownload))",
      pageSize: "1000",
      ...(pageToken ? { pageToken } : {}),
    });
    const data = await (
      await read(env, api + "?" + params, {
        signal: AbortSignal.timeout(10000),
      })
    ).json();
    if (data.incompleteSearch || !Array.isArray(data.files))
      throw Error("page");
    all.push(...data.files);
    pageToken = data.nextPageToken;
  } while (pageToken);
  return all;
}
export async function getFileMeta(env, fileId, read = get) {
  if (!safe.test(fileId)) throw Error("folder");
  const params = new URLSearchParams({
    fields: "id,name,mimeType,capabilities(canDownload)",
  });
  const r = await read(env, api + "/" + fileId + "?" + params, {
    signal: AbortSignal.timeout(8000),
  });
  return r.json();
}
export async function coverStream(env, fileId, signal, read = get) {
  if (!safe.test(fileId)) return new Response(null, { status: 404 });
  const r = await read(env, api + "/" + fileId + "?alt=media", { signal });
  if (!r.ok) {
    await r.body?.cancel();
    return new Response(null, { status: 404 });
  }
  const type = r.headers.get("content-type");
  const safeType =
    type && /^image\/(jpeg|png|webp|gif)$/i.test(type.split(";")[0].trim())
      ? type
      : "image/jpeg";
  return new Response(r.body, {
    status: 200,
    headers: {
      "content-type": safeType,
      "x-content-type-options": "nosniff",
      "cache-control": "public, max-age=3600",
    },
  });
}
export async function scan(env, previous = {}) {
  const root = JSON.parse(env.CINECORP_READER).folder;
  const files = await children(env, root);
  const originals = files.filter(
    (f) =>
      f.mimeType.startsWith("video/") ||
      f.mimeType === "application/octet-stream" ||
      f.mimeType === "application/x-matroska",
  );
  const assets = new Map(),
    byFile = new Map(originals.map((f) => [f.id, f]));
  const fields = [
    ["_Áudio Cine Pompeia", "audio", ".pt-BR.m4a"],
    ["_Vídeo compatível Cine Pompeia", "compat", ".compat.mp4"],
    ["_Previews Cine Pompeia", "story", ".storyboard.jpg"],
  ];
  await Promise.all(
    fields.map(async ([name, field, end]) => {
      const folder = files.find(
        (f) =>
          f.name === name &&
          f.mimeType === "application/vnd.google-apps.folder",
      );
      if (!folder) return;
      for (const f of await children(env, folder.id)) {
        if (
          !safe.test(f.id) ||
          !f.name.endsWith(end) ||
          !Number(f.size) ||
          f.capabilities?.canDownload === false
        )
          continue;
        const id = f.name.slice(0, -end.length),
          source = byFile.get(id);
        if (
          !source ||
          Date.parse(f.modifiedTime) < Date.parse(source.modifiedTime) ||
          !/^(video\/mp4|audio\/[\w.+-]+|image\/jpeg|application\/octet-stream)$/.test(
            f.mimeType,
          )
        )
          continue;
        const record = assets.get(id) || {};
        record[field] = f.id;
        assets.set(id, record);
      }
    }),
  );
  // Reconhece legendas .srt e .vtt na raiz da pasta ou em "_Legendas Cine Pompeia".
  const subFolder = files.find(
    (f) =>
      f.name === "_Legendas Cine Pompeia" &&
      f.mimeType === "application/vnd.google-apps.folder",
  );
  const subCandidates = [
    ...files.filter((f) => /\.(srt|vtt)$/i.test(f.name)),
    ...(subFolder
      ? (await children(env, subFolder.id)).filter((f) =>
          /\.(srt|vtt)$/i.test(f.name),
        )
      : []),
  ];
  if (subCandidates.length) {
    const stem = (name) =>
      String(name || "")
        .replace(/\.[^.]+$/, "")
        .replace(/[._-](pt[-_]?br|por|portugu[eê]s|eng|en|es|spa)$/i, "")
        .toLowerCase()
        .trim();
    const byStem = new Map();
    for (const f of originals) {
      const key = stem(f.name);
      if (key) byStem.set(key, f.id);
    }
    for (const f of subCandidates) {
      const size = Number(f.size);
      if (
        !safe.test(f.id) ||
        !size ||
        size > 2e6 ||
        f.capabilities?.canDownload === false
      )
        continue;
      const base = f.name.replace(/\.(srt|vtt)$/i, "");
      const directId = originals.find(
        (v) => base === v.id || base.startsWith(v.id + "."),
      )?.id;
      const matchedId = directId || byStem.get(stem(f.name));
      if (!matchedId) continue;
      const record = assets.get(matchedId) || {};
      const subs = record.subtitles || [];
      if (!subs.some((s) => s.id === f.id)) {
        const lang = /\.(pt[-_]?br|por|portugu[eê]s)\./i.test(f.name)
          ? "Português"
          : /\.(eng|en)\./i.test(f.name)
            ? "Inglês"
            : /\.(es|spa)\./i.test(f.name)
              ? "Espanhol"
              : "";
        subs.push({
          id: f.id,
          name: f.name,
          label: lang
            ? `${lang} (${f.name.split(".").pop().toUpperCase()})`
            : f.name,
        });
        record.subtitles = subs;
        assets.set(matchedId, record);
      }
    }
  }
  const next = await reconcile(
    originals.map((f) =>
      f.capabilities?.canDownload === false ? { ...f, size: 0 } : f,
    ),
    previous,
    assets,
  );
  if (
    !next.rows.length ||
    next.rows.length < (previous.rows?.length || 0) * 0.65
  )
    throw Error("partial");
  const before = new Map(previous.rows?.map((r) => [r.movie.id, r]));
  for (const r of next.rows) {
    if (!before.has(r.movie.id) && previous.checked)
      next.changes.push(r.movie.title + " · entrou ou voltou");

    if (r.movie.avi && !r.compat)
      next.issues.push(r.movie.title + " · conferir conversão MP4");
  }
  return next;
}
const warnings = {
  oauth: "Reconecte a leitura do Drive.",
  drive403: "Acesso à pasta negado ou limite do Drive atingido.",
  drive429: "Limite do Drive. Nova tentativa automática.",
  partial: "Leitura vazia ou queda acima de 35%. Último catálogo preservado.",
  page: "Listagem incompleta. Último catálogo preservado.",
};
const foldTitle = (s) =>
  String(s || "")
    .replace(/\s*\(legendado\)\s*$/i, "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/&/g, " e ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
function inheritSubtitledMeta(films) {
  const byKey = new Map();
  for (const f of films) {
    if (f.legendado || !f.poster) continue;
    const key = foldTitle(f.title) + "|" + (f.year || "");
    if (!byKey.has(key)) byKey.set(key, f);
  }
  return films.map((f) => {
    if (!f.legendado || f.poster) return f;
    const match = byKey.get(foldTitle(f.title) + "|" + (f.year || ""));
    if (!match) return f;
    return {
      ...f,
      title: match.title.replace(/\s*\(Legendado\)$/i, "") + " (Legendado)",
      originalTitle: f.originalTitle || match.originalTitle,
      genres: f.genres?.length ? f.genres : match.genres,
      overview:
        f.overview && f.overview !== "Sinopse em processamento."
          ? f.overview
          : match.overview,
      poster: match.poster,
      backdrop: f.backdrop || match.backdrop,
      rating: f.rating || match.rating,
      extra:
        f.extra && Object.keys(f.extra).length ? f.extra : match.extra,
    };
  });
}
export class Directory {
  constructor(storage, env, read = scan) {
    this.storage = storage;
    this.env = env;
    this.read = read;
    this.meta = new Metadata(storage.kv, env);
  }
  load() {
    if (this.current) return this.current;
    const db = this.storage.kv,
      n = db.get("pages");
    this.current = n
      ? JSON.parse(
          Array.from({ length: n }, (_, i) => db.get("part" + i)).join(""),
        )
      : { rows: [] };
    return this.current;
  }
  async refresh(force = false) {
    if (this.busy) return this.busy;
    const db = this.storage.kv;
    const now = Date.now();
    const prior = this.load();
    if (now - (db.get("attempt") || 0) < (force ? 12000 : 90000)) return prior;
    db.put("attempt", now);
    this.busy = (async () => {
      try {
        const data = await this.read(this.env, prior);
        if (!data.changes.length && prior.changes) data.changes = prior.changes;
        const s = JSON.stringify(data),
          size = 24000,
          n = Math.ceil(s.length / size);
        this.storage.transactionSync(() => {
          for (let i = 0; i < n; i++)
            db.put("part" + i, s.slice(i * size, (i + 1) * size));
          db.put("pages", n);
          db.put("error", "");
        });
        this.current = data;
      } catch (e) {
        db.put(
          "error",
          warnings[e.message] ||
            "Falha ao consultar o Drive. Nova tentativa automática.",
        );
      } finally {
        this.busy = null;
      }
      return this.current;
    })();
    return this.busy;
  }
  playback(row) {
    if (!row || row.compat || row.movie.avi) return row;
    const previous = this.storage.kv.get("codec:" + row.movie.id);
    const current =
      previous &&
      previous.addedAt === row.movie.addedAt &&
      previous.revision === row.revision &&
      previous.file === row.file;
    if (current && !previous.convert) return row;
    return {
      ...row,
      movie: {
        ...row.movie,
        ...(current ? { avi: true } : { probeVideo: true }),
      },
    };
  }
  soundAsset(row) {
    return row.movie.avi && !row.compat
      ? "compat"
      : row.audio
        ? "sidecar"
        : row.compat
          ? "compat"
          : "direct";
  }
  audioStatus(row) {
    row = this.playback(row);
    const { movie } = row,
      previous = this.storage.kv.get("sound:" + movie.id),
      hint = hints[movie.id],
      asset = this.soundAsset(row);
    const result = previous
      ? previous.addedAt === movie.addedAt &&
        previous.revision === row.revision &&
        previous.file === row.file &&
        previous.audio === row.audio &&
        previous.compat === row.compat &&
        previous.asset === asset &&
        previous.sound
      : hint?.[0] === movie.addedAt && hint?.[2] === asset && "pt";
    return {
      ...row,
      movie: {
        ...movie,
        roomDirect: !movie.avi && !row.compat,
        ...(result ? { audioCheck: result } : { probeAudio: true }),
      },
    };
  }
  loadAnimes() {
    if (this.animeCache) return this.animeCache;
    const db = this.storage.kv;
    const n = db.get("anime_pages");
    this.animeCache = n
      ? JSON.parse(
          Array.from({ length: n }, (_, i) => db.get("anime_part" + i)).join(
            "",
          ),
        )
      : { checked: 0, animes: [], episodesById: {}, covers: {}, issues: [] };
    return this.animeCache;
  }
  saveAnimes(data) {
    const db = this.storage.kv;
    const s = JSON.stringify(data),
      size = 24000,
      n = Math.ceil(s.length / size);
    const oldPages = db.get("anime_pages") || 0;
    this.storage.transactionSync(() => {
      for (let i = 0; i < n; i++)
        db.put("anime_part" + i, s.slice(i * size, (i + 1) * size));
      for (let i = n; i < oldPages; i++) db.delete("anime_part" + i);
      db.put("anime_pages", n);
    });
    this.animeCache = data;
  }
  animeFolders() {
    return this.storage.kv.get("anime_folders") || [];
  }
  async refreshAnimes(force = false) {
    if (this.animeBusy) return this.animeBusy;
    const prior = this.loadAnimes();
    const now = Date.now();
    const minInterval = force ? 4000 : 30000;
    if (prior.checked && now - prior.checked < minInterval) return prior;
    this.animeBusy = (async () => {
      try {
        const metaCache = this.storage.kv.get("anime_meta") || {};
        const data = await scanAnimes(
          this.env,
          this.animeFolders(),
          children,
          getFileMeta,
          metaCache,
        );
        if (data.metaCache) this.storage.kv.put("anime_meta", data.metaCache);
        this.saveAnimes(data);
        return data;
      } catch (e) {
        return {
          ...prior,
          issues: [
            ...(prior.issues || []),
            warnings[e.message] || "Falha ao ler animes do Drive.",
          ].slice(-5),
        };
      } finally {
        this.animeBusy = null;
      }
    })();
    return this.animeBusy;
  }
  loadSeries() {
    if (this.seriesCache) return this.seriesCache;
    const db = this.storage.kv;
    const n = db.get("series_pages") || 0;
    this.seriesCache = n
      ? JSON.parse(
          Array.from({ length: n }, (_, i) => db.get("series_part" + i)).join(
            "",
          ),
        )
      : { checked: 0, shows: [], covers: {}, rows: {}, issues: [] };
    return this.seriesCache;
  }
  async refreshSeries() {
    if (this.seriesJob) return this.seriesJob;
    const prior = this.loadSeries();
    if (Date.now() - prior.checked < 30000) return prior;
    if (Date.now() < this.retrySeriesAt)
      return {
        ...prior,
        issues: ["Falha ao atualizar o Drive. Tente novamente em instantes."],
      };
    this.seriesJob = (async () => {
      try {
        const data = await scanSeries(this.env, children, prior.metadata);
        const db = this.storage.kv;
        const json = JSON.stringify(data);
        const pages = Math.ceil(json.length / 24000);
        const old = db.get("series_pages") || 0;
        this.storage.transactionSync(() => {
          for (let i = 0; i < pages; i++) {
            const part = json.slice(i * 24000, (i + 1) * 24000);
            if (db.get("series_part" + i) !== part)
              db.put("series_part" + i, part);
          }
          for (let i = pages; i < old; i++) db.delete("series_part" + i);
          db.put("series_pages", pages);
        });
        this.seriesCache = data;
        return data;
      } catch {
        this.retrySeriesAt = Date.now() + 30000;
        return {
          ...prior,
          issues: ["Falha ao atualizar o Drive. Tente novamente em instantes."],
        };
      }
    })();
    try {
      return await this.seriesJob;
    } finally {
      this.seriesJob = null;
    }
  }
  async respond(action, data, keepAlive) {
    if (action === "series") {
      if (!this.env.CINECORP_READER)
        return Response.json({
          shows: [],
          checked: 0,
          issues: ["Drive não configurado."],
        });
      const { shows, checked, issues } = await this.refreshSeries();
      return Response.json({ shows, checked, issues });
    }
    if (/^seriesCover:[a-f0-9]{12}$/.test(action))
      return Response.json({
        file: this.loadSeries().covers[action.slice(12)] || null,
      });
    if (/^[a-f0-9]{12}$/.test(action)) {
      const row = this.loadSeries().rows[action];
      if (row) return Response.json(row);
    }
    if (action === "animes" || action === "syncAnimes") {
      if (!this.env.CINECORP_READER)
        return Response.json({
          animes: [],
          checked: 0,
          issues: ["Leitura do Drive não configurada."],
          folders: [],
        });
      const result = await this.refreshAnimes(action === "syncAnimes");
      return Response.json({
        animes: result.animes || [],
        checked: result.checked || 0,
        issues: result.issues || [],
        folders: this.animeFolders().map((f) => ({
          folderId: f.folderId,
          title: f.title,
        })),
      });
    }
    if (action === "importAnimeFolder") {
      if (!this.env.CINECORP_READER)
        return Response.json({ error: "Leitura do Drive não configurada." });
      const folderId = extractFolderId(data?.folder || data?.url || "");
      if (!folderId)
        return Response.json({
          error: "Cole um link ou ID válido de pasta do Google Drive.",
        });
      try {
        const info = await getFileMeta(this.env, folderId);
        if (info.mimeType !== "application/vnd.google-apps.folder")
          return Response.json({
            error: "O link precisa ser de uma pasta do Google Drive.",
          });
        const customTitle =
          typeof data?.title === "string" && data.title.trim()
            ? data.title.trim().slice(0, 120)
            : "";
        const customPoster =
          typeof data?.poster === "string" &&
          /^https:\/\/[\w.-]+\/.+/.test(data.poster.trim()) &&
          data.poster.trim().length <= 500
            ? data.poster.trim()
            : "";
        const customOverview =
          typeof data?.overview === "string"
            ? data.overview.trim().slice(0, 600)
            : "";
        const customYear =
          typeof data?.year === "string" && /^\d{4}$/.test(data.year.trim())
            ? data.year.trim()
            : "";
        const customLanguage =
          typeof data?.language === "string" &&
          ["Legendado", "Dublado", "Dual Áudio"].includes(data.language.trim())
            ? data.language.trim()
            : "";

        // Valida lendo a pasta antes de salvar
        let autoMeta = null;
        if (!customPoster || !customOverview || !customYear) {
          autoMeta = await fetchAnimeMetadata(
            customTitle || info.name,
            this.env,
          );
        }
        const preview = await scanAnimeFolder(
          this.env,
          folderId,
          customTitle || info.name,
          children,
          {
            title: customTitle || info.name,
            poster: customPoster || autoMeta?.poster || "",
            backdrop: autoMeta?.backdrop || "",
            overview: customOverview || autoMeta?.overview || "",
            year: customYear || autoMeta?.year || "",
            language: customLanguage,
            source: "import",
          },
        );
        if (autoMeta?.rating) preview.anime.rating = autoMeta.rating;
        const folders = this.animeFolders().filter(
          (f) => f.folderId !== folderId,
        );
        folders.unshift({
          folderId,
          title: customTitle || info.name,
          poster: customPoster,
          overview: customOverview,
          year: customYear,
          language: customLanguage,
        });
        this.storage.kv.put("anime_folders", folders.slice(0, 60));

        // Atualiza índice imediatamente com o anime recém-importado
        const prior = this.loadAnimes();
        const nextAnimes = [
          preview.anime,
          ...(prior.animes || []).filter((a) => a.folderId !== folderId),
        ].sort((a, b) => a.title.localeCompare(b.title, "pt-BR"));
        const nextEpisodes = { ...(prior.episodesById || {}) };
        for (const row of preview.rows) nextEpisodes[row.movie.id] = row;
        const nextCovers = { ...(prior.covers || {}) };
        for (const cid of preview.coverIds) nextCovers[cid] = true;
        const next = {
          checked: Date.now(),
          animes: nextAnimes,
          episodesById: nextEpisodes,
          covers: nextCovers,
          issues: preview.anime.episodeCount
            ? []
            : [
                `${preview.anime.title}: pasta adicionada, mas nenhum vídeo foi encontrado ainda.`,
              ],
        };
        this.saveAnimes(next);
        return Response.json({
          imported: preview.anime,
          animes: next.animes,
          checked: next.checked,
          issues: next.issues,
        });
      } catch (e) {
        return Response.json({
          error:
            warnings[e.message] ||
            "Não foi possível acessar esta pasta. Confira se ela está compartilhada com a conta do Drive.",
        });
      }
    }
    if (action === "removeAnime") {
      const folderId = extractFolderId(data?.folderId || "");
      if (!folderId) return Response.json({ error: "Pasta inválida." });
      const folders = this.animeFolders().filter(
        (f) => f.folderId !== folderId,
      );
      this.storage.kv.put("anime_folders", folders);
      const prior = this.loadAnimes();
      const removed = (prior.animes || []).find((a) => a.folderId === folderId);
      const nextAnimes = (prior.animes || []).filter(
        (a) => a.folderId !== folderId,
      );
      const nextEpisodes = { ...(prior.episodesById || {}) };
      if (removed) {
        for (const ep of removed.episodes || []) delete nextEpisodes[ep.id];
      }
      const next = {
        ...prior,
        checked: Date.now(),
        animes: nextAnimes,
        episodesById: nextEpisodes,
      };
      this.saveAnimes(next);
      return Response.json({
        animes: next.animes,
        checked: next.checked,
        issues: next.issues || [],
      });
    }
    if (action.startsWith("animeCover:")) {
      const fileId = action.slice("animeCover:".length);
      const allowed = !!this.loadAnimes().covers?.[fileId];
      return Response.json({ allowed });
    }
    if (action === "sound") {
      const row = this.playback(
        this.load().rows.find((r) => r.movie.id === data.id),
      );
      if (
        !row ||
        !Number.isFinite(data.addedAt) ||
        row.movie.addedAt !== data.addedAt ||
        data.asset !== this.soundAsset(row) ||
        !["pt", "review", "silent", "missing"].includes(data.sound)
      )
        return Response.json({ ok: false });
      const { revision, file, audio, compat } = row;
      this.storage.kv.put("sound:" + data.id, {
        addedAt: data.addedAt,
        asset: data.asset,
        sound: data.sound,
        revision,
        file,
        audio,
        compat,
      });
      return Response.json({ ok: true });
    }
    if (action === "classify") {
      const row = this.load().rows.find((r) => r.movie.id === data.id);
      if (
        !row ||
        row.compat ||
        row.movie.avi ||
        !Number.isFinite(data.addedAt) ||
        row.movie.addedAt !== data.addedAt ||
        typeof data.convert !== "boolean"
      )
        return Response.json({ ok: false });
      this.storage.kv.put("codec:" + data.id, {
        addedAt: data.addedAt,
        revision: row.revision,
        file: row.file,
        convert: data.convert,
      });
      return Response.json({ ok: true });
    }
    const last = this.load().checked;
    const s =
      action === "sync" || action === "list" || !this.load().checked
        ? await this.refresh(action === "sync")
        : this.load();
    const { checked, scanned, issues, changes, rows } = s;
    if (keepAlive && checked && (last !== checked || action === "sync")) {
      // Inclui as primeiras fichas na resposta sem prender o catálogo a uma API lenta.
      const job = this.meta.process(rows, false, true).then(async (more) => {
        if (!more) return;
        const soon = Date.now() + 30000;
        const alarm = await this.storage.getAlarm();
        if (!alarm || alarm > soon) await this.storage.setAlarm(soon);
      });
      keepAlive(job);
      if (action === "list" || action === "sync") {
        let timer;
        try {
          await Promise.race([
            job.catch(() => {}),
            new Promise((resolve) => {
              timer = setTimeout(resolve, action === "sync" ? 3000 : 1200);
            }),
          ]);
        } finally {
          clearTimeout(timer);
        }
      }
    }
    if (action === "metadata") {
      try {
        return Response.json(await this.meta.admin(rows, data));
      } catch {
        return Response.json({
          error: "Busca indisponível. Confira a conexão e a cota.",
        });
      }
    }
    const report = {
      metadata:
        action === "status" || action === "sync"
          ? this.meta.report(rows)
          : undefined,
      checked,
      scanned,
      total: rows.length,
      issues: issues?.filter((i) => !i.endsWith(" · capa pendente")),
      changes,
      error: this.storage.kv.get("error"),
      attempt: this.storage.kv.get("attempt"),
    };
    if (action === "status" || action === "sync")
      return Response.json({
        report,
        ...(action === "sync"
          ? {
              films: inheritSubtitledMeta(
                this.meta.list(rows.map((r) => this.audioStatus(r))),
              ),
            }
          : {}),
      });
    if (action === "list") {
      const db = this.storage.kv,
        now = Date.now(),
        chart = db.get("weekChart");
      if (
        keepAlive &&
        this.meta.api.source === "TMDB" &&
        now > (db.get("chartAfter") || 0)
      ) {
        db.put("chartAfter", now + 3600000);
        keepAlive(
          this.meta.api
            .weekly()
            .then((ids) => {
              if (!ids.length) return;
              db.put("weekChart", { at: now, ids });
              db.put("chartAfter", now + 21600000);
            })
            .catch(() => {}),
        );
      }
      const films = inheritSubtitledMeta(
        this.meta.list(rows.map((r) => this.audioStatus(r))),
      );
      if (chart && now - chart.at < 86400000) {
        for (const film of films) {
          const rank = chart.ids.indexOf(String(film.extra?.tmdb));
          if (rank >= 0) film.worldRank = rank + 1;
        }
      }
      return Response.json(films);
    }
    if (/^copy-[a-f0-9]{12}$/.test(action)) {
      const key = action.slice(5);
      for (const row of rows) {
        const copy = row.alternatives?.find((v) => v.movie.id === key);
        if (copy) return Response.json(copy);
      }
      return Response.json(null);
    }
    return Response.json(
      this.playback(rows.find((r) => r.movie.id === action)) ||
        this.loadAnimes().episodesById?.[action] ||
        null,
    );
  }
}
export async function index(ctx, action, data) {
  const r = await ctx.exports.Room.getByName("library-v1").fetch(
    "https://library.internal/" + action,
    data ? { method: "POST", body: JSON.stringify(data) } : undefined,
  );
  if (!r.ok) throw Error("index");
  return r.json();
}
export async function stream(env, row, asset, range, signal, read = get) {
  const json = (data) =>
    Response.json(data, { headers: { "cache-control": "no-store" } });
  const missing = () => new Response(null, { status: 404 });
  if (!row) return missing();
  if (range && !/^bytes=(?:\d+-\d*|-\d+)$/.test(range))
    return new Response(null, { status: 416 });
  const { movie, compat, audio, story, file } = row;
  if (movie.avi && !compat && ["plan", "compat.mp4", undefined].includes(asset))
    return converted(env, movie, asset, range);
  if (asset === "plan")
    return json({
      compat: !!compat,
      status: audio ? "prepared" : "unknown",
      audio: audio ? "audio-pt.m4a" : null,
      subtitles: row.subtitles || [],
    });
  if (asset === "subtitles") return json(row.subtitles || []);
  if (asset?.startsWith("subtitle/")) {
    const subId = asset.slice("subtitle/".length);
    const allowed = (row.subtitles || []).find((s) => s.id === subId);
    if (!allowed || !safe.test(subId)) return missing();
    const r = await read(env, api + "/" + subId + "?alt=media", { signal });
    if (!r.ok) {
      await r.body?.cancel();
      return missing();
    }
    return new Response(r.body, {
      status: 200,
      headers: {
        "content-type": "text/plain; charset=utf-8",
        "x-content-type-options": "nosniff",
        "cache-control": "private, max-age=300",
      },
    });
  }
  const target = new Map([
    ...(movie.avi ? [["original", [file, row.format]]] : []),
    [undefined, [file, row.format]],
    ["compat.mp4", [compat, "video/mp4"]],
    ["audio-pt.m4a", [audio, "audio/mp4"]],
    ["storyboard.jpg", [story, "image/jpeg"]],
  ]).get(asset);
  if (!target || !target[0] || !safe.test(target[0])) return missing();
  const r = await read(env, api + "/" + target[0] + "?alt=media", {
    signal,
    headers: range ? { range } : {},
  });
  if (r.status === 416 || (range && r.status !== 206)) {
    await r.body?.cancel();
    return new Response(null, { status: 416 });
  }
  const headers = new Headers({
    "content-type": target[1],
    "x-content-type-options": "nosniff",
    "cache-control": "private, no-store",
    "accept-ranges": "bytes",
  });
  if (asset === "storyboard.jpg") {
    headers.set("X-Storyboard", "12,12,144");
    headers.set("Access-Control-Expose-Headers", "X-Storyboard");
  }
  for (const h of ["content-range", "content-length"])
    if (r.headers.has(h)) headers.set(h, r.headers.get(h));
  return new Response(r.body, { headers, status: r.status });
}
