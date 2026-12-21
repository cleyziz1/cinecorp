import seed from "./src/films.json" with { type: "json" };
import covers from "./editorial/capas.json" with { type: "json" };
import data from "./editorial/filmes.json" with { type: "json" };
const editions = new Map(seed.map((f) => [f.id, f]));
export function differentYear(a, b) {
  return !!(a?.year && b?.year && String(a.year) !== String(b.year));
}
export function conflicts(a, b) {
  return !!(
    a &&
    b &&
    (differentYear(a, b) ||
      (a.minutes &&
        b.minutes &&
        Math.abs(a.minutes - b.minutes) > Math.max(6, a.minutes * 0.07)))
  );
}
export function versionConflict(m) {
  return conflicts(editions.get(m.id), m);
}
export function enrich(items) {
  return items.map((m) => {
    // I.S.S. (IMDb tt13655120, 96 min). Preserva a capa escolhida no painel.
    if (
      m.id === "cfd4ee48a036" &&
      !m.poster &&
      (m.year === "2023" || m.year === "2024")
    ) {
      m = {
        ...m,
        title: "I.S.S.",
        originalTitle: m.originalTitle || "I.S.S.",
        year: m.year || "2023",
        minutes: m.minutes || 96,
        genres: m.genres?.length ? m.genres : ["Ficção científica", "Suspense"],
        rating: m.rating || "5.3",
        poster: "https://images.metahub.space/poster/medium/tt13655120/img",
        backdrop:
          m.backdrop ||
          "https://images.metahub.space/background/large/tt13655120/img",
        overview:
          !m.overview || m.overview === "Sinopse em processamento."
            ? "A bordo da Estação Espacial Internacional, astronautas americanos e russos tentam manter a convivência quando um conflito explode na Terra — até receberem ordens para assumir o controle da estação a qualquer custo."
            : m.overview,
        extra: {
          ...(m.extra || {}),
          director: m.extra?.director || "Gabriela Cowperthwaite",
        },
      };
    }
    // Edição de 155 minutos, TMDB 438631. Preserva a capa escolhida no painel.
    if (
      m.id === "948ffe8cad64" &&
      !m.poster &&
      m.year === "2021" &&
      m.minutes === 155
    ) {
      m = {
        ...m,
        title: "Duna",
        originalTitle: m.originalTitle || "Dune",
        year: "2021",
        genres: m.genres?.length ? m.genres : ["Ficção científica", "Aventura"],
        rating: m.rating || "7.8",
        poster:
          "https://image.tmdb.org/t/p/w500/d5NXSklXo0qyIYkgV94XAgMIckC.jpg",
        backdrop:
          m.backdrop ||
          "https://image.tmdb.org/t/p/w1280/lzWHmYdfeFiMIY4JaMmtR7GEli3.jpg",
        overview:
          !m.overview || m.overview === "Sinopse em processamento."
            ? "Em um futuro distante, Paul Atreides viaja ao perigoso planeta deserto de Arrakis para garantir o futuro de sua família e de seu povo em meio ao conflito pela especiaria mais valiosa do universo."
            : m.overview,
        extra: {
          ...(m.extra || {}),
          director: m.extra?.director || "Denis Villeneuve",
          saga: m.extra?.saga || "Duna: Coleção",
          tmdb: m.extra?.tmdb || "438631",
        },
      };
    }
    // Edição de 119 minutos, TMDB 530915. Preserva a capa escolhida no painel.
    if (
      m.id === "13310885f126" &&
      !m.poster &&
      m.minutes === 119 &&
      ((m.year === "1917" && m.title.startsWith("1917 2019 ")) ||
        (m.year === "2019" && m.title === "1917"))
    ) {
      m = {
        ...m,
        title: "1917",
        year: "2019",
        genres: m.genres?.length ? m.genres : ["Guerra", "Drama", "História"],
        poster:
          "https://image.tmdb.org/t/p/w500/m6VVgmwNdOWvLo8nlheLPQU5wr7.jpg",
        backdrop:
          m.backdrop ||
          "https://image.tmdb.org/t/p/w1280/2lBOQK06tltt8SQaswgb8d657Mv.jpg",
        overview:
          !m.overview || m.overview === "Sinopse em processamento."
            ? "Na Primeira Guerra Mundial, dois soldados britânicos atravessam as linhas inimigas para entregar uma ordem que pode salvar um batalhão inteiro."
            : m.overview,
      };
    }
    // IMDb tt8579674, consulta de 21/12/2026. Não substitui notas do catálogo.
    if (
      m.id === "13310885f126" &&
      m.title === "1917" &&
      String(m.year) === "2019" &&
      Number(m.minutes) === 119 &&
      !Number(m.rating)
    ) {
      m = { ...m, rating: "8.2" };
    }
    // Mulan (1998, IMDb tt0120762, TMDB 10674, 88 min). Preserva a capa escolhida no painel.
    if (
      m.id === "840960b3c3a9" &&
      !m.poster &&
      (!m.year || m.year === "1998")
    ) {
      m = {
        ...m,
        title: "Mulan",
        originalTitle: m.originalTitle || "Mulan",
        year: "1998",
        minutes: m.minutes || 88,
        genres: m.genres?.length
          ? m.genres
          : ["Animação", "Aventura", "Família"],
        rating: m.rating || "7.7",
        poster: "https://images.metahub.space/poster/medium/tt0120762/img",
        backdrop:
          m.backdrop ||
          "https://images.metahub.space/background/large/tt0120762/img",
        overview:
          !m.overview || m.overview === "Sinopse em processamento."
            ? "Para salvar seu pai idoso e doente de lutar na guerra, a jovem Mulan se disfarça de homem e se alista no exército imperial chinês, contando com a ajuda do dragão Mushu em uma jornada de coragem e honra."
            : m.overview,
        extra: {
          ...(m.extra || {}),
          director: m.extra?.director || "Tony Bancroft, Barry Cook",
          cast: m.extra?.cast?.length
            ? m.extra.cast
            : ["Ming-Na Wen", "Eddie Murphy", "BD Wong"],
          saga: m.extra?.saga || "Mulan: Coleção",
          tmdb: m.extra?.tmdb || "10674",
        },
      };
    }
    if (m.enriched) return m;
    const fixed =
      ["860dd8e1ff6c", "bfb2c7d1b5e7"].includes(m.id) &&
      seed.find((f) => f.id === m.id);
    if (fixed && fixed.minutes === m.minutes) {
      const { year, genres, rating, poster, backdrop } = fixed;
      m = { ...m, year, genres, rating, poster, backdrop };
    }
    // Identidades conferidas pela ficha editorial e pelo lançamento brasileiro.
    if (m.id === "98fb967f4b79" && m.year === "2026" && m.minutes === 71) {
      m = {
        ...m,
        title: "Meu Nome é Enéas: Muito Além dos 15 Segundos",
        genres: ["Documentário"],
        overview:
          "O documentário revisita a vida de Enéas Carneiro, médico e candidato à Presidência que ficou conhecido pelas breves aparições na propaganda eleitoral.",
      };
    }
    if (
      m.id === "4a665c9c8601" &&
      m.year === "2023" &&
      m.title === "Lamborghini - O Homem Por Trás da Lenda" &&
      (!m.minutes || Math.abs(m.minutes - 96) <= 3)
    ) {
      m = {
        ...m,
        title: "Lamborghini: O Homem Por Trás da Lenda",
        year: "2022",
        originalTitle: "Lamborghini: The Man Behind the Legend",
      };
    }
    if (
      m.id === "1f908a4c48cc" &&
      m.title === "Até o Último Homem" &&
      m.year === "2017" &&
      m.minutes === 139
    ) {
      m = { ...m, year: "2016", originalTitle: "Hacksaw Ridge" };
    }
    if (m.id === "92a053b1dd93" && m.minutes === 97) {
      m = {
        ...m,
        title: "Procurando Dory",
        originalTitle: "Finding Dory",
        year: "2016",
        genres: ["Animação", "Aventura", "Família"],
        overview:
          "Uma lembrança de infância leva Dory a procurar os pais. Com Marlin e Nemo, ela atravessa o oceano até a costa da Califórnia.",
      };
    }
    if (differentYear(editions.get(m.id), m)) return { ...m, extra: {} };
    const art = covers[m.id];
    if (
      art &&
      ["/art/capas/" + m.id + ".jpg", "/art/capas/" + m.id + ".webp"].includes(
        art.poster,
      )
    ) {
      m = {
        ...m,
        poster: art.poster,
        backdrop:
          art.backdrop === "/art/capas/" + m.id + "-fundo.jpg"
            ? art.backdrop
            : m.backdrop || art.poster,
      };
    }
    return { ...m, extra: data[m.id] || {} };
  });
}
