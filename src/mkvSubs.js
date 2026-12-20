// Leitor streaming de legendas embutidas em MKV (S_TEXT/ASS, S_TEXT/SSA, S_TEXT/UTF8)
// Usa apenas HTTP Range requests: nunca baixa o arquivo inteiro.
// Prioriza automaticamente a legenda completa em Português (Brasil).

const td = new TextDecoder("utf-8");

function readVint(data, pos, keepMarker = false) {
  if (pos >= data.length) return null;
  const b = data[pos];
  if (b === 0) return null;
  let len = 1,
    mask = 0x80;
  while (len <= 8 && !(b & mask)) {
    mask >>= 1;
    len++;
  }
  if (len > 8 || pos + len > data.length) return null;
  let val = keepMarker ? b : b & (mask - 1);
  for (let i = 1; i < len; i++) {
    val = val * 256 + data[pos + i];
  }
  return { val, len };
}

function readUint(data, start, end) {
  let v = 0;
  for (let i = start; i < end; i++) v = v * 256 + data[i];
  return v;
}

function readSignedInt16(data, pos) {
  const v = (data[pos] << 8) | data[pos + 1];
  return v >= 0x8000 ? v - 0x10000 : v;
}

function parseChildren(data, start, end) {
  const out = [];
  let p = start;
  while (p < end) {
    const id = readVint(data, p, true);
    if (!id) break;
    p += id.len;
    const sz = readVint(data, p, false);
    if (!sz) break;
    p += sz.len;
    const unknown =
      (sz.len === 1 && sz.val === 0x7f) ||
      (sz.len === 8 && sz.val === 0x01ffffffffffffff);
    const nodeEnd = unknown ? end : Math.min(end, p + sz.val);
    out.push({ id: id.val, start: p, end: nodeEnd, size: sz.val, unknown });
    if (unknown) break;
    p = nodeEnd;
  }
  return out;
}

export function cleanAssText(raw, codec) {
  let text = String(raw || "");
  if (codec === "S_TEXT/ASS" || codec === "S_TEXT/SSA") {
    // Formato de bloco Matroska ASS:
    // ReadOrder,Layer,Style,Name,MarginL,MarginR,MarginV,Effect,Text
    const parts = text.split(",");
    if (parts.length >= 9) {
      text = parts.slice(8).join(",");
    }
  }
  return text
    .replace(/\{[^}]*}/g, "") // remove tags de estilo {\pos(...)}, {\i1}, etc.
    .replace(/\\N/gi, "\n")
    .replace(/\\h/g, " ")
    .replace(/<[^>]*>/g, "") // remove tags HTML simples de SRT
    .replace(/\r/g, "")
    .trim();
}

export function shortSubCode(t) {
  const lang = String(t?.langBcp || t?.lang || "").toLowerCase();
  const rawLang = String(t?.lang || "").toLowerCase();
  const name = String(t?.name || "").toLowerCase();
  if (
    /^(por|pob|pt|pt-br|pt-pt)$/.test(rawLang) ||
    /^pt\b/.test(lang) ||
    /portugu|brasil|brazil/.test(name)
  )
    return "PT";
  if (/^(eng|en)$/.test(rawLang) || /^en\b/.test(lang) || /english|ingl/.test(name))
    return "EN";
  if (/^(spa|es|esp)$/.test(rawLang) || /^es\b/.test(lang) || /spanish|espanh/.test(name))
    return "ES";
  if (/^(fre|fra|fr)$/.test(rawLang) || /^fr\b/.test(lang) || /french|fran[cç]/.test(name))
    return "FR";
  if (/^(ita|it)$/.test(rawLang) || /^it\b/.test(lang) || /italian/.test(name))
    return "IT";
  if (/^(ger|deu|de)$/.test(rawLang) || /^de\b/.test(lang) || /german|alem/.test(name))
    return "DE";
  if (/^(jpn|ja|jp)$/.test(rawLang) || /^ja\b/.test(lang) || /japanese|japon/.test(name))
    return "JP";
  return rawLang ? rawLang.slice(0, 2).toUpperCase() : "SUB";
}

