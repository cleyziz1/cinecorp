import { provider, confidence, match, daily } from "./providers.mjs";
import { enrich } from "./curated.mjs";
const day = 86400000;
const present = (v) =>
  Array.isArray(v) ? v.length > 0 : !!v && v !== "Sinopse em processamento.";
function blend(a, b) {
  const out = { ...a };
  for (const [k, v] of Object.entries(b || {})) if (present(v)) out[k] = v;
  return out;
}
function merge(base, record) {
  const m = record.fields || {};
  const extra = record.manual
    ? blend(base.extra, m.extra)
    : blend(m.extra, base.extra);
  if (base.extra.trailer && !record.manual) delete extra.unverified;
  return {
    ...base,
    ...(record.manual ? blend(base, m) : blend(m, base)),
    ...(!record.manual && m.extra?.tmdb && m.title && !base.poster
      ? { title: m.title }
      : {}),
    id: base.id,
    extra,
    enriched: true,
  };
}
const needs = (m) =>
  !m.poster ||
  !m.backdrop ||
  !m.year ||
  !m.minutes ||
  !m.rating ||
  !m.extra.certificate ||
  !m.originalTitle ||
  !present(m.overview) ||
  !m.genres?.length ||
  !m.extra.director ||
  !m.extra.trailer ||
  !m.extra.cast?.length;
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
    return enrich(rows.map((r) => r.movie)).map((m) =>
      merge(m, this.get(m.id)),
    );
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
      if (x.issue || needs(m))
        pending.push({
          id: m.id,
          reason: x.issue || "Ficha incompleta",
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
  async process(rows, all = false) {
    if (this.running) return;
    this.running = true;
    try {
      const films = this.list(rows);
      let left = 3;
      for (const [i, r] of rows.entries()) {
        const m = films[i],
          id = m.id,
          x = this.get(id),
          sig = signature(r);
        if (
          x.locked ||
          (!needs(m) && !x.issue && !all && (!x.sig || x.sig === sig)) ||
          (!all &&
            x.sig === sig &&
            (x.issue !== "Fonte indisponível" || x.readerVersion === 2) &&
            x.source === this.api.source &&
            x.next > Date.now())
        )
          continue;
        if (!left--) break;
        const attempt = {
          ...x,
          sig,
          source: this.api.source,
          readerVersion: 2,
          next: Date.now() + 7 * day,
        };
        const save = (v) => {
          if (x === this.get(id)) this.put(id, { ...attempt, ...v });
        };
        try {
          const pick = match(m, await this.api.search(m.title));
          if (!pick) {
            save({ issue: "Confirmar título e ano" });
            continue;
          }
          const { movie } = await this.api.details(pick.id);
          const score = confidence(m, movie);
          if (score < 95) {
            save({ issue: "Conferir versão e duração" });
            continue;
          }
          save({ fields: movie, manual: false, issue: "", score });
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
          if (options.posters.includes(d.poster)) fields.poster = d.poster;
          if (options.backdrops.includes(d.backdrop))
            fields.backdrop = d.backdrop;
          if (options.trailers.some((t) => t.url === d.trailer))
            fields.extra.trailer = d.trailer;
        }
        if (d.link) {
          if (
            typeof d.link !== "string" ||
            !/^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/.test(d.link)
          )
            return fail("Use o link completo do YouTube.");
          fields.extra.trailer = d.link;
          fields.extra.unverified = true;
        }
        this.put(id, { fields, manual: true, locked: true });
      } else return fail("Operação inválida.");
    }
    return { films: this.list(rows), metadata: this.report(rows) };
  }
}
