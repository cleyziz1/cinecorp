import { conflicts, differentYear } from "./curated.mjs";
import seed from "./src/films.json" with { type: "json" };
import baseline from "./baseline.json" with { type: "json" };
import { cleanTitle } from "./identification.mjs";
const originals = [...seed, ...baseline.extra];
const norm = (s) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/&/g, " e ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const valid = /^[\w-]{10,128}$/;
const formats = /\.(mp4|m4v|mkv|avi|webm|mov)$/i;
export async function fingerprint(file) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode("/api/videos/" + file + "/stream"),
  );
  return Array.from(new Uint8Array(bytes, 0, 6), (v) =>
    v.toString(16).padStart(2, "0"),
  ).join("");
}
function describe(f) {
  const name = cleanTitle(f.name)
    .replace(/\./g, " ")
    .replace(/\s+/g, " ")
    .trim();
  // Um ano no início pode ser o título, como em 1917 (2019).
  const prefix = name.match(/^(?:19|20)\d{2}\b/)?.[0] || "";
  const rest = name.slice(prefix.length);
  const yr = rest.match(/(?:^|[^\d])((?:19|20)\d\d)(?!\d)/);
  const marker = rest.search(
    /(?:\b(?:19|20)\d{2}\b|\b(?:blu[ -]?ray|web[ -]?dl|brrip|remux|dublado|dual|legendado|x26[45]|[248]k|(?:480|720|1080|1440|2160)p)\b)/i,
  );
  const cut = marker < 0 ? -1 : prefix.length + marker;
  const title = (
    (cut > 0 ? name.slice(0, cut) : name).replace(/[\s.([_-]+$/g, "").trim() ||
    "Filme em processamento"
  ).slice(0, 120);
  const height = Number(f.videoMediaMetadata?.height) || 0,
    width = Number(f.videoMediaMetadata?.width) || 0;
  const label =
    Number(f.name.match(/(?:^|\D)(480|720|1080|1440|2160|4320)p/i)?.[1]) ||
    (/\b4k\b/i.test(f.name) ? 2160 : 0);
  const level =
    width >= 3800 ? 2160 : width >= 1900 ? 1080 : width >= 1260 ? 720 : 0;
  return {
    title,
    year: yr?.[1] || "",
    quality: height || width ? Math.max(height, level) : label,
    measured: !!(height || width),
    width,
    height,
    legendado: /\blegendado\b/i.test(f.name),
    minutes: Math.round(+f.videoMediaMetadata?.durationMillis / 60000) || null,
  };
}
const related = (a, b) =>
  a.year &&
  a.year === b.year &&
  norm(a.title) === norm(b.title) &&
  Boolean(a.legendado) === Boolean(b.legendado) &&
  (!a.minutes ||
    !b.minutes ||
    Math.abs(a.minutes - b.minutes) <= Math.max(6, b.minutes * 0.07));
const compare = (a, b) =>
  Number(b.measured) - Number(a.measured) ||
  b.quality - a.quality ||
  Number(!!b.compat) - Number(!!a.compat) ||
  Number(a.avi) - Number(b.avi) ||
  Number(b.mp4) - Number(a.mp4) ||
  b.created - a.created ||
  a.file.localeCompare(b.file);
export async function reconcile(
  files,
  previous = {},
  assets = new Map(),
  now = Date.now(),
) {
  const groups = new Map(),
    issues = [],
    changes = [];
  const identities = { ...previous.identities };
  const prior = new Map((previous.rows || []).map((x) => [x.movie.id, x]));
  const archive = { ...previous.archive };
  for (const [id, row] of prior)
    if (!originals.some((m) => m.id === id)) archive[id] = row.movie;
  const base = new Map(
    [...Object.values(archive), ...originals].map((m) => [m.id, m]),
  );
  for (const [id, row] of prior) if (!base.has(id)) base.set(id, row.movie);
  const candidates = [];
  for (const f of files) {
    if (!valid.test(f.id) || !formats.test(f.name) || f.trashed) continue;
    const info = describe(f);
    if (!(Number(f.size) > 0)) {
      issues.push(info.title + " · envio incompleto");
      continue;
    }
    const fp = await fingerprint(f.id);
    const fixed =
      identities[fp] || baseline.ids[fp] || (base.has(fp) ? fp : null);
    candidates.push({
      ...info,
      fp,
      durationMs: Number(f.videoMediaMetadata?.durationMillis) || 0,
      digest: f.md5Checksum,
      fixed,
      file: f.id,
      avi: /\.avi$/i.test(f.name),
      mp4: /\.m(p4|4v)$/i.test(f.name),
      created: Date.parse(f.createdTime) || 0,
      revision: f.md5Checksum || f.modifiedTime || f.size,
      bytes: Number(f.size),
      ...assets.get(f.id),
    });
  }
  candidates.sort(
    (a, b) =>
      Number(!!b.fixed) - Number(!!a.fixed) ||
      a.created - b.created ||
      a.fp.localeCompare(b.fp),
  );
  for (const item of candidates) {
    let id = item.fixed;
    if (item.legendado && id && base.has(id) && !base.get(id).legendado) {
      // Separa automaticamente a versão legendada da dublada no catálogo,
      // usando um ID distinto mesmo quando o arquivo legendado foi enviado primeiro.
      const parent = base.get(id);
      id = id === item.fp ? await fingerprint("legendado/" + item.fp) : item.fp;
      if (!base.has(id)) {
        base.set(id, {
          ...parent,
          id,
          title:
            parent.title.replace(/\s*\(Legendado\)$/i, "") + " (Legendado)",
          legendado: true,
        });
      }
    }
    if (!id || !base.has(id)) {
      const matches = [...base.values()].filter((m) => related(item, m));
      if (matches.length === 1) id = matches[0].id;
      else {
        id ||= item.fp;
        const plainParent = item.legendado
          ? [...base.values()].find(
              (m) =>
                !m.legendado &&
                related({ ...item, legendado: false }, m),
            )
          : null;
        if (
          !plainParent &&
          (matches.length > 1 ||
            !item.year ||
            [...base.values()].some((m) => norm(m.title) === norm(item.title)))
        )
          issues.push(item.title + " · conferir identificação");
        base.set(
          id,
          plainParent
            ? {
                ...plainParent,
                id,
                title:
                  plainParent.title.replace(/\s*\(Legendado\)$/i, "") +
                  " (Legendado)",
                legendado: true,
              }
            : {
                id,
                title: item.legendado
                  ? item.title + " (Legendado)"
                  : item.title,
                year: item.year,
                genres: [],
                overview: "Sinopse em processamento.",
                poster: null,
                backdrop: null,
                minutes: item.minutes,
                rating: null,
                ...(item.legendado ? { legendado: true } : {}),
              },
        );
      }
    }
    identities[item.fp] = id;
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(item);
  }
  const rows = [];
  for (const [id, options] of groups) {
    const top = options.sort(compare)[0],
      old = prior.get(id);
    const {
      avi: omit,
      reviewCut: previousCut,
      versions: previousVersions,
      ...meta
    } = base.get(id);
    // Recupera entradas antigas sem ficha, mantendo a identidade do arquivo.
    if (
      !meta.poster &&
      /^((?:19|20)\d{2})\b/.test(meta.title) &&
      meta.title.startsWith(meta.year + " ") &&
      top.year &&
      top.title === meta.year
    ) {
      meta.title = top.title;
      meta.year = top.year;
    }
    const changed =
      old && (old.file !== top.file || old.revision !== top.revision);
    const addedAt = changed
      ? now
      : old?.movie.addedAt || baseline.dates[id] || top.created || now;
    // Uma duração provisória do Drive não deve virar a referência permanente.
    const reference =
      originals.find((m) => m.id === id)?.minutes ||
      old?.referenceMinutes ||
      meta.minutes;
    const differentCut = top.minutes
      ? conflicts({ minutes: reference }, { minutes: top.minutes })
      : previousCut;
    // O sinal legado "avi" alimenta a fila de conversão. Restringir ao arquivo
    // HEVC Main 10 confirmado, sem reclassificar o MIME nem futuras substituições.
    const hevc =
      id === "b77947d9679a" && top.bytes === 4270499186 && top.height === 1606;
    const movie = {
      ...(differentCut && differentYear(meta, top)
        ? {
            id,
            title: top.title,
            year: top.year,
            genres: [],
            overview: "Sinopse em processamento.",
            poster: null,
            backdrop: null,
            rating: null,
          }
        : meta),
      ...(differentCut && !differentYear(meta, top) ? { reviewCut: true } : {}),
      addedAt,
      qualityHeight: top.quality,
      dimensions:
        top.width && top.height ? top.width + " × " + top.height : null,
      minutes: top.minutes || meta.minutes,
      ...(top.avi || (hevc && !top.compat) ? { avi: true } : {}),
    };
    // Só se publicam IDs opacos. Arquivos e faixas ficam no índice privado.
    const alternatives = [];
    if (options.length > 1 && !top.avi) {
      const summary = (v, key, automatic) => ({
        key,
        automatic,
        minutes: v.minutes,
        height: v.quality,
        measured: v.measured,
        prepared: !!v.audio,
      });
      const versions = [summary(top, id, true)];
      for (const v of options.slice(1, 13)) {
        if (
          v.avi ||
          differentYear(top, v) ||
          !(v.durationMs > 0) ||
          !(top.durationMs > 0) ||
          Math.abs(top.durationMs - v.durationMs) > 2000 ||
          norm(top.title) !== norm(v.title)
        )
          continue;
        const key = await fingerprint("copy/" + id + "/" + v.file);
        const automatic =
          !!top.digest &&
          top.digest === v.digest &&
          top.bytes === v.bytes &&
          !top.compat &&
          !v.compat &&
          !top.audio &&
          !v.audio;
        alternatives.push({
          movie: { id: key },
          file: v.file,
          format: v.mp4
            ? "video/mp4"
            : /\.webm$/i.test(files.find((f) => f.id === v.file).name)
              ? "video/webm"
              : "video/x-matroska",
          audio: v.audio,
          compat: v.compat,
          story: v.story,
        });
        versions.push(summary(v, key, automatic));
      }
      if (alternatives.length) movie.versions = versions;
      if (versions.length < options.length)
        issues.push(movie.title + " · conferir cortes ou duração das cópias");
    }
    delete archive[id];
    if (!movie.year || movie.title === "Filme em processamento")
      issues.push(movie.title + " · conferir identificação");
    if (changed) changes.push(movie.title + " · versão atualizada");
    if (options.length > 1)
      issues.push(
        movie.title +
          " · " +
          options.length +
          " versões, selecionada " +
          (top.quality ? top.quality + "p" : "por compatibilidade"),
      );
    rows.push({
      movie,
      file: top.file,
      ...(alternatives.length ? { alternatives } : {}),
      referenceMinutes: reference || top.minutes,
      revision: top.revision,
      bytes: top.bytes,
      compat: top.compat,
      audio: top.audio,
      story: top.story,
      format: top.mp4
        ? "video/mp4"
        : top.avi
          ? "video/x-msvideo"
          : /\.webm$/i.test(files.find((f) => f.id === top.file).name)
            ? "video/webm"
            : "video/x-matroska",
    });
  }
  rows.sort(
    (a, b) =>
      b.movie.addedAt - a.movie.addedAt || a.movie.id.localeCompare(b.movie.id),
  );
  return {
    rows,
    identities,
    archive,
    issues: [...new Set(issues)],
    changes,
    scanned: candidates.length,
    checked: now,
  };
}
