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

export function isZlibData(bytes) {
  return (
    bytes &&
    bytes.length >= 2 &&
    bytes[0] === 0x78 &&
    (bytes[1] === 0x01 ||
      bytes[1] === 0x5e ||
      bytes[1] === 0x9c ||
      bytes[1] === 0xda)
  );
}

export async function inflateZlib(bytes) {
  if (!isZlibData(bytes)) return bytes;
  const ds = new DecompressionStream("deflate");
  const writer = ds.writable.getWriter();
  writer.write(bytes);
  writer.close();
  const out = await new Response(ds.readable).arrayBuffer();
  return new Uint8Array(out);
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
  if (
    /^(eng|en)$/.test(rawLang) ||
    /^en\b/.test(lang) ||
    /english|ingl/.test(name)
  )
    return "EN";
  if (
    /^(spa|es|esp)$/.test(rawLang) ||
    /^es\b/.test(lang) ||
    /spanish|espanh/.test(name)
  )
    return "ES";
  if (
    /^(fre|fra|fr)$/.test(rawLang) ||
    /^fr\b/.test(lang) ||
    /french|fran[cç]/.test(name)
  )
    return "FR";
  if (/^(ita|it)$/.test(rawLang) || /^it\b/.test(lang) || /italian/.test(name))
    return "IT";
  if (
    /^(ger|deu|de)$/.test(rawLang) ||
    /^de\b/.test(lang) ||
    /german|alem/.test(name)
  )
    return "DE";
  if (
    /^(jpn|ja|jp)$/.test(rawLang) ||
    /^ja\b/.test(lang) ||
    /japanese|japon/.test(name)
  )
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
  if (
    /\b(signs?|songs?|forced|placas?|for[cç]ad[ao])\b/i.test(name) ||
    t.forced
  )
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
  let timeScale = 1000000,
    durationTicks = 0;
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
        if (c.id === 0x4489 && [4, 8].includes(c.end - c.start)) {
          const view = new DataView(buf.buffer, buf.byteOffset + c.start);
          durationTicks =
            c.end - c.start === 4 ? view.getFloat32(0) : view.getFloat64(0);
        }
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
        else if (c.id === 0x22b59c)
          lang = td.decode(buf.subarray(c.start, c.end));
        else if (c.id === 0x22b59d)
          langBcp = td.decode(buf.subarray(c.start, c.end));
        else if (c.id === 0x536e)
          name = td.decode(buf.subarray(c.start, c.end));
        else if (c.id === 0x86) codec = td.decode(buf.subarray(c.start, c.end));
        else if (c.id === 0x88) def = readUint(buf, c.start, c.end) === 1;
        else if (c.id === 0x55aa) forced = readUint(buf, c.start, c.end) === 1;
      }
      if (type === 17 && /^S_TEXT\/(ASS|SSA|UTF8|WEBVTT)$/i.test(codec)) {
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
    duration: (durationTicks * timeScale) / 1e9,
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
  onCluster,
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
      const clusterStart = p;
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
          onCluster?.(clusterStart, (clusterTime * timeScale) / 1e9);
        } else if (ch.end - ch.start < ch.size) {
          continue; // Bloco parcial: releia no próximo intervalo.
        } else if (ch.id === 0xa0) {
          // BlockGroup
          let blockNode = null,
            duration = null;
          for (const bc of parseChildren(buf, ch.start, ch.end)) {
            if (bc.id === 0xa1) blockNode = bc;
            else if (bc.id === 0x9b) duration = readUint(buf, bc.start, bc.end);
          }
          if (!blockNode || blockNode.end - blockNode.start < 4) continue;
          const tn = readVint(buf, blockNode.start, false);
          if (!tn || tn.val !== trackNum) continue;
          const relPos = blockNode.start + tn.len;
          const relTime = readSignedInt16(buf, relPos);
          const payloadStart = relPos + 3; // 2 bytes timecode + 1 byte flags
          if (payloadStart >= blockNode.end) continue;
          const slice = buf.subarray(payloadStart, blockNode.end);
          const start = ((clusterTime + relTime) * timeScale) / 1e9;
          const durSec = duration ? (duration * timeScale) / 1e9 : 3;
          if (isZlibData(slice)) {
            results.push({ start, end: start + durSec, text: "", _zlib: slice.slice() });
            continue;
          }
          const raw = td.decode(slice);
          const text = cleanAssText(raw, codec);
          if (!text) continue;
          results.push({ start, end: start + durSec, text });
        } else if (ch.id === 0xa3 && ch.end - ch.start >= 4) {
          // SimpleBlock
          const tn = readVint(buf, ch.start, false);
          if (!tn || tn.val !== trackNum) continue;
          const relPos = ch.start + tn.len;
          const relTime = readSignedInt16(buf, relPos);
          const payloadStart = relPos + 3;
          if (payloadStart >= ch.end) continue;
          const slice = buf.subarray(payloadStart, ch.end);
          const start = ((clusterTime + relTime) * timeScale) / 1e9;
          if (isZlibData(slice)) {
            results.push({ start, end: start + 3, text: "", _zlib: slice.slice() });
            continue;
          }
          const raw = td.decode(slice);
          const text = cleanAssText(raw, codec);
          if (!text) continue;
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

export function createMkvSubtitleReader(
  url,
  request = fetch,
  onUpdate = null,
  onError = null,
) {
  const chunkSize = 6 * 1024 * 1024;
  const index = new Map();
  const ranges = [];
  const cues = [];
  const seen = new Set();
  let header, activeTrack, readyPromise, pending, running, currentRequest;
  let fileSize = 0,
    retryAfter = 0,
    disposed = false,
    generation = 0;

  async function rangeFetch(start, end) {
    if (disposed) throw Error("disposed");
    const ctrl = new AbortController();
    currentRequest = ctrl;
    const timer = setTimeout(() => ctrl.abort(), 12000);
    let reader;
    try {
      const res = await request(url, {
        headers: { Range: "bytes=" + start + "-" + end },
        signal: ctrl.signal,
      });
      const range = /^bytes (\d+)-(\d+)\/(\d+)$/i.exec(
        res.headers.get("content-range") || "",
      );
      const total = Number(range?.[3]);
      const last = Math.min(total - 1, end);
      const length = last - start + 1;
      const declared = res.headers.get("content-length");
      if (
        res.status !== 206 ||
        !Number.isSafeInteger(total) ||
        total <= start ||
        (fileSize && total !== fileSize) ||
        Number(range[1]) !== start ||
        Number(range[2]) !== last ||
        (declared != null && Number(declared) !== length)
      ) {
        throw Error("Resposta parcial inválida");
      }
      // Não confie só nos cabeçalhos: limite o corpo antes de armazená-lo.
      reader = res.body.getReader();
      const bytes = new Uint8Array(length);
      let pos = 0;
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        if (pos + value.length > length) throw Error("Excesso de bytes");
        bytes.set(value, pos);
        pos += value.length;
      }
      if (pos !== length || ctrl.signal.aborted)
        throw Error("Leitura incompleta");
      fileSize = total;
      return bytes;
    } catch (error) {
      ctrl.abort();
      reader?.cancel().catch(() => {});
      throw error;
    } finally {
      clearTimeout(timer);
      if (currentRequest === ctrl) currentRequest = null;
    }
  }

  async function init() {
    if (disposed || Date.now() < retryAfter) return null;
    if (!readyPromise) {
      readyPromise = (async () => {
        header = parseMkvHeader(await rangeFetch(0, 131071));
        if (!header?.bestTrack) return;
        if (header.cuesPos && header.cuesPos < fileSize) {
          try {
            const data = await rangeFetch(
              header.cuesPos,
              header.cuesPos + 262143,
            );
            for (const { time, offset } of parseCues(
              data,
              header.segStart,
              header.timeScale,
            )) {
              if (offset >= header.segStart && offset < fileSize)
                index.set(offset, time);
            }
          } catch {
            // Sem Cues utilizáveis, construa o índice pelos clusters.
          }
        }
        if (!disposed) activeTrack = header.bestTrack;
      })().catch(() => {
        readyPromise = null;
        retryAfter = Date.now() + 2000;
        if (!disposed) onError?.();
      });
    }
    await readyPromise;
    return activeTrack || null;
  }

  function offsetForTime(seconds, duration) {
    const first = header.firstCluster || header.segStart;
    let before = { time: 0, offset: first };
    let after = { time: duration, offset: fileSize };
    for (const [offset, time] of index) {
      if (time <= seconds && time >= before.time) before = { offset, time };
      if (time > seconds && !(time >= after.time)) after = { offset, time };
    }
    let start = before.offset;
    // Em saltos grandes sem índice, estime e refine com os tempos encontrados.
    if (
      seconds - before.time > 15 &&
      after.time > seconds &&
      after.offset > start
    ) {
      const ratio = (seconds - before.time) / (after.time - before.time);
      start += Math.max(
        0,
        Math.floor((after.offset - start) * ratio) - chunkSize / 2,
      );
    }
    for (const range of ranges) {
      if (start < range.start || start >= range.end) continue;
      if (range.end >= fileSize || seconds < range.until) return null;
      start = range.next;
    }
    return start < fileSize ? start : null;
  }

  async function readNext(seconds, duration, ticket) {
    const start = offsetForTime(seconds, duration || header.duration);
    if (start === null) return;
    const chunk = await rangeFetch(start, start + chunkSize - 1);
    if (disposed || ticket !== generation) return;
    const end = start + chunk.length;
    let until = 0,
      last = start,
      found = false;
    const parsedRaw = extractSubtitlesFromClusterChunk(
      chunk,
      activeTrack.num,
      activeTrack.codec,
      header.timeScale,
      (relative, time) => {
        found = true;
        last = start + relative;
        index.set(last, time);
        until = Math.max(until, time);
      },
    );
    const parsed = [];
    for (const cue of parsedRaw) {
      if (cue._zlib) {
        try {
          const inflated = await inflateZlib(cue._zlib);
          const text = cleanAssText(td.decode(inflated), activeTrack.codec);
          if (text) parsed.push({ start: cue.start, end: cue.end, text });
        } catch {
          // Ignora bloco comprimido inválido sem derrubar as demais legendas.
        }
      } else if (cue.text) {
        parsed.push(cue);
      }
    }
    if (disposed || ticket !== generation) return;
    // Releia o último cluster incompleto, sempre avançando no arquivo.
    const next = last > start ? last : Math.max(start + 1, end - 32);
    if (!found) until = seconds + 12;
    ranges.push({ start, end, until, next });
    for (const cue of parsed) {
      const key = cue.start + "|" + cue.text;
      if (seen.has(key)) continue;
      seen.add(key);
      cues.push(cue);
    }
    cues.sort((a, b) => a.start - b.start);
    onUpdate?.();
  }

  function loadAround(seconds, duration) {
    if (disposed || !Number.isFinite(seconds) || Date.now() < retryAfter)
      return Promise.resolve();
    pending = { seconds, duration };
    if (!running) {
      running = (async () => {
        if (!(await init())) return;
        while (pending && !disposed) {
          const target = pending;
          pending = null;
          const ticket = generation;
          try {
            await readNext(
              Math.max(0, target.seconds - 2),
              target.duration,
              ticket,
            );
            if (!pending && !disposed && ticket === generation) {
              await readNext(target.seconds + 8, target.duration, ticket);
            }
          } catch {
            if (ticket === generation) {
              retryAfter = Date.now() + 2000;
              if (!disposed) onError?.();
              break;
            }
          }
        }
      })().finally(() => {
        running = null;
      });
    }
    return running;
  }

  return {
    init,
    getTrack: () => activeTrack || null,
    getTracks: () => header?.subTracks || [],
    getCues: () => cues,
    loadAround,
    selectTrack(num) {
      const track = header?.subTracks.find((t) => t.num === num);
      if (!track || disposed) return false;
      if (track !== activeTrack) {
        generation++;
        currentRequest?.abort();
        activeTrack = track;
        ranges.length = cues.length = 0;
        seen.clear();
        retryAfter = 0;
      }
      return true;
    },
    dispose() {
      disposed = true;
      generation++;
      pending = null;
      currentRequest?.abort();
      ranges.length = cues.length = 0;
      seen.clear();
      index.clear();
    },
    cueAt(timeSec) {
      return cues
        .filter((c) => timeSec >= c.start && timeSec < c.end)
        .map((c) => c.text)
        .join("\n");
    },
  };
}
