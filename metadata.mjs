import trailers from "./editorial/trailers.json" with { type: "json" };
import { provider, confidence, identify, daily } from "./providers.mjs";
import {
  enrich,
  conflicts,
  differentYear,
  versionConflict,
} from "./curated.mjs";
// Edições conferidas no catálogo. Os arquivos chegaram sem ano nem duração.
const reviewed = new Map([
  [
    "fe160839af86",
    ["Harry Potter e a Pedra Filosofal", "2001", "tt0241527", 152],
  ],
  [
    "619f6b10f450",
    ["Harry Potter e o Cálice de Fogo", "2005", "tt0330373", 157],
  ],
  [
    "15a6399418c6",
    ["Harry Potter e a Ordem da Fênix", "2007", "tt0373889", 138],
  ],
  [
    "3af59055019c",
    ["Harry Potter e o Enigma do Príncipe", "2009", "tt0417741", 153],
  ],
  [
    "44b9a47d4e4e",
    ["Harry Potter e as Relíquias da Morte: Parte 1", "2010", "tt0926084", 146],
  ],
  [
    "dceace2e28e4",
    ["Harry Potter e as Relíquias da Morte: Parte 2", "2011", "tt1201607", 130],
  ],
]);
function reviewedEdition(m) {
  const entry = reviewed.get(m.id);
  if (!entry || m.poster) return null;
  const [title, year, imdb, minutes] = entry;
  const key = (t) =>
    t
      .normalize("NFD")
      .replace(/[\p{M}:]/gu, "")
      .toLowerCase();
  if (
    key(m.title) !== key(title) ||
    (m.year && m.year !== year) ||
    (m.minutes && Math.abs(m.minutes - minutes) > 6)
  )
    return null;
  return {
    title,
    year,
    poster: "https://images.metahub.space/poster/small/" + imdb + "/img",
  };
}

// Somente imagens devolvidas pelo provedor, sem credenciais ou redirecionamentos.
export async function checkPoster(src, request = fetch) {
  if (
    !/^https:\/\/(?:image\.tmdb\.org\/t\/p\/w500\/[\w-]+\.jpg|images\.metahub\.space\/poster\/small\/tt\d+\/img)$/.test(
      src,
    )
  )
    return false;
  try {
    const res = await request(new URL(src), {
      redirect: "manual",
      signal: AbortSignal.timeout(4000),
    });
    if (
      !res.ok ||
      !/^image\/(jpeg|webp|png)\b/i.test(res.headers.get("content-type") || "")
    ) {
      await res.body?.cancel();
      return false;
    }
    const reader = res.body.getReader();
    const header = new Uint8Array(12);
    let count = 0;
    try {
      while (count < header.length) {
        const { done, value } = await reader.read();
        if (done) return false;
        const bytes = value.subarray(0, 12 - count);
        header.set(bytes, count);
        count += bytes.length;
      }
    } finally {
      await reader.cancel();
    }
    const text = String.fromCharCode(...header);
    return (
      text.startsWith("\xff\xd8\xff") ||
      text.startsWith("\x89PNG\r\n\x1a\n") ||
      (text.startsWith("RIFF") && text.slice(8) === "WEBP")
    );
  } catch {
    return false;
  }
}
async function availableTrailer(candidates, request = fetch) {
  for (const video of candidates.slice(0, 3)) {
    if (!/^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/.test(video.url))
      continue;
    const url = new URL("https://www.youtube.com/oembed");
    url.searchParams.set("format", "json");
    url.searchParams.set("url", video.url);
    try {
      const r = await request(url, {
        redirect: "manual",
        signal: AbortSignal.timeout(3500),
      });
      if (r.ok && (await r.json()).title) return video;
    } catch {}
  }
}
const day = 86400000;
const present = (v) =>
  Array.isArray(v) ? v.length > 0 : !!v && v !== "Sinopse em processamento.";
