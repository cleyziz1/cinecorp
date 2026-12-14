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
const clock = (t) =>
  new Date((Number.isFinite(t) ? t : 0) * 1000)
    .toISOString()
    .slice(t >= 3600 ? 11 : 14, 19);
export default function Player({ movie, room, start, onSave, close }) {
  const ref = useRef(),
    sock = useRef(),
    host = useRef(!room),
    timer = useRef();
  const [playing, play] = use(false),
    [time, set] = use(0),
    [duration, total] = use(0),
    [volume, level] = use(1),
    [loading, load] = use(true),
    [error, fail] = use(""),
    [count, people] = use(0),
    [controls, display] = use(true),
    [message, notice] = use("");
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
    const save = () => {
      if (v.currentTime && Number.isFinite(v.duration))
        onSave?.({
          position: v.ended ? 0 : v.currentTime,
          duration: v.duration,
        });
    };
    const progress = setInterval(save, 10000);
    window.addEventListener("pagehide", save);
    let interval;
    if (room) {
      const ws = (sock.current = new WebSocket(
        (location.protocol === "https:" ? "wss://" : "ws://") +
          location.host +
          "/api/room/" +
          movie.id +
          "/" +
          room,
      ));
      ws.onmessage = (e) => {
        const data = JSON.parse(e.data);
        if ("host" in data) {
          host.current = data.host;
          people(data.count);
          sync();
          return;
        }
        if (Math.abs(v.currentTime - data.time) > 1.25 && v.readyState)
          v.currentTime = data.time;
        if (data.paused) v.pause();
        else if (v.paused && v.readyState)
          v.play().catch(() => notice("Toque em reproduzir para acompanhar."));
      };
      ws.onclose = () => {
        notice("Sala desconectada. Reprodução individual.");
        host.current = true;
        people(0);
      };
      interval = setInterval(sync, 2000);
    }
    reveal();
    return () => {
      clearTimeout(timer.current);
      save();
      window.removeEventListener("pagehide", save);
      clearInterval(progress);
      clearInterval(interval);
      sock.current?.close();
      v.pause();
      v.removeAttribute("src");
      v.load();
    };
  }, []);
  useEffect(() => {
    function keys(e) {
      if (
        e.target.nodeName === "INPUT" ||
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
  const hidden = playing && !controls && !error;
  return (
    <div
      className={"player " + (hidden ? "hidden" : "")}
      onFocus={reveal}
      onPointerMove={reveal}
      onPointerDown={reveal}
    >
      <video
        ref={ref}
        playsInline
        autoPlay={!room}
        src={"/api/play/" + movie.id}
        onClick={toggle}
        onDoubleClick={full}
        onLoadedMetadata={(e) => {
          const v = e.target;
          total(v.duration);
          if (!room && start < v.duration - 8) v.currentTime = start;
        }}
        onDurationChange={(e) => {
          if (Number.isFinite(e.target.duration)) total(e.target.duration);
        }}
        onWaiting={() => load(true)}
        onCanPlay={() => load(false)}
        onPlaying={() => {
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
      <div className="top">
        <button aria-label="Voltar" onClick={close}>
          <ArrowLeft />
        </button>
        <b>{movie.title}</b>
        {room && (
          <button
            onClick={() =>
              navigator.clipboard
                .writeText(location.href)
                .then(() => notice("Convite copiado"))
            }
          >
            <UsersRound />
            {count} · {host.current ? "Controle" : "Espectador"} <Copy />
          </button>
        )}
      </div>
      {error ? (
        <center>
          {error}
          <button
            className="primary"
            onClick={() => {
              fail("");
              load(true);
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
        !playing && (
          <button className="big" aria-label="Reproduzir" onClick={toggle}>
            <Play fill="white" />
          </button>
        )
      )}
      <div className="bar">
        {message && <small>{message}</small>}
        <input
          aria-label="Posição"
          type="range"
          min={0}
          max={duration || 1}
          value={time}
          step=".1"
          disabled={!host.current}
          onChange={(e) => seek(+e.target.value)}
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
            defaultValue={1}
          >
            {[0.5, 0.75, 1, 1.25, 1.5, 2].map((n) => (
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
