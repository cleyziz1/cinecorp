const clean = (s) =>
  String(s || "")
    .trim()
    .slice(0, 1800);
const key = (s) =>
  clean(s)
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/&/g, " e ")
    .replace(/[^\p{L}\d]+/gu, " ")
    .trim();
const year = (s) => clean(s).match(/^(19|20)\d\d/)?.[0] || "";
const image = (file, size = "w500") =>
  /^\/[\w-]{5,120}\.jpg$/.test(file)
    ? "https://image.tmdb.org/t/p/" + size + file
    : null;
const yt = (id) =>
  /^[\w-]{11}$/.test(id) ? "https://www.youtube.com/watch?v=" + id : null;
const genresPt = {
  Action: "Ação",
  Adventure: "Aventura",
  Animation: "Animação",
  Comedy: "Comédia",
  Crime: "Crime",
  Documentary: "Documentário",
  Drama: "Drama",
  Family: "Família",
  Fantasy: "Fantasia",
  History: "História",
  Horror: "Terror",
  Music: "Música",
  Musical: "Musical",
  Mystery: "Mistério",
  Romance: "Romance",
  "Sci-Fi": "Ficção científica",
  "Science Fiction": "Ficção científica",
  Thriller: "Suspense",
  War: "Guerra",
  Western: "Faroeste",
  Biography: "Biografia",
  Sport: "Esporte",
  Short: "Curta-metragem",
};
export const daily = 250;
export function provider(db, env, request = fetch) {
  const token = env.TMDB_TOKEN?.trim();
  const source = token ? "TMDB" : "Cinemeta";
  const budget = () => {
    const day = new Date().toISOString().slice(0, 10),
      last = db.get("daily");
    return last?.day === day ? last : { day, count: 0 };
  };
  async function read(path, params = {}) {
    const url = new URL(
      path,
      token ? "https://api.themoviedb.org/3/" : "https://v3-cinemeta.strem.io/",
    );
    if (token)
      url.search = new URLSearchParams({ language: "pt-BR", ...params });
    const b = budget();
    if (b.count >= daily || b.until > Date.now()) throw Error("limit");
    db.put("daily", { ...b, count: b.count + 1 });
    const r = await request(url, {
      headers: token ? { Authorization: "Bearer " + token } : {},
      redirect: "manual",
      signal: AbortSignal.timeout(3900),
    });
    if (!r.ok) {
      if ([401, 403, 429].includes(r.status))
        db.put("daily", {
          ...budget(),
          until: Date.now() + 3600000,
          reason: r.status === 429 ? "Limite da fonte" : "Conferir conexão",
        });
      throw Error("provider");
    }
    return r.json();
  }
  async function search(query) {
    if (
      typeof query !== "string" ||
      query.length > 120 ||
      !key(query) ||
      key(query).length < 2
    )
      return [];
    if (token) {
      const { results } = await read("search/movie", {
        query,
        include_adult: "false",
      });
      return results
        .filter((x) => !x.adult && Number.isSafeInteger(x.id))
        .map((x) => ({
          id: String(x.id),
          title: clean(x.title),
          originalTitle: clean(x.original_title),
          year: year(x.release_date),
          poster: image(x.poster_path),
        }));
    }
    const { metas } = await read(
      "catalog/movie/top/search=" + encodeURIComponent(query) + ".json",
    );
    return metas
      .filter((x) => x.type === "movie" && /^tt\d+$/.test(x.id))
      .map((x) => ({
        id: x.id,
        title: clean(x.name),
        year: year(x.releaseInfo),
        poster: "https://images.metahub.space/poster/small/" + x.id + "/img",
      }));
  }
  async function details(id) {
    if (!token) {
      if (!/^tt\d{5,12}$/.test(id)) throw Error();
      const { meta: m } = await read("meta/movie/" + id + ".json");
      if (m.id !== id || m.type !== "movie") throw Error();
      const poster = "https://images.metahub.space/poster/small/" + id + "/img",
        backdrop =
          "https://images.metahub.space/background/medium/" + id + "/img";
      const trailers = (m.trailers || [])
        .filter((t) => t.type === "Trailer" && yt(t.source))
        .map((t) => ({ url: yt(t.source), name: "Trailer · Cinemeta" }));
      return {
        posters: [poster],
        backdrops: [backdrop],
        trailers,
        movie: {
          poster,
          backdrop,
          title: clean(m.name),
          year: year(m.releaseInfo),
          overview: "",
          genres: (m.genres || [])
            .filter((g) => Object.hasOwn(genresPt, g))
            .map((g) => genresPt[g]),
          minutes: parseInt(m.runtime) || null,
          rating: clean(m.imdbRating),
          extra: {
            director: m.director?.join(", "),
            cast: m.cast?.slice(0, 8),
            country: clean(m.country),
            trailer: trailers[0]?.url,
            unverified: true,
          },
        },
      };
    }
    if (!/^[1-9]\d{0,9}$/.test(id)) throw Error();
    const m = await read("movie/" + id, {
      append_to_response: "credits,release_dates,images,videos,translations",
      include_image_language: "pt,null,en",
      include_video_language: "pt,en,null",
    });
    if (String(m.id) !== id || m.adult || !m.title) throw Error();
    const arts = (items, first, size) =>
      [
        ...new Set(
          [
            image(first, size),
            ...(items || []).map((i) => image(i.file_path, size)),
          ].filter(Boolean),
        ),
      ].slice(0, 8);
    const posters = arts(m.images?.posters, m.poster_path, "w500"),
      backdrops = arts(m.images?.backdrops, m.backdrop_path, "w1280");
    const rank = (v) =>
      v.iso_639_1 !== "pt"
        ? 10
        : (v.iso_3166_1 === "BR" ? 0 : 4) +
          (/dublad|\bdub\b/i.test(v.name)
            ? 0
            : /legendad/i.test(v.name)
              ? 2
              : 1);
    const trailers = (m.videos?.results || [])
      .filter(
        (v) =>
          v.official &&
          v.site === "YouTube" &&
          v.type === "Trailer" &&
          yt(v.key),
      )
      .sort((a, b) => rank(a) - rank(b))
      .slice(0, 10)
      .map((v) => ({
        name: [v.iso_3166_1, clean(v.name)].filter(Boolean).join(" · "),
        url: yt(v.key),
        language: v.iso_639_1,
      }));
    if (!trailers.length) {
      for (const v of m.videos?.results || []) {
        if (
          v.official &&
          v.site === "YouTube" &&
          v.type === "Teaser" &&
          yt(v.key)
        ) {
          trailers.push({
            name: clean(v.name),
            url: yt(v.key),
            language: v.iso_639_1,
            kind: "Teaser",
          });
          break;
        }
      }
    }
    const translations = m.translations?.translations || [];
    const overview =
      translations.find((t) => t.iso_639_1 === "pt" && t.iso_3166_1 === "BR")
        ?.data?.overview || m.overview;
    return {
      posters,
      backdrops,
      trailers,
      movie: {
        title: clean(m.title),
        originalTitle: clean(m.original_title),
        year: year(m.release_date),
        overview: clean(overview),
        genres: m.genres?.map((g) => g.name) || [],
        rating: m.vote_average > 0 ? Number(m.vote_average).toFixed(1) : null,
        minutes: m.runtime || null,
        poster: posters[0],
        backdrop: backdrops[0],
        extra: {
          director: m.credits?.crew
            ?.filter((c) => c.job === "Director")
            .map((c) => c.name)
            .join(", "),
          cast: m.credits?.cast?.slice(0, 8).map((c) => c.name),
          country: m.production_countries?.map((c) => c.name).join(", "),
          certificate: m.release_dates?.results
            ?.find((c) => c.iso_3166_1 === "BR")
            ?.release_dates?.find((r) => r.certification)?.certification,
          saga: m.belongs_to_collection?.name,
          trailer: trailers[0]?.url,
          trailerLanguage: trailers[0]?.language,
          trailerKind: trailers[0]?.kind,
          tmdb: id,
        },
      },
    };
  }
  async function weekly() {
    if (!token || budget().count >= daily - 20) return [];
    const { results } = await read("trending/movie/week");
    if (!Array.isArray(results)) throw Error("ranking");
    return results
      .filter((m) => !m.adult && Number.isSafeInteger(m.id))
      .slice(0, 20)
      .map((m) => String(m.id));
  }
  return { source, budget, search, details, weekly };
}
export function match(movie, results) {
  const exact = results.filter(
    (x) =>
      [x.title, x.originalTitle].some((t) => key(t) === key(movie.title)) &&
      (!movie.year || x.year === String(movie.year)),
  );
  return exact.length === 1 ? exact[0] : null;
}
// Só relaxa o ano com título único e duração medida. O detalhe é
// conferido novamente antes de gravar, inclusive se a busca mudar de ano.
export async function identify(movie, api) {
  const results = await api.search(movie.title);
  if (
    !results.length &&
    movie.originalTitle &&
    key(movie.originalTitle) !== key(movie.title)
  ) {
    const query = { ...movie, title: movie.originalTitle };
    const pick = match(query, await api.search(query.title));
    if (pick) return { pick, query };
  }
  const exact = match(movie, results);
  if (exact) {
    // Sem ano ou duração, só aceitar um título longo e único confirmado
    // também pela pesquisa independente do título original.
    if (
      !movie.year &&
      !movie.minutes &&
      api.source === "TMDB" &&
      key(movie.title).split(" ").length >= 5 &&
      key(movie.title) === key(exact.title) &&
      exact.year &&
      exact.originalTitle &&
      key(exact.originalTitle) !== key(movie.title)
    ) {
      const original = match(
        { title: exact.originalTitle },
        await api.search(exact.originalTitle),
      );
      if (original?.id === exact.id && original.year === exact.year)
        return {
          pick: exact,
          query: { ...movie, year: exact.year },
          bilingual: true,
        };
    }
    return { pick: exact, query: movie };
  }
  if (!movie.year || !movie.minutes) return null;
  const titleOnly = { ...movie, year: "" };
  const unique = match(titleOnly, results);
  if (unique && Math.abs(Number(unique.year) - Number(movie.year)) === 1)
    return {
      pick: unique,
      query: { ...movie, year: unique.year },
      variant: true,
    };
  if (
    /\s+1$/u.test(movie.title) &&
    !results.some((x) => match(titleOnly, [x]))
  ) {
    const query = { ...movie, title: movie.title.replace(/\s+1$/u, "") };
    const pick = match(query, await api.search(query.title));
    if (pick) return { pick, query, variant: true };
  }
  return null;
}
export function confidence(movie, candidate) {
  if (!match(movie, [candidate]) || !candidate.year) return 0;
  const timed = movie.minutes && candidate.minutes;
  if (
    timed &&
    Math.abs(movie.minutes - candidate.minutes) >
      Math.max(6, movie.minutes * 0.07)
  )
    return 0;
  return movie.year ? 98 : timed ? 95 : 80;
}
