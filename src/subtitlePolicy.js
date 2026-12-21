// Only confirmed Portuguese tracks may be selected automatically.
export function isPortugueseSubtitle(item) {
  const code = item.langBcp || item.language || item.lang;
  if (code && code !== "und")
    return /^(pt([-_]br|[-_]pt)?|por|pob)$/i.test(code);
  return (
    item.isPt === true ||
    /(?:^|[^a-z])(pt([-_ ]?br)?|por|pob|portugu[eê]s|portuguese)(?:$|[^a-z])/i.test(
      [item.label, item.name].filter(Boolean).join(" "),
    )
  );
}

export function wantsPortuguese(isAnime, pref, language) {
  if (isAnime) return pref === "original";
  // Compatibility with legacy film status messages. Unknown states stay off.
  return (
    /^(en|eng|es|spa|ja|jp|jpn|fr|fra|zh|ko)$/i.test(language || "") ||
    /^(sem faixa em portugu[eê]s\b|original\b|ingl[eê]s\b|japon[eê]s\b|chin[eê]s\b|coreano\b|franc[eê]s\b|espanhol\b|italiano\b|alem[aã]o\b)/i.test(
      language || "",
    )
  );
}