function scoreSub(t) {
  const code = shortSubCode(t);
  const lang = String(t.langBcp || t.lang || "").toLowerCase();
  const name = String(t.name || "").toLowerCase();
  let score = 0;
  if (code === "PT") {
    score = 20;
    if (/brasil|brazil|pt[- ]?br|pob/.test(lang + " " + name)) score += 10;
  } else if (code === "EN") score = 15;
  else if (code === "ES") score = 14;
  else if (code === "FR") score = 13;
  else score = 10;
  if (t.default) score += 2;
  // Evita faixas apenas de placas/títulos (Signs/Forced) quando há legenda completa
  if (/\b(signs?|songs?|forced|placas?|for[cç]ad[ao])\b/i.test(name) || t.forced)
    score -= 12;
  return score;
}

function scorePortugueseSub(t) {
  return shortSubCode(t) === "PT" ? scoreSub(t) : 0;
}

export function parseMkvHeader(buf) {
  const top = parseChildren(buf, 0, buf.length);
  const seg = top.find((x) => x.id === 0x18538067);
  if (!seg) return null;

  let p = seg.start;
  let timeScale = 1000000;
  let tracksNode = null;
  let firstCluster = null;
  let cuesPos = null;

  while (p < buf.length - 4) {
    const id = readVint(buf, p, true);
    if (!id) break;
    p += id.len;
    const sz = readVint(buf, p, false);
    if (!sz) break;
    p += sz.len;
    if (id.val === 0x1549a966) {
      for (const c of parseChildren(buf, p, Math.min(buf.length, p + sz.val))) {
        if (c.id === 0x2ad7b1) timeScale = readUint(buf, c.start, c.end);
      }
    } else if (id.val === 0x1654ae6b) {
      tracksNode = { start: p, end: Math.min(buf.length, p + sz.val) };
    } else if (id.val === 0x114d9b74) {
      for (const sh of parseChildren(
        buf,
        p,
        Math.min(buf.length, p + sz.val),
      )) {
        if (sh.id === 0x4dbb) {
          let sid = null,
            spos = null;
          for (const c of parseChildren(buf, sh.start, sh.end)) {
            if (c.id === 0x53ab) sid = readUint(buf, c.start, c.end);
            if (c.id === 0x53ac) spos = readUint(buf, c.start, c.end);
          }
          if (sid === 0x1c53bb6b && spos != null) cuesPos = seg.start + spos;
        }
      }
    } else if (id.val === 0x1f43b675) {
      firstCluster = p - sz.len - id.len;
      break;
    }
    p += sz.val;
  }

  const subTracks = [];
  if (tracksNode) {
    for (const e of parseChildren(buf, tracksNode.start, tracksNode.end)) {
      if (e.id !== 0xae) continue;
      let num = 0,
        type = 0,
        lang = "",
        langBcp = "",
        name = "",
        codec = "",
        def = false,
        forced = false;
      for (const c of parseChildren(buf, e.start, e.end)) {
        if (c.id === 0xd7) num = readUint(buf, c.start, c.end);
        else if (c.id === 0x83) type = readUint(buf, c.start, c.end);
        else if (c.id === 0x22b59c) lang = td.decode(buf.subarray(c.start, c.end));
        else if (c.id === 0x22b59d) langBcp = td.decode(buf.subarray(c.start, c.end));
        else if (c.id === 0x536e) name = td.decode(buf.subarray(c.start, c.end));
        else if (c.id === 0x86) codec = td.decode(buf.subarray(c.start, c.end));
        else if (c.id === 0x88) def = readUint(buf, c.start, c.end) === 1;
        else if (c.id === 0x55aa) forced = readUint(buf, c.start, c.end) === 1;
      }
      if (
        type === 17 &&
        /^S_TEXT\/(ASS|SSA|UTF8|WEBVTT)$/i.test(codec)
      ) {
        const entry = { num, lang, langBcp, name, codec, default: def, forced };
        subTracks.push({
          ...entry,
          code: shortSubCode(entry),
          isPt: shortSubCode(entry) === "PT",
        });
      }
    }
  }

  let bestPt = null,
    bestPtScore = 0;
  let bestTrack = null,
    bestScore = -Infinity;
  for (const t of subTracks) {
    const ps = scorePortugueseSub(t);
    if (ps > bestPtScore) {
      bestPtScore = ps;
      bestPt = t;
    }
    const s = scoreSub(t);
    if (s > bestScore) {
      bestScore = s;
      bestTrack = t;
    }
  }

  return {
    segStart: seg.start,
    timeScale,
    firstCluster,
    cuesPos,
    subTracks,
    ptTrack: bestPt,
    bestTrack: bestPt || bestTrack,
  };
}

