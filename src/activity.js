export function activity(rows) {
  const playing = rows.filter((x) => x.watch);
  return {
    online: rows.length,
    watching: playing.length,
    rooms: new Set(playing.map((x) => x.room).filter(Boolean)).size,
    blocked: true,
    checked: Date.now(),
  };
}
export function observe(raw) {
  if (typeof raw !== "string" || raw.length > 128) return null;
  try {
    const { watch, room } = JSON.parse(raw);
    if (
      typeof watch !== "boolean" ||
      typeof room !== "string" ||
      (room && !/^[a-f0-9-]{36}$/.test(room))
    )
      return null;
    return { watch, room: watch ? room : "" };
  } catch {
    return null;
  }
}
export function audit(films) {
  const ids = new Set();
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
    return missing.length ? [{ title: m.title, missing }] : [];
  });
}
