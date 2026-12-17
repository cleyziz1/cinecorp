import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  Maximize,
  SkipForward,
  Undo2,
  RotateCcw,
} from "lucide-react";
import AnimeDuo from "../AnimeDuo";
import { episodeFor } from "../freeAnime";
import { locate, nextEpisode, previousEpisode } from "./library";
import { record } from "./progress";
import { activeMark, resolveMarks } from "./marks";
import { clock, playerHandle } from "./playback";
import MarksPanel from "./MarksPanel";

const COUNTDOWN = 10;

function NextPrompt({ id, play, cancel }) {
  const [left, tick] = useState(COUNTDOWN);
  const actions = useRef();
  actions.current = { play, cancel };
  useEffect(() => {
    const end = performance.now() + COUNTDOWN * 1000;
    const timer = setInterval(() => {
      const rest = Math.ceil((end - performance.now()) / 1000);
      tick(Math.max(0, rest));
      if (rest <= 0) {
        clearInterval(timer);
        actions.current.play();
      }
    }, 250);
    const key = (e) => {
      if (e.key === "Escape") actions.current.cancel();
    };
    window.addEventListener("keydown", key);
    return () => {
      clearInterval(timer);
      window.removeEventListener("keydown", key);
    };
  }, []);
  const { episode } = locate(id);
  return (
    <div className="nextPrompt" role="group" aria-label="Próximo episódio">
      <p>
        <b>
          Episódio {episode.number}
          {episode.title && " · " + episode.title}
        </b>
        <span aria-hidden="true">Começa em {left} s</span>
      </p>
      <button className="primary" onClick={play}>
        Assistir agora
      </button>
      <button className="secondary" onClick={cancel}>
        Cancelar
      </button>
    </div>
  );
}

