// Intercala a seleção editorial com as entradas mais recentes do Drive.
export function rotation(films, highlights, previous = [], current) {
  const eligible = films.filter(
    (m) =>
      m.title &&
      m.title !== "Filme em processamento" &&
      (m.backdrop || m.poster),
  );
  const available = eligible.length ? eligible : films;
  const ids = new Set(available.map((m) => m.id));
  const existing = previous.filter((id) => ids.has(id));
  if (existing.length) {
    const known = new Set(existing);
    const arrivals = available.filter((m) => !known.has(m.id)).map((m) => m.id);
    existing.splice(existing.indexOf(current) + 1, 0, ...arrivals);
    return existing;
  }
  const pinned = highlights.filter((id) => ids.has(id));
  const other = available.map((m) => m.id).filter((id) => !pinned.includes(id));
  const order = [];
  for (const id of pinned) {
    order.push(id);
    if (other.length) order.push(other.shift());
  }
  return order.concat(other);
}