function blend(a, b) {
  const out = { ...a };
  for (const [k, v] of Object.entries(b || {})) if (present(v)) out[k] = v;
  return out;
}
function merge(base, record, row) {
  if (!record.manual && record.corrected && record.sig === signature(row))
    base = { ...base, year: record.fields.year, title: record.fields.title };
  const stale = differentYear(base, record.fields) && !record.manual;
  const m = stale ? {} : { ...record.fields };
  if (record.fields && !record.manual && record.readerVersion !== 3) {
    delete m.overview;
    if (record.source === "Cinemeta") delete m.genres;
  }
  if (record.manual && conflicts(base, m)) base = { ...base, extra: {} };

  const extra = record.manual
    ? blend(base.extra, m.extra)
    : blend(m.extra, base.extra);
  if (base.extra.trailer && !record.manual) {
    delete extra.unverified;
    delete extra.trailerLanguage;
  }
  const selected = trailers[base.id];
  if (
    selected &&
    selected.year ===
      String(record.manual ? m.year || base.year : base.year || m.year) &&
    ((!record.locked && !record.manual) ||
      (!extra.trailer && selected.tmdb && selected.tmdb === String(extra.tmdb)))
  ) {
    extra.trailer = "https://www.youtube.com/watch?v=" + selected.key;
    extra.trailerKind = selected.title.includes("Clipe oficial")
      ? "Clipe oficial"
      : /teaser/i.test(selected.title)
        ? "Teaser"
        : "Trailer";
    extra.trailerLanguage = /dublad|PT-BR/i.test(selected.title) ? "pt" : "";
    extra.unverified = true;
  }
  return {
    ...base,
    ...(record.manual ? blend(base, m) : blend(m, base)),
    ...(!record.manual && m.extra?.tmdb && m.title && !base.poster
      ? { title: m.title }
      : {}),
    overview:
      (record.manual ? m.overview : present(base.overview) && base.overview) ||
      m.overview ||
      base.overview ||
      "Sinopse em processamento.",
    // A ficha editorial pode descrever outro corte do mesmo filme.
    minutes: base.minutes || m.minutes || null,
    id: base.id,
    extra,
    enriched: true,
  };
}
function missing(m) {
  return [
    !m.poster && "capa",
    !m.year && "ano",
    !m.minutes && "duração",
    !present(m.overview) && "Sem sinopse em português",
    !m.genres?.length && "gêneros",
  ].filter(Boolean);
}
function youtube(value) {
  if (typeof value !== "string" || value.length > 2048) return;
  try {
    const u = new URL(value);
    if (u.protocol !== "https:" || u.username || u.password || u.port) return;
    const id =
      u.hostname === "youtu.be"
        ? u.pathname.slice(1)
        : ["www.youtube.com", "youtube.com", "m.youtube.com"].includes(
              u.hostname,
            ) && u.pathname === "/watch"
          ? u.searchParams.get("v")
          : null;
    if (id && /^[\w-]{11}$/.test(id))
      return "https://www.youtube.com/watch?v=" + id;
  } catch {
    return;
  }
}
const signature = (r) =>
  JSON.stringify([
    r.file,
    r.revision,
    r.movie.title,
    r.movie.year,
    r.movie.minutes,
  ]);