export default function EpisodePlayer({
  id,
  store,
  data,
  choose,
  isPrivate,
  markSource,
}) {
  const active = episodeFor(id);
  const { episode } = locate(id);
  const next = nextEpisode(id);
  const previous = previousEpisode(id);
  const stage = useRef(null),
    box = useRef(null),
    sample = useRef(null);
  const [duration, setDuration] = useState(0);
  const [offer, showOffer] = useState(null);
  const [undo, setUndo] = useState(null);
  const [prompt, setPrompt] = useState(false);
  const [resumed, setResumed] = useState(0);
  const [trouble, setTrouble] = useState(false);
  const [attempt, retry] = useState(0);
  const [automatic, setAutomatic] = useState(null);
  const suggest = !!markSource && data.options.suggest === true;
  const marks = resolveMarks(
    data.marks[id],
    suggest ? automatic : null,
    duration,
  );

  // O relógio lê os valores atuais sem reiniciar a cada renderização.
  const latest = useRef();
  latest.current = {
    marks,
    next,
    auto: data.options.next !== false,
    isPrivate,
  };

  // Quem avança o vídeo e sai em seguida não espera a próxima leitura do relógio.
  function readNow() {
    const p = playerHandle(stage.current);
    if (p?.duration && !p.failed)
      sample.current = { position: p.position, duration: p.duration };
  }
  // Na limpeza de layout o player do episódio anterior ainda está na página.
  useLayoutEffect(() => readNow, [id, attempt]);

  useEffect(() => {
    const opened = performance.now();
    let ready = false,
      saved = 0,
      wasPlaying = false,
      finished = false;
    sample.current = null;
    setDuration(0);
    showOffer(null);
    setUndo(null);
    setPrompt(false);
    setResumed(0);
    setTrouble(false);
    function save(done) {
      if (!sample.current || latest.current.isPrivate()) return;
      saved = performance.now();
      record(store, id, { ...sample.current, finished: done });
    }
    function tick() {
      const p = playerHandle(stage.current);
      if (p?.failed || (!ready && performance.now() - opened > 20000))
        setTrouble(true);
      if (!p?.duration || p.failed) return;
      if (!ready) {
        ready = true;
        setTrouble(false);
        setDuration(p.duration);
        const position = store.get().episodes[id]?.position;
        if (position > 3 && position < p.duration - 3) {
          p.seek(position);
          setResumed(position);
          return;
        }
      }
      sample.current = { position: p.position, duration: p.duration };
      const mark = activeMark(latest.current.marks, p.position);
      showOffer((old) =>
        old?.type === mark?.type && old?.end === mark?.end ? old : mark,
      );
      if (p.ended) {
        if (!finished) {
          finished = true;
          save(true);
          if (latest.current.next?.sameSeason && latest.current.auto) {
            // Um vídeo em tela cheia esconderia o botão de cancelar.
            const full = document.fullscreenElement;
            if (full && full !== box.current) document.exitFullscreen();
            setPrompt(true);
          }
        }
      } else {
        if (finished && p.playing) {
          finished = false;
          setPrompt(false);
        }
        if (
          (p.playing && performance.now() - saved > 5000) ||
          (wasPlaying && !p.playing)
        )
          save(false);
      }
      wasPlaying = p.playing;
    }
    const leaving = () => {
      if (finished) return;
      readNow();
      save(false);
    };
    const hidden = () => document.hidden && leaving();
    const timer = setInterval(tick, 400);
    window.addEventListener("pagehide", leaving);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      clearInterval(timer);
      window.removeEventListener("pagehide", leaving);
      document.removeEventListener("visibilitychange", hidden);
      if (!finished) save(false);
    };
  }, [id, attempt, store]);

  const { external } = episode;
  useEffect(() => {
    setAutomatic(null);
    if (!suggest || !external || !duration) return;
    const controller = new AbortController();
    markSource.lookup(external, duration, controller.signal).then((found) => {
      if (!controller.signal.aborted) setAutomatic(found);
    });
    return () => controller.abort();
  }, [external, suggest, duration, markSource]);

  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => setUndo(null), 12000);
    return () => clearTimeout(timer);
  }, [undo]);

  // O foco volta ao player quando o botão usado deixa de existir.
  const keepFocus = () => box.current?.focus({ preventScroll: true });
  function skip() {
    const p = playerHandle(stage.current);
    if (!p) return;
    setUndo({ position: p.position, row: store.get().episodes[id] });
    p.seek(Math.min(offer.end, p.duration - 0.5));
    showOffer(null);
    keepFocus();
  }
  function goBack() {
    const p = playerHandle(stage.current);
    if (!p) return;
    p.seek(undo.position);
    p.play();
    setPrompt(false);
    setUndo(null);
    keepFocus();
    if (!isPrivate())
      store.update((d) => {
        if (undo.row) d.episodes[id] = undo.row;
        else delete d.episodes[id];
      });
  }
  const label = offer?.type === "intro" ? "Pular abertura" : "Pular créditos";
  return (
    <section className="episodePlayer" aria-label={active.title}>
      <div className="episodeBar">
        <div>
          <b>Episódio {episode.number}</b>
          {episode.title && <span>{episode.title}</span>}
        </div>
        <a href={active.url} target="_blank" rel="noopener noreferrer">
          {active.kind ? "Página do arquivo" : "Abrir no YouTube"}
          <ArrowUpRight size={16} aria-hidden="true" />
        </a>
        <button
          className="secondary"
          disabled={!previous}
          onClick={() => choose(previous)}
        >
          Anterior
        </button>
        <button
          className="secondary"
          disabled={!next}
          onClick={() => choose(next.id)}
        >
          {next && !next.sameSeason ? "Próxima temporada" : "Próximo"}
        </button>
        {document.fullscreenEnabled && (
          <button
            className="secondary"
            onClick={() =>
              document.fullscreenElement
                ? document.exitFullscreen()
                : box.current.requestFullscreen().catch(() => {})
            }
          >
            <Maximize size={17} aria-hidden="true" />
            Tela cheia
          </button>
        )}
      </div>
      <div className="episodeStage" ref={box} tabIndex={-1}>
        <AnimeDuo
          key={active.show.ids[0] + ":" + attempt}
          active={active}
          stage={stage}
          invite={null}
        />
        <div className="episodeActions">
          {offer && !prompt && (
            <button className="skipMark" onClick={skip}>
              <SkipForward size={17} aria-hidden="true" />
              {label}
            </button>
          )}
          {undo && (
            <button className="skipMark" onClick={goBack}>
              <Undo2 size={17} aria-hidden="true" />
              Desfazer e voltar a {clock(undo.position)}
            </button>
          )}
          {prompt && (
            <NextPrompt
              key={id}
              id={next.id}
              play={() => {
                keepFocus();
                choose(next.id);
              }}
              cancel={() => {
                setPrompt(false);
                keepFocus();
              }}
            />
          )}
        </div>
      </div>
      <p className="srOnly" role="status">
        {prompt
          ? "O próximo episódio começa em 10 segundos. Pressione Esc para cancelar."
          : offer
            ? label + " disponível."
            : ""}
      </p>
      {trouble && (
        <div className="seriesNotice" role="alert">
          <span>
            O episódio não carregou. Confira a conexão e recarregue o player. Se
            houver uma sala aberta, será preciso enviar outro convite.
          </span>
          <button className="secondary" onClick={() => retry((n) => n + 1)}>
            <RotateCcw size={16} aria-hidden="true" />
            Recarregar player
          </button>
        </div>
      )}
      {resumed > 0 && (
        <p className="resumeNote">
          <span role="status">Retomado em {clock(resumed)}.</span>
          <button
            onClick={() => {
              playerHandle(stage.current)?.seek(0);
              setResumed(0);
              keepFocus();
            }}
          >
            Começar do início
          </button>
        </p>
      )}
      <MarksPanel
        key={"marks-" + id}
        id={id}
        store={store}
        data={data}
        marks={marks}
        source={external ? markSource : null}
        read={() => playerHandle(stage.current)}
      />
    </section>
  );
}
