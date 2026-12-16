import { Extras } from "./Extras";
import Timeline from "./Timeline";
import { aiMovies, detailPlan } from "./detailPlan";
import { renderMovie } from "./movieDetail";
import { prepareMovie } from "./portuguese";
import React, { useEffect, useRef, useState as use } from "react";
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize,
  ArrowLeft,
  RotateCcw,
  RotateCw,
  UsersRound,
  Copy,
  LoaderCircle,
} from "lucide-react";
import { mediaOrigin, speeds } from "./settings";
const endpoint = mediaOrigin(location.origin);
const clock = (t) =>
  new Date((Number.isFinite(t) ? t : 0) * 1000)
    .toISOString()
    .slice(t >= 3600 ? 11 : 14, 19);
export default function Player({
  preferences,
  movie,
  room,
  start,
  onSave,
  extras,
  options,
  patch,
  films,
  next,
  advance,
  close,
}) {
  const ref = useRef(),
    sock = useRef(),
    reconnect = useRef(),
    host = useRef(!room),
    timer = useRef();
  const [playing, play] = use(false),
    [offline, disconnected] = use(false),
    [panel, show] = use(false),
    [time, set] = use(0),
    [duration, total] = use(0),
    [volume, level] = use(preferences.volume / 100),
    [loading, load] = use(true),
    [error, fail] = use(""),
    [count, people] = use(0),
    [controls, display] = use(true),
    [message, notice] = use("");
  const surface = useRef();
  const [session, updateSession] = use(null),
    [ended, finish] = use(false);
  const lastAction = useRef(0),
    recovery = useRef(start);
  function send(action) {
    if (sock.current?.readyState !== 1 || Date.now() - lastAction.current < 350)
      return false;
    lastAction.current = Date.now();
    sock.current.send(JSON.stringify({ action }));
    return true;
  }
  const [[width, height], dimensions] = use([0, 0]);
  const [limit, cap] = use(preferences.quality);
  const detailKey = aiMovies.has(movie.id)
    ? "cinecorp.movieDetail.barbie"
    : "cinecorp.movieDetail";
  const [aiFailed, skipAI] = use(false);
  const [mode, selectMode] = use(() => {
    try {
      return localStorage.getItem(detailKey) || "auto";
    } catch {
      return "auto";
    }
  });
  const [unavailable, disable] = use(false);
  const capped = limit > 0 && height > limit;
  const plan = unavailable
    ? null
    : detailPlan(width, height, limit, mode, movie.id, aiFailed);
  const autoPlan = detailPlan(width, height, limit, "auto", movie.id, aiFailed);
  function changeMode(value) {
    selectMode(value);
    try {
      localStorage.setItem(detailKey, value);
    } catch {}
  }
  useEffect(() => {
    if (!plan || !surface.current) return;
    return renderMovie(ref.current, surface.current, plan, () =>
      plan.ai ? skipAI(true) : disable(true),
    );
  }, [width, height, mode, limit, unavailable, aiFailed]);
  const [converting, pending] = use(false);
  const [language, report] = use("Verificando áudio…");
  useEffect(() => {
    if (
      language &&
      language !== "Verificando áudio…" &&
      !language.includes("processamento") &&
      language !== extras.audio
    )
      patch(movie.id, { audio: language });
  }, [language]);
  useEffect(
    () =>
      prepareMovie(
        ref.current,
        endpoint,
        movie.id,
        report,
        () => {
          load(true);
          fail("");
        },
        pending,
      ),
    [],
  );
  useEffect(() => {
    const v = ref.current;
    v.volume = preferences.volume / 100;
    v.defaultPlaybackRate = v.playbackRate = room ? 1 : preferences.speed;
  }, []);
  function reveal() {
    display(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => display(false), 3000);
  }
  function sync() {
    const v = ref.current;
    if (v && v.readyState && host.current && sock.current?.readyState === 1)
      sock.current.send(
        JSON.stringify({ time: v.currentTime, paused: v.paused }),
      );
  }
  function toggle() {
    const v = ref.current;
    if (v.paused) v.play().catch(() => display(true));
    else if (host.current) v.pause();
  }
  function seek(t) {
    if (host.current && duration)
      ref.current.currentTime = Math.max(0, Math.min(duration, t));
  }
  function full() {
    if (document.fullscreenElement) document.exitFullscreen();
    else if (ref.current.parentNode.requestFullscreen)
      ref.current.parentNode
        .requestFullscreen()
        .catch(() => notice("Tela cheia indisponível"));
    else ref.current.webkitEnterFullscreen?.();
  }
  useEffect(() => {
    const v = ref.current;
    let last = -1;
    const save = () => {
      if (
        v.currentTime &&
        Number.isFinite(v.duration) &&
        last !== v.currentTime
      ) {
        last = v.currentTime;
        onSave?.({
          position: v.ended ? 0 : v.currentTime,
          duration: v.duration,
        });
      }
    };
    v.addEventListener("ended", save);
    const progress = setInterval(save, 10000);
    window.addEventListener("pagehide", save);
    let interval;
    if (room) {
      reconnect.current = () => {
        if (sock.current && sock.current.readyState < 2) return;
        disconnected(false);
        notice("");
        host.current = false;
        lastAction.current = 0;
        const ws = (sock.current = new WebSocket(
          endpoint.replace(/^http/, "ws") +
            "/api/room/" +
            movie.id +
            "/" +
            room,
        ));
        ws.onmessage = (e) => {
          const data = JSON.parse(e.data);
          if (data.session) {
            updateSession(data.session);
            if (data.activity || !("host" in data)) return;
          }
          if ("host" in data) {
            host.current = data.host;
            people(data.count);
            sync();
            return;
          }
          if (!Number.isFinite(data.time) || typeof data.paused !== "boolean")
            return;
          if (Math.abs(v.currentTime - data.time) > 1.25 && v.readyState)
            v.currentTime = data.time;
          if (data.paused) v.pause();
          else if (v.paused && v.readyState)
            v.play().catch(() =>
              notice("Toque em reproduzir para acompanhar."),
            );
        };
        ws.onclose = () => {
          disconnected(true);
          notice("Sala desconectada. Reprodução individual.");
          host.current = true;
          updateSession(null);
          people(0);
        };
      };
      reconnect.current();
      interval = setInterval(sync, 2000);
    }
    reveal();
    return () => {
      clearTimeout(timer.current);
      save();
      v.removeEventListener("ended", save);
      window.removeEventListener("pagehide", save);
      clearInterval(progress);
      clearInterval(interval);
      if (sock.current) {
        sock.current.onmessage = sock.current.onclose = null;
        sock.current.close();
      }
      v.pause();
      v.removeAttribute("src");
      v.load();
    };
  }, []);
  useEffect(() => {
    function keys(e) {
      if (
        e.defaultPrevented ||
        e.isComposing ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey
      )
        return;
      if (e.key === "Escape" && panel) {
        e.preventDefault();
        show(false);
        reveal();
        return;
      }
      if (e.key === "Escape" && e.repeat) return;
      if (
        ["INPUT", "SELECT"].includes(e.target.nodeName) ||
        (e.target.nodeName === "BUTTON" && e.key === " ")
      )
        return;
      switch (e.key) {
        case "Escape":
          close();
          break;
        case " ":
          e.preventDefault();
          toggle();
          break;
        case "ArrowRight":
          seek(time + 10);
          break;
        case "ArrowLeft":
          seek(time - 10);
          break;
        case "f":
          full();
          break;
      }
      reveal();
    }
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  });
  const [previewing, preview] = use(false);
  const hidden = playing && !controls && !error && !previewing && !panel;
  return (
    <div
      className={"player " + (hidden ? "hidden" : "")}
      onFocus={reveal}
      onPointerMove={reveal}
      onPointerDown={reveal}
    >
      <video
        ref={ref}
        crossOrigin="anonymous"
        onResize={(e) =>
          dimensions([e.target.videoWidth, e.target.videoHeight])
        }
        playsInline
        autoPlay={!room}
        onClick={toggle}
        onDoubleClick={full}
        onLoadedMetadata={(e) => {
          const v = e.target;
          dimensions([v.videoWidth, v.videoHeight]);
          total(v.duration);
          if (!room && recovery.current < v.duration - 8)
            v.currentTime = recovery.current;
          patch(movie.id, { height: v.videoHeight });
        }}
        onDurationChange={(e) => {
          if (Number.isFinite(e.target.duration)) total(e.target.duration);
        }}
        onWaiting={() => load(true)}
        onCanPlay={() => load(false)}
        onEnded={() => finish(true)}
        onPlaying={() => {
          finish(false);
          load(false);
          play(true);
          sync();
        }}
        onPause={() => {
          play(false);
          sync();
        }}
        onSeeked={sync}
        onTimeUpdate={(e) => set(e.target.currentTime)}
        onError={() => {
          load(false);
          fail(
            "Não foi possível reproduzir este vídeo. Confira a conexão ou tente outro título.",
          );
        }}
      />
      {plan && (
        <canvas
          key={plan.ai ? "ai" : plan.strength ? "detail" : "limit"}
          ref={surface}
          className="resolution"
          hidden
          aria-hidden
        />
      )}
      <Extras
        {...{
          movie,
          video: ref,
          panel,
          show,
          options,
          extras,
          patch,
          seek,
          room,
          host: host.current,
          session,
          send,
          films,
          next,
          advance,
          time,
          duration,
          ended,
          rate: ref.current?.playbackRate,
        }}
      />
      <div className="top">
        <button aria-label="Voltar" onClick={close}>
          <ArrowLeft />
        </button>
        <b>{movie.title}</b>
        {offline ? (
          <button onClick={() => reconnect.current()}>Reconectar à sala</button>
        ) : (
          room && (
            <button
              onClick={() =>
                navigator.clipboard
                  .writeText(location.href)
                  .then(() => notice("Convite copiado"))
              }
            >
              <UsersRound />
              {count
                ? `${count} · ${host.current ? "Controle" : "Espectador"}`
                : "Conectando…"}{" "}
              <Copy />
            </button>
          )
        )}
      </div>
      {converting ? (
        <center>{converting}</center>
      ) : error ? (
        <center>
          {error}
          <button
            className="primary"
            onClick={() => {
              fail("");
              load(true);
              recovery.current = ref.current.currentTime || time || start;
              ref.current.load();
              ref.current.play().catch(() => {});
            }}
          >
            Tentar de novo
          </button>
        </center>
      ) : loading ? (
        <LoaderCircle className="spin" size={46} />
      ) : (
        !playing &&
        !(ended && !room && next) && (
          <button className="big" aria-label="Reproduzir" onClick={toggle}>
            <Play fill="white" />
          </button>
        )
      )}
      <div className="bar">
        <div className="movieInfo">
          {(message || language) && <small>{message || language}</small>}
          {width > 0 && (
            <div className="pictureMode">
              <span title="Resolução do vídeo recebido">
                {width} × {height}
                {plan?.ai && (
                  <b className="aiResolution">
                    {" "}
                    → {plan.width} × {plan.height}
                  </b>
                )}
              </span>
              {aiFailed && mode === "auto" && !unavailable && (
                <small>IA indisponível</small>
              )}
              {unavailable ? (
                <small>Imagem original · Filtro indisponível</small>
              ) : capped ? (
                <button onClick={() => cap(0)}>
                  Limite de {limit}p · Usar original
                </button>
              ) : (
                <label>
                  Nitidez
                  <select
                    aria-label="Nitidez"
                    value={mode}
                    onChange={(e) => {
                      changeMode(e.target.value);
                      reveal();
                    }}
                  >
                    <option value="auto">
                      Auto ·{" "}
                      {autoPlan?.ai ? "IA" : autoPlan ? "Leve" : "Original"}
                    </option>
                    <option value="off">Original</option>
                    <option value="light">Leve</option>
                    <option value="strong">Forte</option>
                  </select>
                </label>
              )}
            </div>
          )}
        </div>
        <Timeline
          key={movie.id}
          src={endpoint + "/api/play/" + movie.id + "/storyboard.jpg"}
          time={time}
          duration={duration}
          disabled={!host.current}
          seek={seek}
          clock={clock}
          preview={preview}
        />
        <div className="flex">
          <button
            aria-label={playing ? "Pausar" : "Tocar"}
            onClick={toggle}
            disabled={!host.current && playing}
          >
            {playing ? <Pause /> : <Play />}
          </button>
          <button
            aria-label="Voltar 10 segundos"
            disabled={!host.current}
            onClick={() => seek(time - 10)}
          >
            <RotateCcw />
          </button>
          <button
            disabled={!host.current}
            aria-label="Avançar 10 segundos"
            onClick={() => seek(time + 10)}
          >
            <RotateCw />
          </button>
          <button
            aria-label="Som"
            onClick={() => level((ref.current.volume = volume ? 0 : 1))}
          >
            {volume ? <Volume2 /> : <VolumeX />}
          </button>
          <input
            type="range"
            aria-label="Volume"
            min={0}
            max={1}
            step=".01"
            value={volume}
            onChange={(e) => level((ref.current.volume = +e.target.value))}
          />
          <small>
            {clock(time)} / {clock(duration)}
          </small>
          <select
            aria-label="Velocidade"
            disabled={!!room}
            onChange={(e) => (ref.current.playbackRate = +e.target.value)}
            defaultValue={room ? 1 : preferences.speed}
          >
            {speeds.map((n) => (
              <option value={n} key={n}>
                {n}×
              </option>
            ))}
          </select>
          <button aria-label="Tela cheia" onClick={full}>
            <Maximize />
          </button>
        </div>
      </div>
    </div>
  );
}
