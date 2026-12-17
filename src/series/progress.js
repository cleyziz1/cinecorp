// Progresso local, versionado, separado por perfil e por episódio.
export const VERSION = 1;
const LIMIT = 86400;
export const progressKey = (profileId) =>
  "cinecorp.series." +
  VERSION +
  "." +
  (profileId == null || profileId === "" || profileId === "guest"
    ? "guest"
    : "user." + encodeURIComponent(String(profileId)));

const own = (value) =>
  value && typeof value === "object" && !Array.isArray(value) ? value : {};
const time = (n) => Number.isFinite(n) && n >= 0 && n <= LIMIT;
const idOk = (id) => /^[\w-]{1,64}$/.test(id) && id !== "__proto__";

export const empty = () => ({
  version: VERSION,
  episodes: {},
  favorites: {},
  marks: {},
  options: {},
});

// Entradas malformadas são descartadas individualmente.
export function sanitize(raw) {
  const data = empty();
  for (const [id, row] of Object.entries(own(own(raw).episodes)))
    if (idOk(id) && time(row?.position) && time(row?.duration))
      data.episodes[id] = {
        position: row.position,
        duration: row.duration,
        done: row.done === true,
        stamp: Number.isFinite(row.stamp) ? row.stamp : 0,
      };
  for (const [id, stamp] of Object.entries(own(own(raw).favorites)))
    if (idOk(id) && Number.isFinite(stamp)) data.favorites[id] = stamp;
  for (const [id, row] of Object.entries(own(own(raw).marks))) {
    if (!idOk(id) || !time(row?.duration)) continue;
    const mark = { duration: row.duration };
    for (const k of ["introStart", "introEnd", "credits"])
      if (time(row[k])) mark[k] = row[k];
    if (Object.keys(mark).length > 1) data.marks[id] = mark;
  }
  const options = own(own(raw).options);
  for (const k of ["next", "suggest"])
    if (typeof options[k] === "boolean") data.options[k] = options[k];
  return data;
}

export function createStore(profileId, storage) {
  const key = progressKey(profileId);
  const listeners = new Set();
  let state = empty(),
    issue = "",
    frozen = false;
  if (storage === undefined)
    try {
      storage = globalThis.localStorage;
    } catch {
      storage = null;
    }
  function read() {
    let text;
    try {
      if (!storage) throw Error();
      text = storage.getItem(key);
    } catch {
      issue = "storage";
      return null;
    }
    if (!text) return empty();
    try {
      const raw = JSON.parse(text);
      // Dados de uma versão futura ficam intactos até a página ser atualizada.
      if (raw?.version > VERSION) {
        frozen = true;
        issue = "version";
        return empty();
      }
      return sanitize(raw);
    } catch {
      return empty();
    }
  }
  state = read() || state;
  const emit = () => listeners.forEach((fn) => fn());
  return {
    key,
    get: () => state,
    issue: () => issue,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    // Outra aba pode ter gravado desde a última leitura deste perfil.
    reload() {
      if (issue === "storage") return;
      const fresh = read();
      if (fresh) state = fresh;
      emit();
    },
    update(change) {
      const base = issue ? state : read() || state;
      const next = structuredClone(base);
      change(next);
      state = next;
      if (!frozen && issue !== "version")
        try {
          if (!storage) throw Error();
          storage.setItem(key, JSON.stringify(state));
          issue = "";
        } catch {
          issue = "storage";
        }
      emit();
    },
  };
}

const ended = (position, duration) =>
  duration > 0 && position >= duration - Math.min(20, duration * 0.05);

export function record(store, id, { position, duration, finished = false }) {
  if (!time(position) || !time(duration) || !duration) return;
  const done = finished || ended(position, duration);
  if (!done && position < 3) return;
  store.update((d) => {
    d.episodes[id] = {
      position: done ? 0 : Math.round(position * 10) / 10,
      duration,
      // Rever um episódio concluído não apaga a marca de visto.
      done: done || !!d.episodes[id]?.done,
      stamp: Date.now(),
    };
  });
}
export const setWatched = (store, id, done) =>
  store.update((d) => {
    if (done)
      d.episodes[id] = {
        position: 0,
        duration: d.episodes[id]?.duration || 0,
        done: true,
        stamp: Date.now(),
      };
    else delete d.episodes[id];
  });
export const setFavorite = (store, id, on) =>
  store.update((d) => {
    if (on) d.favorites[id] = Date.now();
    else delete d.favorites[id];
  });
export const setOption = (store, name, value) =>
  store.update((d) => {
    d.options[name] = value;
  });

// Em cada série, o episódio mais recente decide: retomar ou seguir ao próximo.
export function continueWatching(data, locate, nextEpisode) {
  const recent = new Map();
  for (const [id, row] of Object.entries(data.episodes)) {
    const place = locate(id);
    if (!place) continue;
    const last = recent.get(place.show.id);
    if (!last || row.stamp > last.row.stamp)
      recent.set(place.show.id, { id, row, show: place.show });
  }
  return [...recent.values()]
    .sort((a, b) => b.row.stamp - a.row.stamp)
    .flatMap(({ id, row, show }) => {
      if (row.position > 0) return [{ show, id, row, resume: true }];
      const next = nextEpisode(id);
      if (!next) return [];
      const saved = data.episodes[next.id];
      if (saved?.done && !saved.position) return [];
      return [{ show, id: next.id, row: saved, resume: !!saved?.position }];
    });
}
