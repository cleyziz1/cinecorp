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
    if (m.enriched) return m;
    const fixed =
      ["860dd8e1ff6c", "bfb2c7d1b5e7"].includes(m.id) &&
      seed.find((f) => f.id === m.id);
    if (fixed && fixed.minutes === m.minutes) {
      const { year, genres, rating, poster, backdrop } = fixed;
      m = { ...m, year, genres, rating, poster, backdrop };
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
