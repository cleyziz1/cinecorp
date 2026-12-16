const movie = /^[a-f0-9]{12}$/;
export function pack(shelf) {
  const films = {};
  for (const [id, row] of Object.entries(shelf)) {
    if (!movie.test(id) || !row || typeof row !== "object") continue;
    const target = {};
    if ([1, -1].includes(row.vote)) target.vote = row.vote;
    for (const k of ["bookmark", "intro", "credits"])
      if (Number.isFinite(row[k]) && row[k] >= 0 && row[k] <= 86400)
        target[k] = row[k];
    for (const k of ["dismiss", "hide", "favorite", "again"])
      if (row[k] === true) target[k] = true;
    if (Object.keys(target).length) films[id] = target;
  }
  const lists = shelf.custom?.lists || [];
  if (!Array.isArray(lists) || lists.length > 24)
    throw Error("Limite de 24 listas.");
  const options = {};
  const src = shelf.options || {};
  if (["white", "cyan", "yellow"].includes(src.color))
    options.color = src.color;
  if ([20, 24, 28, 32, 40, 48].includes(src.font)) options.font = src.font;
  if (["off", "hover", "visible"].includes(src.crew)) options.crew = src.crew;
  if (typeof src.auto === "boolean") options.auto = src.auto;
  return {
    version: 1,
    films,
    options,
    lists: lists.map(({ name, ids }) => {
      if (
        typeof name !== "string" ||
        !name.trim() ||
        name.length > 50 ||
        !Array.isArray(ids) ||
        ids.length > 200 ||
        !ids.every((id) => typeof id === "string" && movie.test(id))
      )
        throw Error("Lista inválida.");
      return { name: name.trim(), ids: [...new Set(ids)] };
    }),
  };
}
export function unpack(data) {
  if (
    data?.version !== 1 ||
    !Array.isArray(data.lists) ||
    !data.films ||
    typeof data.films !== "object"
  )
    throw Error("Arquivo incompatível.");
  const valid = pack({
    ...data.films,
    options: data.options,
    custom: { lists: data.lists },
  });
  if (JSON.stringify(valid) !== JSON.stringify(data))
    throw Error("Confira os dados da biblioteca.");
  return valid;
}
export function restore(shelf, data) {
  const valid = unpack(data);
  const result = {
    ...shelf,
    custom: { ...shelf.custom, lists: valid.lists },
    options: { ...shelf.options, ...valid.options },
  };
  for (const id of new Set([
    ...Object.keys(shelf),
    ...Object.keys(valid.films),
  ])) {
    if (!movie.test(id)) continue;
    const entry = { ...shelf[id] };
    for (const key of [
      "vote",
      "bookmark",
      "intro",
      "credits",
      "dismiss",
      "hide",
      "favorite",
      "again",
    ])
      delete entry[key];
    result[id] = { ...entry, ...valid.films[id] };
  }
  return result;
}
