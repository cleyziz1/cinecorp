import React, { useEffect, useMemo, useRef, useState } from "react";
import { captions, indexCaptions } from "./captions";
import { createMkvSubtitleReader } from "./mkvSubs";
import { isPortugueseSubtitle, wantsPortuguese } from "./subtitlePolicy.js";

const empty = [];
export function useSubtitles({
  video,
  movie,
  source,
  endpoint,
  detached,
  activeAnimePref,
  language,
  options,
  patch,
  time,
  duration,
  tell,
  openMenu,
  inspect,
}) {
  const url = detached || !source ? "" : endpoint + "/api/play/" + source;
  const [choice, pick] = useState("auto");
  const [delay, offset] = useState(0);
  const [remote, setRemote] = useState([]);
  const [embedded, setEmbedded] = useState([]);
  const [local, setLocal] = useState(null);
  const [loaded, setLoaded] = useState(null);
  const [failed, setFailed] = useState([]);
  const [revision, update] = useState(0);
  const [probe, setProbe] = useState(false);
  const reader = useRef(null);
  const previous = useRef("");
  const upload = useRef(0);
  const automatic =
    options.autoSub !== false &&
    wantsPortuguese(movie.isAnime, activeAnimePref, language);

  useEffect(() => {
    previous.current = "";
    pick("auto");
    offset(0);
    setLocal(null);
    setFailed([]);
    setLoaded(null);
    setRemote([]);
    setProbe(false);
    if (!url) return;
    const controller = new AbortController();
    fetch(url + "/subtitles", { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : []))
      .then((list) => {
        if (!controller.signal.aborted && Array.isArray(list))
          setRemote(
            list
              .filter((s) => /^[\w-]{10,80}$/.test(s?.id))
              .map((s) => ({
                ...s,
                url,
                key: "drive:" + s.id,
                title: (s.label || s.name || "Legenda") + " · Drive",
              })),
          );
      })
      .catch(() => {});
    return () => {
      upload.current++;
      controller.abort();
    };
  }, [url]);

  const drivePt = remote.find(
    (t) => !failed.includes(t.key) && isPortugueseSubtitle(t),
  );
  useEffect(() => {
    if (inspect || movie.isAnime || (automatic && !drivePt)) setProbe(true);
  }, [url, inspect, movie.isAnime, automatic, drivePt]);

  useEffect(() => {
    setEmbedded([]);
    if (!url || !probe) return;
    let alive = true;
    const r = createMkvSubtitleReader(
      url,
      fetch,
      () => {
        if (alive) update((n) => n + 1);
      },
      () => {
        if (alive && reader.current?.getTrack())
          tell("Falha ao ler MKV. Tente outra faixa ou carregue um arquivo.");
      },
    );
    reader.current = r;
    r.init()
      .then((best) => {
        if (!alive || !best) return;
        setEmbedded(
          r.getTracks().map((t) => ({
            ...t,
            key: "mkv:" + t.num,
            title: [t.code, t.name, "MKV #" + t.num]
              .filter(Boolean)
              .join(" · "),
            preferred: t.num === best.num,
          })),
        );
      })
      .catch(() => {});
    return () => {
      alive = false;
      reader.current = null;
      r.dispose();
    };
  }, [url, probe]);

  const tracks = [...remote, ...embedded, ...(local ? [local] : [])];
  const pt =
    drivePt ||
    embedded.find((t) => t.preferred && isPortugueseSubtitle(t)) ||
    embedded.find(isPortugueseSubtitle);
  const selected = !url
    ? null
    : choice === "auto"
      ? automatic && pt
      : tracks.find((t) => t.key === choice);

  function choose(key) {
    upload.current++;
    setFailed([]);
    if (key !== "off") previous.current = key;
    pick(key);
  }
  function toggle() {
    if (selected) {
      previous.current = choice;
      pick("off");
      upload.current++;
      return;
    }
    const last = tracks.find((t) => t.key === previous.current);
    if (last || pt) choose((last || pt).key);
    else openMenu();
  }
  useEffect(() => {
    function keys(e) {
      if (
        e.key.toLowerCase() === "c" &&
        !e.repeat &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !e.target.isContentEditable &&
        !["INPUT", "SELECT", "TEXTAREA"].includes(e.target.nodeName)
      )
        toggle();
    }
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  });

  const drive = selected?.url === url ? selected.id : null;
  useEffect(() => {
    if (!drive || !url) return;
    const controller = new AbortController();
    fetch(url + "/subtitle/" + drive, { signal: controller.signal })
      .then(async (r) => {
        if (!r.ok || Number(r.headers.get("content-length")) > 2e6)
          throw Error();
        const body = await r.text();
        if (body.length > 2e6) throw Error();
        const rows = captions(body);
        if (!rows.length) throw Error();
        if (!controller.signal.aborted) setLoaded({ url, drive, rows });
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        tell("Não foi possível ler a legenda do Drive.");
        setFailed((old) => [...old, "drive:" + drive]);
        if (choice !== "auto") pick("off");
      });
    return () => controller.abort();
  }, [drive, url, choice]);

  async function loadText(e) {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 2e6) return tell("Escolha uma legenda de até 2 MB.");
    const id = ++upload.current;
    try {
      const rows = captions(await file.text());
      if (id !== upload.current) return;
      if (!rows.length) return tell("Nenhuma legenda compatível encontrada.");
      setLocal({ key: "local", title: file.name, rows });
      choose("local");
      offset(0);
    } catch {
      if (id === upload.current) tell("Não foi possível ler a legenda.");
    }
  }

  const delta = Math.max(-60, Math.min(60, Number(delay) || 0));
  const position = Math.max(0, time - delta);
  const num = selected?.num;
  useEffect(() => {
    const r = reader.current;
    if (!r || !num) return;
    if (r.getTrack()?.num !== num) {
      r.selectTrack(num);
      update((n) => n + 1);
    }
    r.loadAround(position, duration);
  }, [num, position, duration, url]);
  useEffect(() => {
    const v = video.current;
    const r = reader.current;
    if (!v || !r || !num) return;
    // Busca o bloco de legenda EM PARALELO ao seek do vídeo para evitar atraso ao pular cenas.
    const onSeek = () => {
      const target = Math.max(0, (v.currentTime || 0) - delta);
      r.loadAround(target, v.duration || duration);
      update((n) => n + 1);
    };
    v.addEventListener("seeking", onSeek);
    v.addEventListener("seeked", onSeek);
    return () => {
      v.removeEventListener("seeking", onSeek);
      v.removeEventListener("seeked", onSeek);
    };
  }, [num, delta, duration, url]);
  const mkv =
    num && reader.current?.getTrack()?.num === num ? reader.current : null;
  const rows =
    selected?.rows ||
    (drive && loaded?.url === url && loaded.drive === drive
      ? loaded.rows
      : empty);
  const at = useMemo(() => indexCaptions(rows), [rows]);
  const text =
    time < delta ? "" : mkv ? mkv.cueAt(position) : at(position)?.text;

  // Native cues are shown only while the browser owns the picture-in-picture window.
  const native = useRef(null);
  const [pip, setPip] = useState(false);
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    const start = () => setPip(true);
    const stop = () => setPip(false);
    v.addEventListener("enterpictureinpicture", start);
    v.addEventListener("leavepictureinpicture", stop);
    return () => {
      v.removeEventListener("enterpictureinpicture", start);
      v.removeEventListener("leavepictureinpicture", stop);
    };
  }, [video]);
  useEffect(() => {
    const v = video.current;
    if (!v || !pip || typeof VTTCue === "undefined" || !(mkv || rows.length))
      return;
    let track;
    try {
      track = native.current ??= v.addTextTrack("subtitles", "CineCorp");
      track.mode = "showing";
      for (const row of mkv ? mkv.getCues() : rows) {
        const from = Math.max(0, (row.start ?? row.from) + delta);
        const to = (row.end ?? row.to) + delta;
        if (to > from) track.addCue(new VTTCue(from, to, row.text));
      }
    } catch {
      /* PiP subtitles depend on the browser. */
    }
    return () => {
      if (!track) return;
      for (const cue of Array.from(track.cues || [])) track.removeCue(cue);
      track.mode = "disabled";
    };
  }, [video, pip, mkv, rows, revision, delta]);

  const overlay =
    text && !pip ? (
      <div
        className="subtitleLine"
        style={{
          fontSize: (options.font || 28) + "px",
          color: options.color || "white",
          transform: "translateY(-" + (options.subtitleLift || 0) + "vh)",
          textShadow:
            options.subtitleOutline === false
              ? "none"
              : "-1px -1px 1px #000, 1px 1px 1px #000, 0 2px 6px #000",
        }}
      >
        <span
          style={{
            background: options.subtitleClear ? "transparent" : "#000c",
          }}
        >
          {text}
        </span>
      </div>
    ) : null;

  const button = (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={!!selected}
      aria-label={
        selected ? "Desativar legendas" : "Ativar ou escolher legenda"
      }
      title={selected ? selected.title + " (C)" : "Legendas (C)"}
      style={{ marginRight: 6, color: selected ? "#8cefc2" : "white" }}
    >
      CC
    </button>
  );

  const menu = (
    <>
      <h3>Legendas</h3>
      <label>
        Faixa
        <select value={choice} onChange={(e) => choose(e.target.value)}>
          <option value="auto">
            Automática
            {choice === "auto" && selected ? " · " + selected.title : ""}
          </option>
          <option value="off">Desativadas</option>
          {tracks.map((t) => (
            <option key={t.key} value={t.key}>
              {t.title}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span>Ativar legenda PT automaticamente com áudio original</span>
        <input
          type="checkbox"
          checked={options.autoSub !== false}
          onChange={(e) => {
            patch("options", { autoSub: e.target.checked });
            choose("auto");
          }}
        />
      </label>
      <label className="subtitleUpload">
        Carregar arquivo .srt ou .vtt
        <input
          aria-label="Legenda SRT ou VTT"
          type="file"
          accept=".vtt,.srt"
          onChange={loadText}
        />
      </label>
      {selected && (
        <>
          <label>
            Atraso (s)
            <div className="extraRow" style={{ width: "100%", marginTop: 4 }}>
              <button
                type="button"
                onClick={() => offset((v) => +(Number(v || 0) - 0.5).toFixed(2))}
              >
                −0.5 s
              </button>
              <button type="button" onClick={() => offset(0)}>
                0
              </button>
              <button
                type="button"
                onClick={() => offset((v) => +(Number(v || 0) + 0.5).toFixed(2))}
              >
                +0.5 s
              </button>
            </div>
            <input
              type="number"
              min="-60"
              max="60"
              step=".05"
              value={delay}
              onChange={(e) => offset(e.target.value)}
            />
          </label>
          <label>
            Tamanho
            <select
              value={options.font || 28}
              onChange={(e) => patch("options", { font: +e.target.value })}
            >
              {[20, 24, 28, 32, 40, 48].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          <label>
            Cor
            <select
              value={options.color || "white"}
              onChange={(e) => patch("options", { color: e.target.value })}
            >
              <option value="white">Branco</option>
              <option value="yellow">Amarelo</option>
              <option value="cyan">Azul-claro</option>
            </select>
          </label>
          <label>
            Elevar legenda
            <input
              type="range"
              min="0"
              max="40"
              step="1"
              value={options.subtitleLift || 0}
              onChange={(e) =>
                patch("options", { subtitleLift: +e.target.value })
              }
            />
          </label>
          <label>
            Fundo transparente
            <input
              type="checkbox"
              checked={!!options.subtitleClear}
              onChange={(e) =>
                patch("options", { subtitleClear: e.target.checked })
              }
            />
          </label>
          <label>
            Contorno e sombra
            <input
              type="checkbox"
              checked={options.subtitleOutline !== false}
              onChange={(e) =>
                patch("options", { subtitleOutline: e.target.checked })
              }
            />
          </label>
          <button onClick={() => choose("off")}>Desativar legendas</button>
        </>
      )}
    </>
  );
  return { button, menu, overlay };
}
