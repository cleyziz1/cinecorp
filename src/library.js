const clean = (value) =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
const sagas = [
  "Carros",
  "Barbie",
  "Batman",
  "Hot Wheels AcceleRacers",
  "Velozes e Furiosos",
  "Zootopia",
  "Minions",
  "Capitão América",
  "Stitch",
  "Homem-Aranha",
  "Harry Potter",
];
export function collection(movie) {
  if (movie.extra?.saga) return movie.extra.saga;
  const title = " " + clean(movie.title.replace(/&/g, " e ")) + " ";
  return sagas.find((s) => title.includes(" " + clean(s) + " ")) || "";
}
function near(a, b) {
  if (a.length < 5 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0,
    j = 0,
    errors = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++errors > 1) return false;
    if (a.length >= b.length) i++;
    if (b.length >= a.length) j++;
  }
  return errors + a.length - i + b.length - j <= 1;
}
export function matches(movie, q, expanded = false, fuzzy = true) {
  if (!q.trim()) return true;
  const title = clean([movie.title, movie.originalTitle].join(" "));
  const index = expanded
    ? clean(
        [
          title,
          movie.overview,
          movie.extra?.director,
          ...(movie.extra?.cast || []),
          collection(movie),
        ].join(" "),
      )
    : title;
  const words = index.split(" ");
  return clean(q)
    .split(" ")
    .every(
      (t) =>
        (t.length <= 2
          ? words.some((w) => w.startsWith(t))
          : index.includes(t)) ||
        (fuzzy && title.split(" ").some((w) => near(t, w))),
    );
}
export const rating = (a, b) => Number(b.rating || 0) - Number(a.rating || 0);
export function recommend(films, seeds, status) {
  const weights = new Map();
  for (const m of seeds)
    for (const g of m.genres) weights.set(g, (weights.get(g) || 0) + 1);
  const score = (m) => m.genres.reduce((n, g) => n + (weights.get(g) || 0), 0);
  return films
    .filter(
      (m) =>
        !seeds.includes(m) &&
        !status(m).dismiss &&
        status(m).vote !== -1 &&
        score(m) > 0,
    )
    .sort((a, b) => score(b) - score(a) || rating(a, b));
}
export function state(remote = {}, local = {}) {
  const entry = { ...remote, ...local };
  const done =
    entry.done ??
    (entry.duration > 0 &&
      (entry.position === 0 || entry.position >= entry.duration - 8));
  return {
    ...entry,
    done,
    started: !!(done || entry.position > 3),
    resume: !done && entry.position > 3 && entry.position < entry.duration - 8,
  };
}
export function browse(items, status, filters, query, genre) {
  const { mode, sort, year, until, stars, limit, saga } = filters;
  const eligible = items.filter((m) => {
    const s = status(m),
      mins = m.minutes || Math.round(s.duration / 60);
    return (
      (!genre || m.genres.includes(genre)) &&
      (!filters.resolution ||
        Math.max(+s.height || 0, +m.qualityHeight || 0) >=
          +filters.resolution) &&
      (!filters.second || m.genres.includes(filters.second)) &&
      (!filters.audio || s.audio?.includes(filters.audio)) &&
      (!year || Number(m.year) >= +year) &&
      (!until || (+m.year > 0 && Number(m.year) <= +until)) &&
      (!limit || (mins > 0 && mins <= +limit)) &&
      (!stars || +m.rating >= +stars) &&
      (!saga || collection(m) === saga) &&
      (!mode ||
        {
          history: s.started,
          done: s.done,
          fresh: !s.started,
          resume: s.resume,
          liked: s.vote === 1,
          favorite: s.favorite,
          again: s.again,
        }[mode])
    );
  });
  const expanded = filters.scope === "ampla";
  const exact = eligible.filter((m) => matches(m, query, expanded, false));
  // Só sugerir grafias próximas se não houver resultados, evitando Homer → Homem.
  const list = exact.length
    ? exact
    : eligible.filter((m) => matches(m, query, expanded));
  const order = {
    rating,
    alpha: (a, b) => a.title.localeCompare(b.title, "pt-BR"),
    year: (a, b) => b.year - a.year,
    short: (a, b) =>
      (a.minutes || status(a).duration / 60 || Infinity) -
      (b.minutes || status(b).duration / 60 || Infinity),
  }[sort];
  if (order) return list.sort(order);
  if (mode === "history" || mode === "resume")
    return list.sort((a, b) => (status(b).stamp || 0) - (status(a).stamp || 0));
  if (saga)
    return list.sort(
      (a, b) =>
        (+a.year || Infinity) - (+b.year || Infinity) ||
        a.title.localeCompare(b.title, "pt-BR"),
    );
  return list;
}
export function readShelf(key) {
  try {
    return JSON.parse(localStorage.getItem(key)) || {};
  } catch {
    return {};
  }
}
export function shelfKey(user) {
  return user
    ? user.id != null
      ? "cinecorp.shelf.1.user." + user.id
      : null
    : "cinecorp.shelf.1.guest";
}
