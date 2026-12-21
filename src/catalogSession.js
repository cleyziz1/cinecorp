// Only public film metadata goes into the per-tab cache. No accounts, links to rooms or progress.
const key = "cinecorp.films.v2";
export const usage = {
  catalog: 0,
  series: 0,
  animes: 0,
  reused: 0,
  errors: 0,
  bytes: 0,
};
export function cachedFilms(valid, now = Date.now()) {
  try {
    const { at, rows } = JSON.parse(sessionStorage.getItem(key) || "{}");
    if (
      Number.isFinite(at) &&
      now >= at &&
      now - at < 6 * 3600000 &&
      Array.isArray(rows) &&
      rows.length &&
      rows.every(valid)
    )
      return rows;
  } catch {
    /* Private browsing can disable storage. */
  }
  return null;
}
export function saveFilms(rows) {
  try {
    sessionStorage.setItem(key, JSON.stringify({ at: Date.now(), rows }));
  } catch {}
}
export function reader() {
  const pending = new Map(),
    recent = new Map();
  function read(name, force = false) {
    if (pending.has(name)) {
      usage.reused++;
      return pending.get(name);
    }
    const last = recent.get(name);
    if (!force && last && Date.now() - last.at < 30000) {
      usage.reused++;
      return Promise.resolve(last.data);
    }
    usage[name]++;
    const task = fetch("/api/" + name, {
      cache: "no-store",
      signal: AbortSignal.timeout(name === "series" ? 45000 : 15000),
    })
      .then(async (response) => {
        if (!response.ok) throw Error("Catálogo indisponível");
        const body = await response.text();
        usage.bytes += new Blob([body]).size;
        const data = JSON.parse(body);
        const list =
          name === "catalog"
            ? data
            : data?.[name === "series" ? "shows" : "animes"];
        if (
          !Array.isArray(list) ||
          (name === "catalog"
            ? !list.length
            : list.some(
                (s) =>
                  !s?.id ||
                  typeof s.title !== "string" ||
                  !Array.isArray(s.episodes) ||
                  s.episodes.some((ep) => !ep?.id) ||
                  (name === "series" && !Array.isArray(s.seasons)),
              ))
        )
          throw Error("Índice inválido");
        const current = recent.get(name);
        if (current && current !== last) return current.data;
        recent.set(name, { at: Date.now(), data });
        return data;
      })
      .catch((err) => {
        usage.errors++;
        throw err;
      })
      .finally(() => pending.delete(name));
    pending.set(name, task);
    return task;
  }
  read.replace = (name, data) => recent.set(name, { at: Date.now(), data });
  return read;
}
export function resumeProgress(entry) {
  const duration = entry?.duration;
  const position = entry?.position;
  if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(position))
    return null;
  const value = Math.min(duration, Math.max(0, position));
  return { value, duration, minutes: Math.ceil((duration - value) / 60) };
}
export function continueWatching(items, status) {
  const seen = new Set();
  return items
    .filter((m) => status(m).resume && !status(m).hide)
    .sort((a, b) => (status(b).stamp || 0) - (status(a).stamp || 0))
    .filter((m) => {
      const group = m.seriesId
        ? "s:" + m.seriesId
        : m.animeId
          ? "a:" + m.animeId
          : "m:" + m.id;
      if (seen.has(group)) return false;
      seen.add(group);
      return true;
    });
}
export function episodeChoice(episodes, status) {
  const fresh = episodes
    .filter((e) => status(e).resume)
    .sort((a, b) => (status(b).stamp || 0) - (status(a).stamp || 0));
  return fresh[0] || episodes.find((e) => !status(e).done) || episodes[0];
}
export function newEpisodes(show, known) {
  if (!Array.isArray(known)) return 0;
  const ids = new Set(known);
  return show.episodes.filter((ep) => !ids.has(ep.id)).length;
}
export function diagnostics(movie, row) {
  const issues = [];
  if (!movie.poster || String(movie.poster).includes("poster_fallback.jpg"))
    issues.push("Sem capa");
  if (!Number(movie.rating)) issues.push("Sem nota");
  if (movie.audioCheck === "missing") issues.push("Sem faixa de áudio");
  if (movie.audioCheck === "review") issues.push("Revisar idioma");
  if (movie.audioCheck === "silent") issues.push("Amostra sem som");
  if (movie.probeAudio) issues.push("Áudio em análise");
  if (movie.probeVideo || movie.avi) issues.push("Verificar vídeo");
  if (row?.failures) issues.push(row.failures + " falha(s)");
  if (row?.stalls) issues.push(row.stalls + " interrupção(ões)");
  return issues;
}
