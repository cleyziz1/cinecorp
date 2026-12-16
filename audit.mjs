import { readFileSync, existsSync } from "node:fs";
import films from "./src/films.json" with { type: "json" };
import { audit } from "./src/activity.js";
const issues = audit(films);
const editorial = existsSync("editorial/filmes.json")
  ? JSON.parse(readFileSync("editorial/filmes.json", "utf8"))
  : {};
const seen = new Set();
for (const m of films) {
  const key =
    m.title.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase() +
    " " +
    m.year;
  const missing = [];
  if (seen.has(key)) missing.push("possível duplicata");
  seen.add(key);
  if (!/^[a-f0-9]{12}$/.test(m.id)) missing.push("identificador inválido");
  for (const k of ["poster", "backdrop"]) {
    const url = m[k];
    if (!url?.startsWith("/art/")) continue;
    if (
      !/^\/art\/[\w.-]+$/.test(url) ||
      !existsSync("public" + url) ||
      readFileSync("public" + url).length < 128
    )
      missing.push("arte inválida " + k);
  }
  const extra = editorial[m.id];
  if (extra) {
    if (extra.cast && !Array.isArray(extra.cast))
      missing.push("elenco inválido");
    if (
      extra.trailer &&
      !/^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/.test(extra.trailer)
    )
      missing.push("trailer inválido");
    for (const k of ["intro", "credits"])
      if (
        extra[k] != null &&
        (!Number.isFinite(extra[k]) ||
          extra[k] < 0 ||
          extra[k] > m.minutes * 60)
      )
        missing.push("tempo inválido " + k);
  }
  if (missing.length) issues.push({ title: m.title, missing });
}
console.log(
  "Catálogo local ·",
  films.length,
  "filmes ·",
  issues.length,
  "alertas",
);
for (const issue of issues) console.log(issue.title, issue.missing.join(", "));
console.log(
  "Somente dados e artes locais. Disponibilidade da origem e qualidade do áudio não verificadas.",
);
if (issues.some((i) => i.missing.some((x) => x.includes("inválid"))))
  process.exitCode = 1;