export function parseCues(buf, segStart, timeScale) {
  const cues = [];
  const top = parseChildren(buf, 0, buf.length);
  const cuesEl = top.find((x) => x.id === 0x1c53bb6b);
  const start = cuesEl ? cuesEl.start : 0;
  const end = cuesEl ? cuesEl.end : buf.length;
  for (const pt of parseChildren(buf, start, end)) {
    if (pt.id !== 0xbb) continue;
    let time = null,
      pos = null;
    for (const c of parseChildren(buf, pt.start, pt.end)) {
      if (c.id === 0xb3) time = readUint(buf, c.start, c.end);
      else if (c.id === 0xb7) {
        for (const tp of parseChildren(buf, c.start, c.end)) {
          if (tp.id === 0xf1 && pos === null)
            pos = readUint(buf, tp.start, tp.end);
        }
      }
    }
    if (time !== null && pos !== null) {
      cues.push({
        time: (time * timeScale) / 1e9,
        offset: segStart + pos,
      });
    }
  }
  cues.sort((a, b) => a.time - b.time);
  return cues;
}

export function extractSubtitlesFromClusterChunk(
  buf,
  trackNum,
  codec,
  timeScale,
) {
  const results = [];
  let p = 0;
  while (p < buf.length - 8) {
    // Procura o ID de Cluster 0x1f43b675
    if (
      buf[p] === 0x1f &&
      buf[p + 1] === 0x43 &&
      buf[p + 2] === 0xb6 &&
      buf[p + 3] === 0x75
    ) {
      p += 4;
      const cSize = readVint(buf, p, false);
      if (!cSize) break;
      p += cSize.len;
      const cEnd =
        cSize.len === 8 && cSize.val === 0x01ffffffffffffff
          ? buf.length
          : Math.min(buf.length, p + cSize.val);
      let clusterTime = 0;
      const children = parseChildren(buf, p, cEnd);
      for (const ch of children) {
        if (ch.id === 0xe7) {
          clusterTime = readUint(buf, ch.start, ch.end);
        } else if (ch.id === 0xa0) {
          // BlockGroup
          let blockNode = null,
            duration = null;
          for (const bc of parseChildren(buf, ch.start, ch.end)) {
            if (bc.id === 0xa1) blockNode = bc;
            else if (bc.id === 0x9b)
              duration = readUint(buf, bc.start, bc.end);
          }
          if (!blockNode || blockNode.end - blockNode.start < 4) continue;
          const tn = readVint(buf, blockNode.start, false);
          if (!tn || tn.val !== trackNum) continue;
          const relPos = blockNode.start + tn.len;
          const relTime = readSignedInt16(buf, relPos);
          const payloadStart = relPos + 3; // 2 bytes timecode + 1 byte flags
          if (payloadStart >= blockNode.end) continue;
          const raw = td.decode(buf.subarray(payloadStart, blockNode.end));
          const text = cleanAssText(raw, codec);
          if (!text) continue;
          const start = ((clusterTime + relTime) * timeScale) / 1e9;
          const durSec = duration ? (duration * timeScale) / 1e9 : 3;
          results.push({ start, end: start + durSec, text });
        } else if (ch.id === 0xa3 && ch.end - ch.start >= 4) {
          // SimpleBlock
          const tn = readVint(buf, ch.start, false);
          if (!tn || tn.val !== trackNum) continue;
          const relPos = ch.start + tn.len;
          const relTime = readSignedInt16(buf, relPos);
          const payloadStart = relPos + 3;
          if (payloadStart >= ch.end) continue;
          const raw = td.decode(buf.subarray(payloadStart, ch.end));
          const text = cleanAssText(raw, codec);
          if (!text) continue;
          const start = ((clusterTime + relTime) * timeScale) / 1e9;
          results.push({ start, end: start + 3, text });
        }
      }
      if (cEnd >= buf.length) break;
      p = cEnd;
    } else {
      p++;
    }
  }
  return results;
}

