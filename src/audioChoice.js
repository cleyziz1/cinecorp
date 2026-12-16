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