export class Metadata {
  constructor(db, env, request) {
    this.db = db;
    this.request = request;
    this.api = provider(db, env, request);
    this.cache = new Map();
  }
  get(id) {
    if (!this.cache.has(id))
      this.cache.set(id, this.db.get("meta:" + id) || {});
    return this.cache.get(id);
  }
  put(id, x) {
    const value = JSON.parse(JSON.stringify(x));
    this.db.put("meta:" + id, value);
    this.cache.set(id, value);
  }
  list(rows) {
    return enrich(rows.map((r) => r.movie)).map((m, i) => {
      const record = this.get(m.id);
      const film = merge(m, record, rows[i]);
      const edition = !record.locked && !record.manual && reviewedEdition(film);
      return edition ? { ...film, ...edition } : film;
    });
  }
  report(rows) {
    const films = this.list(rows);
    const pending = [],
      locked = [],
      duplicates = [],
      seen = new Map();
    for (const m of films) {
      const x = this.get(m.id);
      if (x.locked) locked.push(m.id);
      const gaps = missing(m);
      if (!m.extra.trailer) gaps.push("trailer");
      const conflict =
        !x.manual &&
        (versionConflict(m) || m.reviewCut || conflicts(m, x.fields));
      const unavailable = x.issue === "Fonte indisponível";
      if (conflict || gaps.length || unavailable)
        pending.push({
          id: m.id,
          reason: [
            conflict ? "Conferir versão" : null,
            !conflict || unavailable ? x.issue : null,
            ...gaps,
          ]
            .filter(Boolean)
            .join(" · "),
          retry: x.next,
        });
      const k = m.extra.tmdb || [m.title.toLowerCase(), m.year].join("|");
      if (seen.has(k)) duplicates.push([seen.get(k), m.id]);
      else seen.set(k, m.id);
    }
    return {
      source: this.api.source,
      ...this.api.budget(),
      daily,
      pending,
      locked,
      duplicates,
    };
  }
  async process(rows, all = false, automatic = false) {
    if (this.running) return;
    this.running = true;
    try {
      const films = this.list(rows);
      let left = automatic ? 6 : 3;
      const entries = [...rows.entries()];
      if (automatic)
        entries.sort(
          ([i], [j]) => Number(!!films[i].poster) - Number(!!films[j].poster),
        );
      for (const [i, r] of entries) {
        const m = films[i],
          id = m.id,
          x = this.get(id),
          sig = signature(r);
        if (
          x.locked ||
          (!all &&
            x.sig === sig &&
            x.readerVersion === 3 &&
            x.source === this.api.source &&
            ((!missing(m).length &&
              m.extra.trailer &&
              x.issue !== "Fonte indisponível") ||
              (x.matchVersion === 3 && x.next > Date.now())))
        )
          continue;
        if (!left--) return true;
        const attempt = {
          ...x,
          ...(x.readerVersion !== 3 && !x.manual && x.fields
            ? {
                fields: {
                  ...x.fields,
                  overview: "",
                  ...(x.source === "Cinemeta" ? { genres: [] } : {}),
                },
              }
            : {}),
          sig,
          source: this.api.source,
          readerVersion: 3,
          corrected: x.sig === sig && !!x.corrected,
          matchVersion: 3,
          next: Date.now() + 7 * day,
        };
        const save = (v) => {
          if (x === this.get(id)) this.put(id, { ...attempt, ...v });
        };
        try {
          const result = await identify(m, this.api);
          if (!result) {
            const misses =
              x.sig === sig && x.matchVersion === 3 ? (x.misses || 0) + 1 : 1;
            save({
              issue: "Confirmar título e ano",
              misses,
              next:
                Date.now() +
                ([0, 15 * 60000, 6 * 3600000, day][misses] || 7 * day),
            });
            continue;
          }
          const { pick, query, variant, bilingual } = result;
          const {
            movie,
            posters,
            trailers: candidates = [],
          } = await this.api.details(pick.id);
          const score = confidence(query, movie);
          if (
            score < 95 ||
            (bilingual &&
              (!movie.minutes || movie.originalTitle !== pick.originalTitle)) ||
            (variant &&
              (!movie.minutes || Math.abs(movie.minutes - m.minutes) > 3))
          ) {
            save({ issue: "Conferir versão e duração" });
            continue;
          }
          if (movie.extra?.trailer && !m.extra.trailer) {
            const video = await availableTrailer(candidates, this.request);
            movie.extra.trailer = video?.url;
            movie.extra.trailerLanguage = video?.language;
            movie.extra.trailerKind = video?.kind;
          }
          // A capa da ficha confirmada precisa responder como imagem antes da gravação.
          if (movie.poster) {
            let verified = null;
            for (const url of posters.slice(0, 3)) {
              if (await checkPoster(url, this.request)) {
                verified = url;
                break;
              }
            }
            if (!verified && x.fields?.poster && x.sig === sig) {
              save({ issue: "Fonte indisponível", next: Date.now() + 3600000 });
              continue;
            }
            movie.poster = verified;
          }
          save({
            fields: movie,
            corrected: !!variant || (x.sig === sig && !!x.corrected),
            manual: false,
            issue: "",
            score,
            misses: 0,
            ...(!m.poster && !movie.poster
              ? { next: Date.now() + 6 * 3600000 }
              : {}),
          });
        } catch (e) {
          if (e.message === "limit") break;
          save({ issue: "Fonte indisponível", next: Date.now() + 3600000 });
        }
      }
    } finally {
      this.running = false;
    }
  }
  async admin(rows, d) {
    const r = rows.find((x) => x.movie.id === d.id);
    const id = d.id;
    const fail = (error) => ({ error });
    if (this.running && ["batch", "retry"].includes(d.mode))
      return fail(
        "Já há uma busca em andamento. Atualize o painel em instantes.",
      );
    if (d.mode === "batch") {
      await this.process(
        rows
          .slice(0)
          .filter((r) => !this.get(r.movie.id).locked)
          .sort(
            (a, b) =>
              (this.get(a.movie.id).next || 0) -
              (this.get(b.movie.id).next || 0),
          ),
      );
    } else if (!r) return fail("Filme indisponível.");
    else {
      const old = this.get(id);
      const current = this.list([r])[0];
      if (old.locked && ["search", "preview"].includes(d.mode))
        return fail("Desbloqueie a ficha primeiro.");
      if (d.mode === "search")
        return { results: (await this.api.search(d.query)).slice(0, 12) };
      if (d.mode === "preview") {
        if (typeof d.choice !== "string") return fail("Seleção inválida.");
        const options = await this.api.details(d.choice);
        this.db.put("catalogPreview", {
          id,
          choice: d.choice,
          options,
          expires: Date.now() + 600000,
        });
        return { options: { ...options, choice: d.choice } };
      }
      if (d.mode === "unlock") this.put(id, { ...old, locked: false, next: 0 });
      else if (d.mode === "lock") this.put(id, { ...old, locked: true });
      else if (old.locked) return fail("Desbloqueie a ficha primeiro.");
      else if (d.mode === "retry") await this.process([r], true);
      else if (d.mode === "save") {
        const p = this.db.get("catalogPreview");
        if (
          d.replace &&
          (p?.id !== id || p.choice !== d.choice || p.expires < Date.now())
        )
          return fail("Pesquise e selecione novamente.");
        const options = d.replace ? p.options : null;
        const m = options?.movie || current;
        const title = typeof d.title === "string" ? d.title.trim() : "";
        if (!title || title.length > 120) return fail("Confira o título.");
        const fields = {
          ...(options ? m : old.fields),
          title,
          extra: { ...m.extra },
        };
        if (options) {
          fields.poster = options.posters.includes(d.poster)
            ? d.poster
            : current.poster || m.poster;
          fields.backdrop = options.backdrops.includes(d.backdrop)
            ? d.backdrop
            : current.backdrop || m.backdrop;
          const selected = options.trailers.find((t) => t.url === d.trailer);
          if (selected) {
            fields.extra.trailer = selected.url;
            fields.extra.trailerLanguage = selected.language;
          }
        }
        if (d.link) {
          const url = youtube(d.link);
          if (!url) return fail("Use um link válido do YouTube.");
          fields.extra.trailer = url;
          delete fields.extra.trailerLanguage;
          fields.extra.unverified = true;
        }
        this.put(id, { fields, manual: true, locked: true, readerVersion: 3 });
      } else return fail("Operação inválida.");
    }
    return { films: this.list(rows), metadata: this.report(rows) };
  }
}