export function createMkvSubtitleReader(url, request = fetch, onUpdate = null) {
  let header = null;
  let cuePoints = [];
  let fileSize = 0;
  const loadedRanges = [];
  const cues = [];
  const seenKeys = new Set();
  let activeTrack = null;
  let busy = false;
  let readyPromise = null;

  async function rangeFetch(start, end) {
    const res = await request(url, {
      headers: { Range: `bytes=${start}-${end}` },
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok && res.status !== 206) throw Error("range" + res.status);
    const cr = res.headers.get("content-range");
    const m = /\/(\d+)$/.exec(cr || "");
    if (m) fileSize = Number(m[1]);
    return new Uint8Array(await res.arrayBuffer());
  }

  async function ensureInit() {
    if (readyPromise) return readyPromise;
    readyPromise = (async () => {
      try {
        const headBuf = await rangeFetch(0, 131071);
        header = parseMkvHeader(headBuf);
        if (!header?.bestTrack) return false;
        activeTrack = header.bestTrack;
        if (header.cuesPos && fileSize > header.cuesPos) {
          try {
            const end = Math.min(fileSize - 1, header.cuesPos + 262143);
            const cuesBuf = await rangeFetch(header.cuesPos, end);
            cuePoints = parseCues(cuesBuf, header.segStart, header.timeScale);
            if (!header.firstCluster && cuePoints.length) {
              header.firstCluster = cuePoints[0].offset;
            }
          } catch {
            cuePoints = [];
          }
        }
        return true;
      } catch (err) {
        readyPromise = null;
        throw err;
      }
    })();
    return readyPromise;
  }

  function addCues(list) {
    for (const c of list) {
      const key = `${Math.round(c.start * 100)}|${c.text}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      cues.push(c);
    }
    cues.sort((a, b) => a.start - b.start);
  }

  async function fetchChunkAt(targetOffset) {
    if (
      loadedRanges.some(
        (r) => targetOffset >= r.start && targetOffset <= r.end - 512000,
      )
    )
      return;
    const chunkSize = 6 * 1024 * 1024; // 6 MB carrega rápido e cobre vários clusters
    const start = Math.max(header.firstCluster || 0, targetOffset);
    const end = fileSize
      ? Math.min(fileSize - 1, start + chunkSize - 1)
      : start + chunkSize - 1;
    const chunk = await rangeFetch(start, end);
    loadedRanges.push({ start, end });
    const parsed = extractSubtitlesFromClusterChunk(
      chunk,
      activeTrack.num,
      activeTrack.codec,
      header.timeScale,
    );
    addCues(parsed);
    onUpdate?.();
  }

  function offsetForTime(timeSec) {
    let targetOffset = header.firstCluster || header.segStart;
    if (cuePoints.length) {
      let best = cuePoints[0];
      for (const cp of cuePoints) {
        if (cp.time <= Math.max(0, timeSec - 2)) best = cp;
        else break;
      }
      targetOffset = best.offset;
    }
    return targetOffset;
  }

  async function loadAround(timeSec) {
    if (busy) return;
    const ok = await ensureInit().catch(() => false);
    if (!ok || !activeTrack) return;

    const currentOffset = offsetForTime(timeSec);
    const nextOffset = offsetForTime(timeSec + 10);
    const needCurrent = !loadedRanges.some(
      (r) => currentOffset >= r.start && currentOffset <= r.end - 512000,
    );
    const needNext = !loadedRanges.some(
      (r) => nextOffset >= r.start && nextOffset <= r.end - 512000,
    );
    if (!needCurrent && !needNext) return;

    busy = true;
    try {
      if (needCurrent) await fetchChunkAt(currentOffset);
      if (needNext && nextOffset !== currentOffset) await fetchChunkAt(nextOffset);
    } catch {
      /* ignora falha temporária de rede */
    } finally {
      busy = false;
    }
  }

  return {
    async init() {
      const ok = await ensureInit().catch(() => false);
      return ok ? activeTrack : null;
    },
    getTrack: () => activeTrack || null,
    getTracks: () => header?.subTracks || [],
    getCues: () => cues,
    loadAround,
    cueAt(timeSec) {
      const active = cues.filter(
        (c) => timeSec >= c.start && timeSec <= c.end,
      );
      if (!active.length) return "";
      return active
        .map((c) => c.text)
        .filter(Boolean)
        .join("\n");
    },
  };
}
