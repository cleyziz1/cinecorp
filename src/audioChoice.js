const fold = (value) =>
  String(value || "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
export function portugueseScore({
  language,
  label,
  commentary,
  description,
  main,
}) {
  const code = fold(language),
    name = fold(label);
  if (commentary || /\b(commentary|comentarios?|diretor|director)\b/.test(name))
    return 0;
  const br =
    /^(pob|pbr|ptbr|bra|(?:pt|por) br)\b/.test(code) ||
    /\b(pt br|ptbr|pob|brasil|brazil|brasileir[oa])\b/.test(name);
  const pt =
    br ||
    /^(pt|por|portuguese|portugues)\b/.test(code) ||
    /\b(pt|por|portugues|portuguese|dublad[oa])\b/.test(name);
  if (!pt) return 0;
  return (
    10 +
    (br ? 4 : 0) +
    (main ? 1 : 0) -
    (description || /\b(audiodescricao|audio description)\b/.test(name) ? 7 : 0)
  );
}
export function portugueseTrack(tracks) {
  let best,
    score = 0;
  for (const t of tracks) {
    const n = portugueseScore(t);
    if (n > score) {
      best = t;
      score = n;
    }
  }
  return best;
}
export function originalAnimeScore({ language, label, commentary }) {
  const code = fold(language),
    name = fold(label);
  if (commentary || /\b(commentary|comentarios?|diretor|director)\b/.test(name))
    return 0;
  if (
    /^(ja|jp|jpn|japanese|japones)\b/.test(code) ||
    /\b(ja|jpn|japanese|japones|nihongo|original)\b/.test(name)
  )
    return 14;
  if (
    /^(zh|zho|chi|cmn|yue|chinese|chines|mandarin)\b/.test(code) ||
    /\b(chinese|chines|mandarin|cantonese|cantones)\b/.test(name)
  )
    return 13;
  if (
    /^(ko|kor|korean|coreano)\b/.test(code) ||
    /\b(korean|coreano)\b/.test(name)
  )
    return 13;
  return 0;
}
export function originalAnimeTrack(tracks) {
  let best,
    score = 0;
  for (const t of tracks) {
    const n = originalAnimeScore(t);
    if (n > score) {
      best = t;
      score = n;
    }
  }
  return best;
}
export function trackDisplayName(t, index = 0) {
  const code = fold(t?.language),
    name = fold(t?.label);
  if (portugueseScore(t) > 0) return "Português (Dublado)";
  if (
    /^(ja|jp|jpn|japanese|japones)\b/.test(code) ||
    /\b(japanese|japones|nihongo)\b/.test(name)
  )
    return "Japonês (Original)";
  if (
    /^(zh|zho|chi|cmn|yue|chinese|chines|mandarin)\b/.test(code) ||
    /\b(chinese|chines|mandarin|cantonese|cantones)\b/.test(name)
  )
    return "Chinês (Original)";
  if (
    /^(ko|kor|korean|coreano)\b/.test(code) ||
    /\b(korean|coreano)\b/.test(name)
  )
    return "Coreano (Original)";
  if (
    /^(en|eng|english|ingles)\b/.test(code) ||
    /\b(english|ingles)\b/.test(name)
  )
    return "Inglês";
  if (
    /^(es|spa|spanish|espanhol)\b/.test(code) ||
    /\b(spanish|espanhol)\b/.test(name)
  )
    return "Espanhol";
  if (t?.label?.trim()) return t.label.trim().slice(0, 32);
  if (t?.language?.trim()) return t.language.trim().toUpperCase().slice(0, 12);
  return `Faixa ${index + 1}`;
}
export function chooseAudioTrack(tracks, pref = "pt") {
  if (!Array.isArray(tracks) || !tracks.length) return null;
  if (typeof pref === "number" && tracks[pref]) return tracks[pref];
  if (pref === "original") {
    return originalAnimeTrack(tracks) || tracks[0];
  }
  return portugueseTrack(tracks) || tracks[0];
}
export function nativePortuguese(video) {
  const tracks = Array.from(video.audioTracks || []);
  const target = portugueseTrack(tracks);
  if (!target) return false;
  try {
    target.enabled = true;
    for (const track of tracks) if (track !== target) track.enabled = false;
    return !!target.enabled;
  } catch {
    return false;
  }
}
