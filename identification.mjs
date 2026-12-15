// Correspondências revisadas pelo título, independentes do arquivo do Drive.
const reviewed = {
  "barbie e as sapatilhas magicas": {
    title: "Barbie e as Sapatilhas Mágicas",
    imdb: "tt2630134",
    year: "2013",
    rating: "5.8",
    minutes: 75,
    genres: ["Animação", "Família"],
    overview:
      "Ao experimentar um par de sapatilhas cor-de-rosa, Kristyn e sua amiga Hailey entram no mundo dos balés clássicos. Para voltar para casa, Kristyn precisa enfrentar a Rainha da Neve e encontrar seu próprio jeito de dançar.",
  },
  "barbie a princesa e a pop star": {
    title: "Barbie: A Princesa e a Pop Star",
    imdb: "tt2396690",
    year: "2012",
    rating: "6.0",
    minutes: 86,
    genres: ["Animação", "Família", "Música"],
    overview:
      "Tori sonha em cantar nos palcos e Keira quer conhecer a vida no palácio. Uma troca de identidades leva as duas a descobrir um segredo que ameaça o reino de Meribella.",
  },
};
const key = (value) =>
  value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\d]+/gu, " ")
    .trim();
export const cleanTitle = (title) =>
  title
    .replace(/\.(avi|mp4|mkv|webm|m4v|mov)$/i, "")
    .replace(/(?:^|\s)@[\w.-]+.*$/, "")
    .replace(/\s*\(converted by [^)]*\)\s*$/i, "")
    .replace(/_+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
function art(id) {
  return {
    poster: "https://images.metahub.space/poster/small/" + id + "/img",
    backdrop: "https://images.metahub.space/background/medium/" + id + "/img",
  };
}
export function editorial(title, year) {
  const entry = reviewed[key(title)];
  if (!entry || (year && String(year) !== entry.year)) return;
  const { imdb, ...data } = entry;
  return { ...data, ...art(imdb) };
}
const cache = new Map();
const endpoint = "https://v3-cinemeta.strem.io/";
async function search(movie, request) {
  const { title, year } = movie;
  if (!/^[\p{L}\p{N}\s,’'!:()-]{3,100}$/u.test(title)) return;
  const signal = AbortSignal.timeout(3500);
  async function read(path) {
    const response = await request(endpoint + path, {
      signal,
      redirect: "manual",
    });
    if (!response.ok) throw Error();
    return response.json();
  }
  const { metas } = await read(
    "catalog/movie/top/search=" + encodeURIComponent(title) + ".json",
  );
  const matches = metas.filter(
    (x) =>
      x.type === "movie" &&
      /^tt\d+$/.test(x.id) &&
      key(x.name) === key(title) &&
      (!year || x.releaseInfo === year),
  );
  if (matches.length !== 1) return;
  const { meta } = await read("meta/movie/" + matches[0].id + ".json");
  if (meta.id !== matches[0].id || !/^(\d{4})$/.test(meta.releaseInfo)) return;
  return {
    ...art(meta.id),
    year: meta.releaseInfo,
    minutes: parseInt(meta.runtime) || null,
    rating:
      +meta.imdbRating > 0 && +meta.imdbRating <= 10
        ? String(meta.imdbRating)
        : null,
  };
}
export async function complete(films, request = fetch) {
  const waiting = films.filter(
    (m) =>
      m.title !== "Filme em processamento" &&
      (!m.poster || m.poster.includes("/poster_fallback.jpg")) &&
      (!m.year || !m.genres.length),
  );
  // Limita as consultas de reserva e deixa a reprodução independente delas.
  const now = Date.now();
  for (const [k, item] of cache) if (item.until <= now) cache.delete(k);
  const lookup = (m) => m.title + "|" + m.year;
  await Promise.all(
    waiting
      .filter((m) => !cache.has(lookup(m)))
      .slice(0, 3)
      .map(async (m) => {
        const data = await search(m, request).catch(() => null);
        cache.set(lookup(m), { data, until: now + (data ? 86400000 : 900000) });
      }),
  );
  if (!waiting.length) return films;
  return films.map((m) => {
    const data = waiting.includes(m) && cache.get(lookup(m))?.data;
    if (!data) return m;
    return {
      ...m,
      ...data,
      backdrop:
        m.backdrop && !m.backdrop.includes("/poster_fallback.jpg")
          ? m.backdrop
          : data.backdrop,
      minutes: m.minutes || data.minutes,
      rating: m.rating || data.rating,
    };
  });
}
