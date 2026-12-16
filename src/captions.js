function seconds(raw) {
  return raw
    .replace(",", ".")
    .split(":")
    .reduce((total, n) => 60 * total + Number(n), 0);
}
export function captions(text) {
  const rows = [];
  for (const block of text.replace(/\r/g, "").split(/\n\s*\n/)) {
    const lines = block.trim().split("\n");
    const index = lines.findIndex((line) => line.includes("-->"));
    if (index < 0) continue;
    const match = /^([\d:]+[.,]\d+)\s+-->\s+([\d:]+[.,]\d+)/.exec(lines[index]);
    if (!match) continue;
    const from = seconds(match[1]),
      to = seconds(match[2]);
    if (Number.isFinite(from) && Number.isFinite(to) && to > from)
      rows.push({
        from,
        to,
        text: lines
          .slice(index + 1)
          .join("\n")
          .replace(/<[^<>]+>/g, ""),
      });
  }
  return rows.sort((a, b) => a.from - b.from);
}

// O maior fim acumulado preserva a primeira fala ativa mesmo com sobreposições.
export function indexCaptions(rows) {
  let end = 0;
  const ends = rows.map((row) => (end = Math.max(end, row.to)));
  return (time) => {
    let lo = 0,
      hi = rows.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (ends[mid] <= time) lo = mid + 1;
      else hi = mid;
    }
    return rows[lo]?.from <= time ? rows[lo] : undefined;
  };
}
