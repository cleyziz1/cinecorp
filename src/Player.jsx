import { filmCorrection, filmLatency, prepared } from "./filmSync";
import { retryRoom } from "./retryRoom";
import { useViewing } from "./Pulse";
import { Extras } from "./Extras";
import Timeline from "./Timeline";
import { aiMovies, detailPlan } from "./detailPlan";
import { renderMovie } from "./movieDetail";
import { prepareMovie } from "./portuguese";
import React, { useEffect, useRef, useState as use } from "react";
import {
  Settings2,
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
import { mediaOrigin, speeds, displayLevels, qualityName } from "./settings";
const endpoint = mediaOrigin(location.origin);
const clock = (t) =>
  new Date((Number.isFinite(t) ? t : 0) * 1000)
    .toISOString()
    .slice(t >= 3600 ? 11 : 14, 19);
export default function Player({
  preferences,
  identity,
  reportIssue,
  playbackSignal,
  switchFilm,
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
  const frame = useRef();
  const versions =
    room || !Array.isArray(movie.versions)
      ? []
      : movie.versions.filter((v) => /^[a-f0-9]{12}$/.test(v?.key));
  const [source, chooseSource] = use(movie.id);
  const tried = useRef(new Set([movie.id]));
  const [pictureOpen, setPictureOpen] = use(false);
  const pictureButton = useRef();
  const [choosing, setChoosing] = use(false);
  const preservePause = useRef(false);
  function changeSource(key, manual) {
    const v = ref.current;
    if (!v || key === source || room || !versions.some((x) => x.key === key))
      return;
    clearTimeout(resumeTimer.current);
    if (manual) tried.current = new Set();
    tried.current.add(key);
    recovery.current = v.currentTime || lastTime.current || 0;
    retries.current = 0;
    preservePause.current = manual && v.paused && !v.error && v.readyState > 0;
    v.pause();
    v.defaultPlaybackRate = v.playbackRate;
    v.removeAttribute("src");
    v.load();
    v.muted = false;
    report("Verificando áudio…");
    pending(false);
    load(true);
    fail("");
    finish(false);
    chooseSource(key);
    hint(manual ? "Trocando versão…" : "Tentando uma cópia equivalente…");
  }
  useEffect(() => {
    const box = frame.current;
    const siblings = [...box.parentElement.children].filter(
      (el) => el !== box && !el.inert,
    );
    siblings.forEach((el) => (el.inert = true));
    box.focus({ preventScroll: true });
    function tab(e) {
      if (e.key !== "Tab") return;
      const controls = [
        ...box.querySelectorAll(
          "button:not(:disabled),input:not(:disabled),summary,select:not(:disabled),[tabindex='0']",
        ),
      ].filter((el) => el.getClientRects().length);
      const index = controls.indexOf(document.activeElement);
      if (
        index === -1 ||
        (!e.shiftKey && index === controls.length - 1) ||
        (e.shiftKey && index === 0)
      ) {
        e.preventDefault();
        controls[e.shiftKey ? controls.length - 1 : 0]?.focus();
      }
    }
    box.addEventListener("keydown", tab);
    return () => {
      siblings.forEach((el) => (el.inert = false));
      box.removeEventListener("keydown", tab);
    };
  }, []);
  const ref = useRef(),
    sock = useRef(),
    reconnect = useRef(),
    host = useRef(!room),
    timer = useRef();
  useViewing(ref, room, patch, options.private, movie.id, playbackSignal);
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
  const [signal, flash] = use(""),
    [picture, setPicture] = use({});
  const cueTimer = useRef(),
    retries = useRef(0),
    resumeTimer = useRef(),
    previous = useRef(0.8),
    lastTime = useRef(start);
  function hint(s) {
    flash(s);
    clearTimeout(cueTimer.current);
    cueTimer.current = setTimeout(() => flash(""), 1500);
  }
  function retry() {
    const v = ref.current;
    if (!v) return;
    clearTimeout(resumeTimer.current);
    fail("");
    load(true);
    recovery.current = v.currentTime || lastTime.current || start || 0;
    v.load();
    if (!gate.current && (!room || host.current))
      v.play().catch(() => display(true));
  }
  useEffect(() => {
    const online = () => {
      if (ref.current?.error?.code === 2 && retries.current < 3) {
        retries.current++;
        retry();
      }
    };
    window.addEventListener("online", online);
    return () => {
      clearTimeout(resumeTimer.current);
      clearTimeout(cueTimer.current);
      window.removeEventListener("online", online);
    };
  }, []);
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
  const [requested, cap] = use(preferences.quality);
  const limit = requested <= height ? requested : 0;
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
      !options.private &&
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
        source,
        (message) => {
          if (source === movie.id) {
            if (
              movie.audioCheck === "pt" &&
              (!message ||
                message === "Áudio do arquivo · idioma não identificado")
            )
              message = "Português";
            if (
              movie.audioCheck === "review" &&
              (!message || message === "Português")
            )
              message = "Idioma não confirmado";
            if (movie.audioCheck === "silent") message = "Sem som nas amostras";
            if (movie.audioCheck === "missing")
              message = "Arquivo sem faixa de áudio";
          }
          report(message);
        },
        () => {
          load(true);
          fail("");
        },
        pending,
        movie.addedAt,
        !!room && movie.roomDirect === true && !movie.avi,
      ),
    [source],
  );
  useEffect(() => {
    const v = ref.current;
    v.volume = preferences.volume / 100;
    v.defaultPlaybackRate = v.playbackRate = room ? 1 : preferences.speed;
  }, []);
  function setVolume(value) {
    if (volume && !value) previous.current = volume;
    ref.current.volume = value;
    level(value);
  }
  function toggleSound() {
    setVolume(volume ? 0 : previous.current);
    hint(volume ? "Sem som" : "Som ativado");
  }
  function reveal() {
    display(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => display(false), 3000);
  }
  const latency = useRef(filmLatency());
  const gate = useRef(null),
    remotePlaying = useRef(false);
  const [waitingForFilm, setWaitingForFilm] = use(null);
  const [bufferingScene, setBufferingScene] = use(false);
  function startTogether() {
    const v = ref.current;
    if (!v || gate.current) return;
    if (sock.current?.readyState === 1 && (host.current || session?.shared)) {
      sock.current.send(
        JSON.stringify({ prepare: true, time: v.ended ? 0 : v.currentTime }),
      );
    } else if (!room || host.current || remotePlaying.current) {
      v.play().catch(() => display(true));
    } else hint("Aguardando o anfitrião iniciar o filme.");
  }
  function sync() {
    if (gate.current) return;
    const v = ref.current;
    if (v && v.readyState && host.current && sock.current?.readyState === 1)
      sock.current.send(
        JSON.stringify({
          time: v.currentTime,
          paused: v.paused || v.readyState < 3,
          transit: latency.current.seconds,
        }),
      );
  }
  const invite = room.startsWith("public-")
    ? session?.publicKey
      ? location.origin + "/#" + movie.id + "/" + session.publicKey
      : ""
    : location.href;
  const canControl = host.current || !!session?.shared;
  function delegate(time, paused) {
    if (!host.current && session?.shared && sock.current?.readyState === 1)
      sock.current.send(
        JSON.stringify({ time, paused, transit: latency.current.seconds }),
      );
  }
  function toggle() {
    const v = ref.current;
    if (gate.current) {
      if (canControl && !gate.current.lead && sock.current?.readyState === 1)
        sock.current.send(JSON.stringify({ cancelStart: true }));
      return;
    }
    if (v.paused) startTogether();
    else if (canControl) {
      v.pause();
      delegate(v.currentTime, true);
    }
  }
  function seek(t) {
    if (canControl && duration && !gate.current) {
      ref.current.currentTime = Math.max(0, Math.min(duration, t));
      delegate(ref.current.currentTime, ref.current.paused);
    }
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
    let transition;
    let interval,
      probeInterval,
      resetRate,
      retry,
      startTimer,
      latest,
      lastSeek = -Infinity;
    let joining = true;
    function clearGate() {
      clearTimeout(startTimer);
      gate.current = null;
      setWaitingForFilm(null);
    }
    function playSynced() {
      v.play().catch(() => notice("Toque em reproduzir para acompanhar."));
    }
    function applyClock() {
      if (!latest || !v.readyState || v.seeking || gate.current) return;
      if (v.cinePlanPending && !latest.paused) return;
      const data = latest;
      latest = null;
      if (!data.paused) data.time += (performance.now() - data.received) / 1000;
      const now = performance.now();
      const correction = filmCorrection(
        v,
        data,
        latency.current.seconds,
        now - lastSeek,
      );
      if (joining && !data.paused && Math.abs(v.currentTime - data.time) > 0.08)
        correction.seek = Math.min(
          v.duration || Infinity,
          data.time + latency.current.seconds + (data.transit || 0),
        );
      joining = false;
      if (Number.isFinite(correction.seek)) {
        v.currentTime = correction.seek;
        lastSeek = now;
      }
      const rate = host.current ? 1 : correction.rate;
      if (Math.abs(v.playbackRate - rate) > 0.001) v.playbackRate = rate;
      clearTimeout(resetRate);
      if (rate !== 1)
        resetRate = setTimeout(() => {
          v.playbackRate = 1;
        }, 1800);
      if (data.paused) v.pause();
      else if (v.paused) playSynced();
    }
    const frameEvents = [
      "cine-plan",
      "loadedmetadata",
      "loadeddata",
      "canplay",
      "seeked",
      "progress",
      "waiting",
      "emptied",
      "error",
    ];
    function checkFrame(event) {
      // Conte a proteção desde o fim da busca, inclusive em um arquivo remoto lento.
      if (event?.type === "seeked") lastSeek = performance.now();
      const pending = gate.current;
      if (!pending) {
        setBufferingScene(v.paused && !prepared(v, v.currentTime));
        applyClock();
        return;
      }
      if (pending.lead || sock.current?.readyState !== 1) return;
      if (
        v.readyState &&
        !v.seeking &&
        Math.abs(v.currentTime - pending.time) >= 0.1
      )
        v.currentTime = pending.time;
      const ready = prepared(v, pending.time);
      if (pending.reported === ready) return;
      pending.reported = ready;
      sock.current.send(
        JSON.stringify({ bufferedFor: pending.prepare, ready }),
      );
    }
    function prepare(data) {
      latest = null;
      if (gate.current?.prepare !== data.prepare) {
        clearTimeout(startTimer);
        gate.current = { ...data };
        v.pause();
        v.playbackRate = 1;
      }
      setWaitingForFilm(data);
      if (data.lead) {
        gate.current.lead = data.lead;
        startTimer = setTimeout(
          () => {
            clearGate();
            joining = false;
            remotePlaying.current = true;
            playSynced();
          },
          Math.max(0, data.lead - latency.current.seconds * 1000),
        );
      } else checkFrame();
    }
    if (room) {
      retry = retryRoom(
        () => reconnect.current(),
        () => sock.current,
      );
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
        joining = true;
        latest = null;
        lastSeek = -Infinity;
        remotePlaying.current = false;
        latency.current = filmLatency();
        let extraProbes = 2;
        const probe = () => {
          if (ws.readyState === 1)
            ws.send(JSON.stringify({ filmPing: performance.now() }));
        };
        ws.onopen = () => {
          probe();
          probeInterval = setInterval(probe, 10000);
          if (identity)
            ws.send(
              JSON.stringify({ action: { kind: "profile", value: identity } }),
            );
        };
        ws.onmessage = (e) => {
          const data = JSON.parse(e.data);
          if (Number.isFinite(data.filmPong)) {
            latency.current.sample(performance.now() - data.filmPong);
            // Uma única ida e volta na abertura pode incluir a fila de conexão.
            if (extraProbes > 0) {
              extraProbes--;
              probe();
            }
            return;
          }
          if (data.prepare) {
            if (!data.lead && gate.current?.prepare !== data.prepare) probe();
            prepare(data);
            return;
          }
          if (data.next) {
            clearTimeout(transition);
            transition = setTimeout(
              () => switchFilm(data.next, data.nextRoom),
              data.host ? 0 : 1100,
            );
            return;
          }
          if (data.session) {
            ws.wasAdmitted = true;
            updateSession(data.session);
            if (data.activity || !("host" in data)) return;
          }
          if ("host" in data) {
            retry.reset();
            host.current = data.host;
            if (!data.preparing && gate.current && !gate.current.lead)
              clearGate();
            if (data.host) {
              v.playbackRate = 1;
              latest = null;
            }
            people(data.count);
            sync();
            return;
          }
          if (!Number.isFinite(data.time) || typeof data.paused !== "boolean")
            return;
          if (data.cancelStart) clearGate();
          if (gate.current) return;
          remotePlaying.current = !data.paused;
          latest = { ...data, received: performance.now() };
          applyClock();
        };
        ws.onclose = (event) => {
          if (sock.current !== ws) return;
          clearGate();
          latest = null;
          clearTimeout(resetRate);
          clearInterval(probeInterval);
          v.playbackRate = 1;
          const unavailable = room.startsWith("public-") && !ws.wasAdmitted;
          const waiting = !unavailable && retry.schedule(event.code);
          disconnected(event.code !== 4001);
          notice(
            unavailable
              ? "Sala indisponível ou lotada. Volte a Assistir junto."
              : event.code === 4001
                ? "Você saiu da sala. Reprodução individual."
                : waiting
                  ? "Reconectando à sala…"
                  : "Sala desconectada. Reprodução individual.",
          );
          host.current = true;
          updateSession(null);
          people(0);
        };
      };
      reconnect.current();
      // Em alguns navegadores o buffer avança sem um novo evento canplay.
      interval = setInterval(() => {
        if (gate.current || v.paused) checkFrame();
        if (!gate.current) sync();
      }, 750);
      for (const event of frameEvents) v.addEventListener(event, checkFrame);
    }
    reveal();
    return () => {
      clearTimeout(timer.current);
      save();
      v.removeEventListener("ended", save);
      window.removeEventListener("pagehide", save);
      clearTimeout(resetRate);
      clearTimeout(startTimer);
      for (const event of frameEvents) v.removeEventListener(event, checkFrame);
      clearInterval(progress);
      clearInterval(interval);
      clearInterval(probeInterval);
      clearTimeout(transition);
      retry?.dispose();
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
      if (e.key === "Escape" && pictureOpen) {
        e.preventDefault();
        setChoosing(false);
        setPictureOpen(false);
        pictureButton.current?.focus();
        return;
      }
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
      const v = ref.current;
      const key = e.key.toLowerCase();
      if (/^[0-9]$/.test(key)) {
        seek((duration * Number(key)) / 10);
        return;
      }
      switch (key) {
        case "m":
          toggleSound();
          break;
        case "arrowup":
        case "arrowdown":
          e.preventDefault();
          setVolume(
            Math.min(
              1,
              Math.max(0, volume + (key === "arrowup" ? 0.05 : -0.05)),
            ),
          );
          hint("Volume " + Math.round(v.volume * 100) + "%");
          break;
        case "p":
          if (document.pictureInPictureElement)
            document.exitPictureInPicture().catch(() => {});
          else
            v.requestPictureInPicture?.().catch(() =>
              hint("Janela indisponível"),
            );
          break;
        case "?":
          show(true);
          break;
        case "k":
          toggle();
          break;
        case "escape":
          close();
          break;
        case " ":
          e.preventDefault();
          toggle();
          break;
        case "l":
        case "arrowright":
          if (canControl) {
            seek(time + (e.shiftKey ? 30 : 10));
            hint(e.shiftKey ? "+30 s" : "+10 s");
          }
          break;
        case "j":
        case "arrowleft":
          if (canControl) {
            seek(time - (e.shiftKey ? 30 : 10));
            hint(e.shiftKey ? "−30 s" : "−10 s");
          }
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
  const sceneLoading = loading || (bufferingScene && !playing);
  useEffect(() => {
    if (!room || !count) return;
    const t = setTimeout(() => {
      if (sock.current?.readyState === 1)
        sock.current.send(
          JSON.stringify({ action: { kind: "loading", value: sceneLoading } }),
        );
    }, 700);
    return () => clearTimeout(t);
  }, [sceneLoading, room, count]);
  const [previewing, preview] = use(false);
  const [adjusting, holdVolume] = use(false);
  const hidden =
    playing &&
    !choosing &&
    !pictureOpen &&
    !adjusting &&
    !controls &&
    !error &&
    !previewing &&
    !panel;
  return (
    <div
      ref={frame}
      role="dialog"
      aria-modal="true"
      aria-label={movie.title}
      tabIndex={-1}
      className={"player " + (hidden ? "hidden" : "")}
      style={picture}
      onFocus={reveal}
      onPointerMove={reveal}
      onPointerDown={(e) => {
        reveal();
        if (!e.target.closest(".pictureTools") && pictureOpen) {
          setPictureOpen(false);
          setChoosing(false);
        }
      }}
    >
      {signal && (
        <div className="signal" role="status">
          {signal}
        </div>
      )}
      <video
        ref={ref}
        preload={room ? "auto" : undefined}
        crossOrigin="anonymous"
        onResize={(e) =>
          dimensions([e.target.videoWidth, e.target.videoHeight])
        }
        playsInline
        autoPlay={!room && !preservePause.current}
        onClick={toggle}
        onDoubleClick={full}
        onLoadedMetadata={(e) => {
          const v = e.target;
          dimensions([v.videoWidth, v.videoHeight]);
          total(v.duration);
          if (
            (!room || host.current) &&
            recovery.current > 0 &&
            recovery.current <
              v.duration -
                (tried.current.size > 1 || source !== movie.id ? 0 : 8)
          )
            v.currentTime = recovery.current;
          if (!options.private) patch(movie.id, { height: v.videoHeight });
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
          notice((text) =>
            text === "Toque em reproduzir para acompanhar." ? "" : text,
          );
          sync();
        }}
        onPause={() => {
          play(false);
          sync();
        }}
        onSeeked={sync}
        onTimeUpdate={(e) => {
          if (e.target.currentTime) lastTime.current = e.target.currentTime;
          set(e.target.currentTime);
        }}
        onError={(e) => {
          if (e.target.error?.code === 2 && retries.current < 3) {
            const n = ++retries.current;
            hint("Recuperando conexão · " + n + "/3");
            clearTimeout(resumeTimer.current);
            resumeTimer.current = setTimeout(retry, 2000 * n);
            return;
          }
          if (e.target.error?.code === 1 || !e.target.hasAttribute("src"))
            return;
          if (!options.private) playbackSignal(movie.id, "failure");
          const backup = versions.find(
            (v) => v.automatic && !tried.current.has(v.key),
          );
          if (
            backup &&
            versions.find((v) => v.key === source)?.automatic &&
            navigator.onLine !== false
          ) {
            changeSource(backup.key, false);
            return;
          }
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
          startTogether,
          picture,
          setPicture,
          language,
          reportIssue,
          identity,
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
        {versions.length > 1 && (
          <select
            className="copySelect"
            aria-label="Versão do filme"
            value={source}
            onFocus={() => setChoosing(true)}
            onBlur={() => setChoosing(false)}
            onChange={(e) => changeSource(e.target.value, true)}
          >
            {versions.map((v, i) => (
              <option key={v.key} value={v.key}>
                {i ? "Cópia " + i : "Principal"}
                {v.height ? " · " + v.height + "p" : ""}
                {v.prepared ? " · PT" : ""}
              </option>
            ))}
          </select>
        )}
        {offline ? (
          <button onClick={() => reconnect.current()}>Reconectar à sala</button>
        ) : (
          room && (
            <button
              disabled={!invite}
              title={invite ? "Copiar convite" : "Entrada pública indisponível"}
              onClick={() =>
                navigator.clipboard
                  .writeText(invite)
                  .then(() => notice("Convite copiado"))
              }
            >
              <UsersRound />
              {count
                ? `${count} · ${host.current ? "Controle" : "Espectador"}`
                : "Conectando…"}{" "}
              {invite && <Copy />}
            </button>
          )
        )}
      </div>
      {room && sceneLoading && !waitingForFilm && !error && !converting && (
        <div className="signal" role="status">
          {loading ? "Carregando a cena da sala…" : "Preparando o trecho…"}
        </div>
      )}
      {waitingForFilm && (
        <div className="signal" role="status">
          {waitingForFilm.lead
            ? "Iniciando juntos…"
            : "Carregando a cena · " +
              waitingForFilm.ready +
              " de " +
              waitingForFilm.total +
              " prontos"}
        </div>
      )}
      {converting ? (
        <center>{converting}</center>
      ) : error ? (
        <center>
          {error}
          <button
            className="primary"
            onClick={() => {
              retries.current = 0;
              retry();
            }}
          >
            Tentar de novo
          </button>
        </center>
      ) : loading || waitingForFilm ? (
        <LoaderCircle className="spin" size={46} />
      ) : (
        !playing &&
        (!room || canControl || remotePlaying.current) &&
        !(ended && !room && next) && (
          <button className="big" aria-label="Reproduzir" onClick={toggle}>
            <Play fill="white" />
          </button>
        )
      )}
      <div className="bar">
        <div className="movieInfo">
          {(message || language) && <small>{message || language}</small>}
        </div>
        <Timeline
          key={source}
          src={endpoint + "/api/play/" + source + "/storyboard.jpg"}
          time={time}
          duration={duration}
          disabled={!canControl || !!waitingForFilm}
          seek={seek}
          clock={clock}
          preview={preview}
        />
        <div className="flex">
          <button
            aria-label={
              waitingForFilm ? "Cancelar espera" : playing ? "Pausar" : "Tocar"
            }
            onClick={toggle}
            disabled={
              !!waitingForFilm?.lead ||
              (!canControl && (playing || !!waitingForFilm))
            }
          >
            {playing || waitingForFilm ? <Pause /> : <Play />}
          </button>
          <button
            aria-label="Voltar 10 segundos"
            disabled={!canControl || !!waitingForFilm}
            onClick={() => seek(time - 10)}
          >
            <RotateCcw />
          </button>
          <button
            disabled={!canControl}
            aria-label="Avançar 10 segundos"
            onClick={() => seek(time + 10)}
          >
            <RotateCw />
          </button>
          <div
            className="movieVolume"
            onPointerEnter={(e) => {
              if (e.pointerType === "mouse") holdVolume(true);
            }}
            onPointerLeave={() => holdVolume(false)}
          >
            <button
              aria-label="Som"
              aria-pressed={volume > 0}
              title={volume ? "Silenciar (M)" : "Ativar som (M)"}
              onClick={toggleSound}
            >
              {volume ? <Volume2 /> : <VolumeX />}
            </button>
            <div className="volumeFlyout">
              <input
                type="range"
                aria-label="Volume"
                aria-orientation="vertical"
                aria-valuetext={Math.round(volume * 100) + "%"}
                min={0}
                max={1}
                step=".01"
                value={volume}
                onChange={(e) => setVolume(+e.target.value)}
              />
            </div>
          </div>
          <small>
            {clock(time)} / {clock(duration)}
          </small>
          <div
            className="pictureTools"
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget))
                setPictureOpen(false);
            }}
          >
            <button
              type="button"
              ref={pictureButton}
              className="pictureButton"
              aria-label="Qualidade e nitidez"
              title="Qualidade e nitidez"
              aria-expanded={pictureOpen}
              onClick={() => setPictureOpen(!pictureOpen)}
            >
              <Settings2 size={21} />
              <span>
                {capped && !unavailable
                  ? qualityName(limit)
                  : width
                    ? width + " × " + height
                    : "Imagem"}
              </span>
            </button>
            {pictureOpen && (
              <div className="pictureSheet">
                {width > 0 && (
                  <div className="pictureMode">
                    <span title="Resolução do vídeo recebido">
                      Fonte ·{width} × {height}
                      {plan?.ai && (
                        <b className="aiResolution">
                          {" "}
                          → {plan.width} × {plan.height}
                        </b>
                      )}
                    </span>
                    {!unavailable && (
                      <label>
                        Qualidade
                        <select
                          aria-label="Qualidade do vídeo"
                          title="Resolução de exibição. O consumo de dados não muda."
                          value={limit}
                          onFocus={() => setChoosing(true)}
                          onBlur={() => setChoosing(false)}
                          onChange={(e) => {
                            cap(Number(e.target.value));
                            reveal();
                          }}
                        >
                          {displayLevels(height).map((n) => (
                            <option key={n} value={n}>
                              {n
                                ? qualityName(n)
                                : "Original · " + width + " × " + height}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    {aiFailed && mode === "auto" && !unavailable && (
                      <small>IA indisponível</small>
                    )}
                    {unavailable ? (
                      <small>Imagem original · Filtro indisponível</small>
                    ) : capped ? (
                      <small>
                        Exibição · {plan.width} × {plan.height}
                      </small>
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
                            {autoPlan?.ai
                              ? "IA"
                              : autoPlan
                                ? "Leve"
                                : "Original"}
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
            )}
          </div>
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
