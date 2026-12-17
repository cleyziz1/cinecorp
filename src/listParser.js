import { liveKey, liveSource } from "./live.js";
export const maxList = 256 * 1024;
export function parseList(text) {
  if (text.length > maxList) throw Error("A lista deve ter até 256 KB.");
  const entries = new Map();
  let title = "",
    group = "",
    skipped = 0;
  for (const line of text.split(/\r?\n/)) {
    const s = line.trim();
    if (!s) continue;
    if (s.startsWith("#EXTINF:")) {
      title = s
        .slice(s.indexOf(",") + 1)
        .trim()
        .slice(0, 100);
      group = s.match(/group-title="([^"]{1,48})"/i)?.[1] || "";
      continue;
    }
    if (s.startsWith("#")) continue;
    const key = s.length <= 1500 ? liveKey(s) : null;
    if (!key || entries.has(key) || entries.size >= 100) skipped++;
    else {
      const provider = liveSource(key).provider;
      const label =
        title && !/(:\/\/|[?&]\w+=)/.test(title)
          ? title
          : provider + " · " + key;
      entries.set(key, {
        key,
        title: label,
        group: /(:\/\/|[?&]\w+=)/.test(group) ? "" : group,
        provider,
      });
    }
    title = group = "";
  }
  return { items: [...entries.values()], skipped };
}
export function webMatches(list, query) {
  const normalize = (s) =>
    s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const words = normalize(query).trim().split(/\s+/);
  return list.filter((v) =>
    words.every((w) =>
      normalize([v.title, v.provider, v.group].join(" ")).includes(w),
    ),
  );
}
