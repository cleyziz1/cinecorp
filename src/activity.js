export function activity(rows) {
  const playing = rows.filter((x) => x.watch);
  return {
    online: rows.length,
    watching: playing.length,
    rooms: new Set(playing.map((x) => x.room).filter(Boolean)).size,
    reports: rows.filter((x) => x.issue).map((x) => x.issue),
    blocked: true,
    checked: Date.now(),
  };
}
export function observe(raw) {
  if (typeof raw !== "string" || raw.length > 128) return null;
  try {
    const { watch, room, issue } = JSON.parse(raw);
    if (
      typeof watch !== "boolean" ||
      typeof room !== "string" ||
      (room && !/^[a-f0-9-]{36}$/.test(room))
    )
      return null;
    const result = { watch, room: watch ? room : "" };
    if (
      issue &&
      ["audio", "video", "trava", "legenda"].includes(issue.type) &&
      typeof issue.movie === "string" &&
      /^[a-f0-9]{12}$/.test(issue.movie)
    )
      result.issue = { movie: issue.movie, type: issue.type };
    return result;
  } catch {
    return null;
  }
}
export function audit(films) {
  const ids = new Set(),
    titles = new Set();
  return films.flatMap((m) => {
    const missing = [
      "title",
      "minutes",
      "year",
      "overview",
      "poster",
      "backdrop",
      "rating",
    ].filter((k) => !m[k] || m[k] === "0");
    if (!m.genres?.length) missing.push("genres");
    if (ids.has(m.id)) missing.push("id duplicado");
    ids.add(m.id);
    const key =
      String(m.title)
        .normalize("NFD")
        .replace(/\p{M}/gu, "")
        .toLowerCase()
        .trim() +
      " " +
      m.year;
    if (titles.has(key)) missing.push("possível duplicata");
    titles.add(key);
    return missing.length ? [{ title: m.title, missing }] : [];
  });
}
