import films from "./shortFilms.json" with { type: "json" };
export const shorts = films;
export function otherVideo(key) {
  const item = films.find((v) => v.id === key);
  if (item?.src)
    return { ...item, video: true, kind: "classic", embed: item.src };
  const match = /^vimeo\/([1-9]\d{0,11})$/.exec(key);
  if (match)
    return {
      title: "Vimeo",
      ...item,
      id: key,
      kind: "vimeo",
      video: true,
      url: "https://vimeo.com/" + match[1],
      embed:
        "https://player.vimeo.com/video/" + match[1] + "?dnt=1&playsinline=1",
    };
  return null;
}
export function vimeoLink(input) {
  try {
    const url = new URL(input.trim());
    if (url.protocol !== "https:" || url.username || url.password || url.port)
      return null;
    const path =
      url.hostname === "player.vimeo.com"
        ? /^\/video\/(\d+)\/?$/
        : ["vimeo.com", "www.vimeo.com"].includes(url.hostname)
          ? /^\/(\d+)\/?$/
          : null;
    const id = path?.exec(url.pathname)?.[1];
    return id ? otherVideo("vimeo/" + id) : null;
  } catch {
    return null;
  }
}
export function findShorts(query) {
  const norm = (s) =>
    s
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim()
      .toLowerCase();
  return films.filter((s) =>
    norm(
      [s.title, s.author, s.src ? "Wikimedia Commons" : "Vimeo"].join(" "),
    ).includes(norm(query)),
  );
}
export function fileInvite(key) {
  return /^file\/[a-f0-9]{24}$/.test(key);
}
export async function localVideo(file) {
  // A impressão é local. O convite não contém o nome nem os bytes do arquivo.
  const bytes = await new Blob([
    String(file.size),
    file.slice(0, 65536),
    file.slice(-65536),
  ]).arrayBuffer();
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const id =
    "file/" +
    Array.from(hash.slice(0, 12), (v) => v.toString(16).padStart(2, "0")).join(
      "",
    );
  return { id, title: file.name, kind: "file", video: true, file };
}
