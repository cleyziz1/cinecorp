import { filmCorrection, filmLatency, prepared, buffered } from "./filmSync";
import { retryRoom } from "./retryRoom";
import { useViewing } from "./Pulse";
import { Extras } from "./Extras";
import Timeline from "./Timeline";
import { aiMovies, detailPlan } from "./detailPlan";
import { renderMovie } from "./movieDetail";
import { prepareMovie } from "./portuguese";
import { attachAnimeAudio } from "./animeAudio";
import { fetchAnimeSkipTimes, normalizeIntroRange } from "./animeIntro";
import "./playerExperience.css";
import { usePlaybackHealth } from "./PlaybackHealth";
import PlaybackDiagnostics from "./PlaybackDiagnostics";
import { nextCopy, preparePacket } from "./playbackCommands.js";
import React, { useEffect, useRef, useState as use } from "react";
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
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
  identity,
  reportIssue,
  playbackSignal,
  health,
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
  const [audioTracks, setAudioTracks] = use([]);
  const [activeAudio, setActiveAudio] = use(0);
  const [coordinated, setCoordinated] = use(true);
  const drift = useRef(0);
  const [cinema, setCinema] = use(false);
  const [roundTrip, setRoundTrip] = use(0);
  function selectAudioTrack(idx) {
    const v = ref.current;
    if (!v) return;
    const chosen = audioTracks.find((t) => t.index === idx) || audioTracks[idx];
    setActiveAudio(idx);
    const isOrig = chosen?.pref === "original";
    if (!options.private) {
      const pref = isOrig ? "original" : "pt";
      patch(movie.id, { animeAudioPref: pref });
      patch("options", { animeAudioPref: pref });
    }
    v.dispatchEvent(new CustomEvent("cine-audio-pref", { detail: idx }));
  }
  const versions =
    room || !Array.isArray(movie.versions)
      ? []
      : movie.versions.filter((v) => /^[a-f0-9]{12}$/.test(v?.key));
  const [source, chooseSource] = use(() => {
    if (room || versions.length < 2) return movie.id;
    const fullHd = versions
      .filter((v) => (v.height || 0) >= 1080)
      .sort(
        (a, b) =>
          (b.prepared ? 1 : 0) - (a.prepared ? 1 : 0) ||
          Math.abs((a.height || 0) - 1080) - Math.abs((b.height || 0) - 1080),
      )[0];
    return fullHd?.key || movie.id;
  });
  const [detached, setDetached] = use(false);
  const tried = useRef(new Set([source]));
  const [remaining, toggleRemaining] = use(false);
  const [choosing, setChoosing] = use(false);
  const preservePause = useRef(false);
  function changeSource(key, manual) {
    const v = ref.current;
    if (!v || key === source || room || !versions.some((x) => x.key === key))
      return;
    clearTimeout(resumeTimer.current);
    if (manual) tried.current = new Set([source]);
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
  const [isHost, setIsHost] = use(!room);
  // Os callbacks do socket precisam do valor atual antes da próxima renderização.
  function updateHost(value) {
    host.current = value;
    setIsHost(value);
  }
  usePlaybackHealth(
    ref,
    options.private || detached ? null : health,
    movie.id,
    movie.title,
    source,
    room,
    drift,
  );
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
    setSlow(false);
    setAttempt((n) => n + 1);
    load(true);
    recovery.current = v.currentTime || lastTime.current || start || 0;
    v.load();
    if (!room) v.play().catch(() => display(true));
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
  const [limit, setLimit] = use(0);
  const [qualityOpen, setQualityOpen] = use(false);
  const qualityRef = useRef(null);
  useEffect(() => {
    if (!qualityOpen) return;
    const onDoc = (e) => {
      if (!qualityRef.current?.contains(e.target)) setQualityOpen(false);
    };
    const onKey = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setQualityOpen(false);
      }
    };
    document.addEventListener("pointerdown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [qualityOpen]);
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
  const [sharpness, setSharpness] = use(() => {
    try {
      const saved = Number(localStorage.getItem("cinecorp.sharpness"));
      return Number.isFinite(saved) && saved >= 0.2 && saved <= 1.5 ? saved : 1;
    } catch {
      return 1;
    }
  });
  const [comparing, setComparing] = use(false);
  const rendererRef = useRef(null);
  const capped = limit > 0 && height > limit;
  const plan = unavailable
    ? null
    : detailPlan(width, height, limit, mode, movie.id, aiFailed);
  const autoPlan = detailPlan(width, height, limit, "auto", movie.id, aiFailed);
  function changeMode(value) {
    disable(false);
    selectMode(value);
    try {
      localStorage.setItem(detailKey, value);
    } catch {}
  }
  function changeSharpness(value) {
    const nextVal = Math.min(1.5, Math.max(0.2, Number(value) || 1));
    setSharpness(nextVal);
    try {
      localStorage.setItem("cinecorp.sharpness", String(nextVal));
    } catch {}
  }
  const effectiveStrength = plan?.strength
    ? Math.min(1.5, plan.strength * sharpness)
    : 0;
  useEffect(() => {
    if (!plan || !surface.current) {
      rendererRef.current = null;
      return;
    }
    const scaledPlan = plan.strength
      ? { ...plan, strength: effectiveStrength }
      : plan;
    const close = renderMovie(ref.current, surface.current, scaledPlan, () =>
      plan.ai ? skipAI(true) : disable(true),
    );
    rendererRef.current = close;
    return () => {
      rendererRef.current = null;
      close();
    };
  }, [width, height, mode, limit, unavailable, aiFailed]);
  useEffect(() => {
    if (plan?.strength) rendererRef.current?.setStrength?.(effectiveStrength);
  }, [effectiveStrength, plan?.strength]);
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
  useEffect(() => {
    if (detached) return undefined;
    // Robô dedicado apenas para animes: não mexe no robô dos filmes (prepareMovie).
    if (movie.isAnime) {
      const v = ref.current;
      const streamUrl = endpoint + "/api/play/" + source;
      if (!v.src) v.src = streamUrl;
      return attachAnimeAudio(v, streamUrl, {
        preference: extras.animeAudioPref ?? options.animeAudioPref,
        report,
        onTracks: (tracks, idx) => {
          setAudioTracks(tracks);
          setActiveAudio(idx ?? 0);
        },
      });
    }
    return prepareMovie(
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
      movie.roomDirect === true && !movie.avi,
      extras.trackSource === source ? extras.trackIndex : undefined,
    );
  }, [source, detached]);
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
    timer.current = setTimeout(() => display(false), cinema ? 1400 : 3000);
  }
  const latency = useRef(filmLatency());
  const gate = useRef(null),
    remotePlaying = useRef(false);
  const [waitingForFilm, setWaitingForFilm] = use(null);

  const sentAt = useRef(-Infinity);
  const [bufferingScene, setBufferingScene] = use(false);
  function startTogether() {
    const v = ref.current;
    if (!v || gate.current) return;
    if (
      room &&
      remotePlaying.current &&
      v.paused &&
      sock.current?.readyState === 1
    ) {
      v.play().catch(() => display(true));
      return;
    }
    if (sock.current?.readyState === 1 && (host.current || session?.shared)) {
      const t = v.ended ? 0 : v.currentTime;
      requestStart(t);
    } else if (
      !room ||
      (sock.current?.readyState === 1 && remotePlaying.current)
    ) {
      v.play().catch(() => display(true));
    } else hint("Aguardando o anfitrião iniciar o filme.");
  }
  function requestStart(time) {
    if (gate.current || sock.current?.readyState !== 1) return;
    sentAt.current = performance.now();
    sock.current.send(JSON.stringify(preparePacket(time)));
  }
  useEffect(() => {
    if (!room || !coordinated || !loading || !playing || waitingForFilm) return;
    const timer = setTimeout(() => {
      const v = ref.current;
      if (
        host.current &&
        v &&
        !v.paused &&
        !v.seeking &&
        !v.error &&
        remotePlaying.current &&
        v.readyState < 3 &&
        !gate.current
      )
        requestStart(v.currentTime);
    }, 1800);
    return () => clearTimeout(timer);
  }, [room, coordinated, loading, playing, waitingForFilm]);
  function pauseRoom() {
    const v = ref.current;
    if (!v) return;
    remotePlaying.current = false;
    v.pause();
    delegate(v.currentTime, true, false, true);
  }
  const invite = room.startsWith("public-")
    ? session?.publicKey
      ? location.origin + "/#" + movie.id + "/" + session.publicKey
      : ""
    : location.href;
  const canControl = isHost || !!session?.shared;
  function delegate(time, paused, jump = false, pauseRoom = false) {
    if (canControl && sock.current?.readyState === 1) {
      sentAt.current = performance.now();
      sock.current.send(
        JSON.stringify({
          time,
          paused,
          jump,
          pauseRoom,
          transit: latency.current.seconds,
        }),
      );
    }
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
      pauseRoom();
    }
  }
  function seek(t) {
    if (canControl && duration && !gate.current) {
      ref.current.currentTime = Math.max(0, Math.min(duration, t));
      const v = ref.current;
      if (room && !v.paused && coordinated && host.current)
        requestStart(v.currentTime);
      else delegate(v.currentTime, v.paused, true);
    }
  }
  const [isFullscreen, setIsFullscreen] = use(
    () => !!document.fullscreenElement,
  );
  const [fsAnim, setFsAnim] = use("");
  const fsTimer = useRef(null);
  const [skippedIntroFor, setSkippedIntroFor] = use("");
  const [animeSkip, setAnimeSkip] = use(null);
  const isEpisodic =
    movie.isAnime ||
    movie.isSeries ||
    movie.kind === "series" ||
    (Number.isInteger(movie.season) && Number.isInteger(movie.episode));
  useEffect(() => {
    setAnimeSkip(null);
    if (!movie.isAnime) return undefined;
    const ep = Number.isInteger(movie.episode) ? movie.episode : 1;
    const season = Number.isInteger(movie.season) ? movie.season : 1;
    const title = movie.animeTitle || movie.title;
    if (!title) return undefined;
    const ctrl = new AbortController();
    fetchAnimeSkipTimes(
      {
        title,
        season,
        episode: ep,
        duration: movie.minutes ? movie.minutes * 60 : duration,
      },
      ctrl.signal,
    )
      .then((res) => {
        if (!ctrl.signal.aborted && res) setAnimeSkip(res);
      })
      .catch(() => {});
    return () => ctrl.abort();
  }, [movie.id, movie.isAnime, movie.animeTitle, movie.season, movie.episode]);
  useEffect(() => {
    const onFs = () => {
      const entering = !!document.fullscreenElement;
      setIsFullscreen(entering);
      setFsAnim("");
      clearTimeout(fsTimer.current);
      requestAnimationFrame(() => {
        setFsAnim(entering ? "fsEnter" : "fsExit");
        fsTimer.current = setTimeout(() => setFsAnim(""), 420);
      });
    };
    document.addEventListener("fullscreenchange", onFs);
    return () => {
      clearTimeout(fsTimer.current);
      document.removeEventListener("fullscreenchange", onFs);
    };
  }, []);
  function full() {
    const target = ref.current?.parentNode;
    if (document.fullscreenElement) {
      setFsAnim("fsExit");
      clearTimeout(fsTimer.current);
      fsTimer.current = setTimeout(() => {
        document.exitFullscreen?.().catch(() => {});
      }, 90);
    } else if (target?.requestFullscreen) {
      target.requestFullscreen().catch(() => notice("Tela cheia indisponível"));
    } else {
      ref.current?.webkitEnterFullscreen?.();
    }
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
    let alignEntry,
      joining = true,
      probeNow,
      watchdog,
      recovering = false;
    function wake() {
      clearTimeout(watchdog);
      watchdog = null;
      if (document.hidden) return;
      if (sock.current?.readyState === 1) probeNow?.();
      else if (recovering && navigator.onLine) reconnect.current();
    }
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
      if (latest.sampledFor < sentAt.current) {
        latest = null;
        return;
      }
      if (v.cinePlanPending && !latest.paused) return;
      if (!latest.paused && v.ended && !latest.jump) {
        latest = null;
        return;
      }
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
      const compensated = data.paused
        ? data.time
        : Math.min(
            v.duration || Infinity,
            data.time + latency.current.seconds + (data.transit || 0),
          );
      drift.current = compensated - v.currentTime;
      if (
        joining &&
        !data.paused &&
        Math.abs(v.currentTime - compensated) > 0.5
      )
        correction.seek = compensated;
      const entering = joining && !data.paused;
      joining = false;
      if (alignEntry && !data.paused && !data.jump) {
        const expected = alignEntry.target + (now - alignEntry.at) / 1000;
        if (Math.abs(compensated - expected) <= 0.6) return;
      }
      if (Number.isFinite(correction.seek)) {
        if (entering && v.paused) {
          // Após a primeira busca, compense uma vez o tempo gasto baixando o trecho.
          alignEntry = { target: correction.seek, at: now, tries: 0 };
        } else alignEntry = null;
        v.currentTime = correction.seek;
        lastSeek = now;
      }
      const rate = correction.rate;
      if (Math.abs(v.playbackRate - rate) > 0.001) v.playbackRate = rate;
      clearTimeout(resetRate);
      if (rate !== 1)
        resetRate = setTimeout(() => {
          v.playbackRate = 1;
        }, 1800);
      if (data.paused) {
        alignEntry = null;
        v.pause();
      } else if (!alignEntry && v.paused && !v.ended) playSynced();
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
      if (event?.type === "emptied") {
        joining = true;
        alignEntry = null;
        if (gate.current) delete gate.current.seeked;
      }
      if (event?.type === "seeked") {
        lastSeek = performance.now();
        if (!gate.current && remotePlaying.current) probeNow?.();
      }
      const pending = gate.current;
      if (!pending) {
        if (v.readyState >= 2 && !v.seeking && !alignEntry) load(false);
        setBufferingScene(
          v.paused && v.readyState < 2 && !prepared(v, v.currentTime),
        );
        applyClock();
        if (
          alignEntry &&
          remotePlaying.current &&
          v.readyState >= 3 &&
          !v.seeking
        ) {
          const now = performance.now();
          const target = alignEntry.target + (now - alignEntry.at) / 1000;
          const ahead = buffered(v),
            lag = target - v.currentTime;
          if (lag > 0.25 && ahead <= lag + 0.4 && lag < 3 && !v.ended) return;
          const tries = alignEntry.tries || 0;
          if (Math.abs(lag) > 0.25 && tries < 2 && !v.ended) {
            const clamped = Number.isFinite(v.duration)
              ? Math.max(0, Math.min(target, v.duration))
              : Math.max(0, target);
            alignEntry = { target: clamped, at: now, tries: tries + 1 };
            lastSeek = now;
            v.currentTime = clamped;
            return;
          }
          alignEntry = null;
          playSynced();
        }
        return;
      }
      if (pending.lead || sock.current?.readyState !== 1) return;
      if (
        v.readyState &&
        !v.seeking &&
        Math.abs(v.currentTime - pending.time) >= 0.1 &&
        pending.seeked !== pending.time
      ) {
        pending.seeked = pending.time;
        v.currentTime = pending.time;
        return;
      }
      const ready = prepared(v, pending.time);
      setBufferingScene(!ready);
      if (ready) load(false);

      if (pending.reported === ready) return;
      pending.reported = ready;
      sock.current.send(
        JSON.stringify({ bufferedFor: pending.prepare, ready }),
      );
    }
    function prepare(data) {
      alignEntry = null;
      latest = null;
      if (gate.current?.prepare !== data.prepare) {
        remotePlaying.current = false;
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
            joining = !prepared(v, data.time);
            remotePlaying.current = true;
            if (!joining) playSynced();
            else probeNow?.();
          },
          Math.max(0, data.lead - latency.current.seconds * 1000),
        );
      } else checkFrame();
    }
    if (room) {
      const storageKey = "cinecorp.film." + movie.id + "." + room;
      let ticket = "film." + crypto.randomUUID();
      try {
        const saved = localStorage.getItem(storageKey);
        if (/^film\.[a-f0-9-]{36}$/.test(saved)) ticket = saved;
        else localStorage.setItem(storageKey, ticket);
      } catch {}
      document.addEventListener("visibilitychange", wake);
      window.addEventListener("pageshow", wake);
      retry = retryRoom(
        () => reconnect.current(),
        () => sock.current,
      );
      reconnect.current = () => {
        if (sock.current && sock.current.readyState < 2) return;

        clearInterval(probeInterval);
        clearTimeout(watchdog);
        watchdog = null;
        recovering = false;
        disconnected(false);
        notice("");
        updateHost(false);
        lastAction.current = 0;
        const ws = (sock.current = new WebSocket(
          endpoint.replace(/^http/, "ws") +
            "/api/room/" +
            movie.id +
            "/" +
            room,
          ticket,
        ));
        joining = true;
        latest = null;
        lastSeek = -Infinity;
        remotePlaying.current = false;
        latency.current = filmLatency();
        setRoundTrip(0);
        let extraProbes = 5;
        const probe = (probeNow = () => {
          if (ws !== sock.current || ws.readyState !== 1) return;
          const payload = document.hidden
            ? { filmPing: performance.now() }
            : { filmPing: performance.now(), sample: true };
          ws.send(JSON.stringify(payload));
          if (!watchdog && !document.hidden)
            watchdog = setTimeout(() => {
              watchdog = null;
              if (
                ws === sock.current &&
                !document.hidden &&
                ws.readyState === 1
              )
                ws.close(4002);
            }, 12000);
        });
        ws.onopen = () => {
          probe();
          probeInterval = setInterval(probe, 1000);
          if (identity)
            ws.send(
              JSON.stringify({ action: { kind: "profile", value: identity } }),
            );
        };
        ws.onmessage = (e) => {
          if (sock.current !== ws) return;
          const data = JSON.parse(e.data);
          if (typeof data.host === "boolean") updateHost(data.host);
          if (Number.isFinite(data.filmPong)) {
            clearTimeout(watchdog);
            watchdog = null;
            latency.current.sample(performance.now() - data.filmPong);
            setRoundTrip(Math.round(latency.current.seconds * 2000));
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
              data.host ? 0 : 350,
            );
            return;
          }
          if (data.session) {
            updateSession(data.session);
            if (data.activity || !("host" in data)) return;
          }
          if ("host" in data) {
            retry.reset();
            if (!data.preparing && gate.current && !gate.current.lead)
              clearGate();
            if (data.hasClock) recovery.current = 0;
            if (
              data.host &&
              !ws.wasHost &&
              !data.preparing &&
              !data.hasClock &&
              v.paused
            )
              ws.send(
                JSON.stringify({
                  time: v.readyState ? v.currentTime : recovery.current || 0,
                  paused: true,
                }),
              );
            ws.wasHost = data.host;
            people(data.count);

            return;
          }
          if (!Number.isFinite(data.time) || typeof data.paused !== "boolean")
            return;
          if (
            Number.isFinite(data.sampledFor) &&
            (data.sampledFor < sentAt.current ||
              performance.now() - data.sampledFor > 1500)
          )
            return;
          if (data.cancelStart) {
            clearGate();
            if (data.timedOut)
              notice("A sala demorou para carregar. Tente iniciar novamente.");
          }
          if (gate.current) return;
          remotePlaying.current = !data.paused;
          latest = { ...data, received: performance.now() };
          applyClock();
        };
        ws.onclose = (event) => {
          if (sock.current !== ws) return;
          clearGate();
          alignEntry = null;
          latest = null;
          clearTimeout(resetRate);
          clearInterval(probeInterval);
          v.playbackRate = 1;
          clearTimeout(watchdog);
          watchdog = null;
          const replaced = event.code === 4003;
          const removed = event.code === 4001;
          const closedByHost = event.code === 4004;
          const denied = event.code === 1008 || closedByHost;
          const waiting =
            !replaced &&
            !removed &&
            !denied &&
            retry.schedule(event.code === 1000 ? 4002 : event.code);
          recovering = waiting;
          setDetached(removed || replaced || closedByHost);
          disconnected(!removed && !replaced && !closedByHost);
          notice(
            replaced
              ? "Sala retomada em outra aba."
              : removed
                ? "Você saiu da sala."
                : closedByHost
                  ? event.reason || "O anfitrião encerrou a sala."
                  : waiting
                    ? "Reconectando à sala…"
                    : "Sala indisponível.",
          );
          updateHost(false);
          remotePlaying.current = false;
          v.pause();
          if (removed || replaced || closedByHost) {
            clearTimeout(resumeTimer.current);
            clearInterval(interval);
            v.removeAttribute("src");
            v.load();
          }
          updateSession(null);
          people(0);
        };
      };
      reconnect.current();
      // Em alguns navegadores o buffer avança sem um novo evento canplay.
      interval = setInterval(() => {
        if (gate.current || v.paused || alignEntry) checkFrame();
        if (!gate.current && latest) applyClock();
      }, 120);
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
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("pageshow", wake);
      clearTimeout(watchdog);
      retry?.dispose();
      clearTimeout(resumeTimer.current);
      if (sock.current) {
        sock.current.onmessage = sock.current.onclose = null;
        sock.current.close(4000);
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
          if (qualityOpen) {
            e.preventDefault();
            setQualityOpen(false);
            reveal();
            return;
          }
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
  const [slow, setSlow] = use(false),
    [attempt, setAttempt] = use(0);
  const needsMedia =
    !!room &&
    !error &&
    !converting &&
    !detached &&
    loading &&
    (!ref.current || ref.current.readyState < 2);
  useEffect(() => {
    setSlow(false);
    if (!needsMedia) return;
    const timer = setTimeout(() => {
      const v = ref.current;
      if (
        !attempt &&
        v?.hasAttribute("src") &&
        !v.readyState &&
        !v.error &&
        !v.cinePlanPending &&
        v.networkState !== 2
      ) {
        retry();
        return;
      }
      setSlow(true);
    }, 16000);
    return () => clearTimeout(timer);
  }, [needsMedia, attempt]);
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
  const [pauseCard, setPauseCard] = use(false);
  useEffect(() => {
    if (
      playing ||
      loading ||
      waitingForFilm ||
      error ||
      converting ||
      detached ||
      ended ||
      panel ||
      time < 1
    ) {
      setPauseCard(false);
      return;
    }
    const t = setTimeout(() => setPauseCard(true), 1500);
    return () => clearTimeout(t);
  }, [
    playing,
    loading,
    waitingForFilm,
    error,
    converting,
    detached,
    ended,
    panel,
    time,
  ]);
  const hidden =
    playing &&
    !choosing &&
    !adjusting &&
    !controls &&
    !error &&
    !previewing &&
    !panel;
  useEffect(() => {
    if (hidden) setQualityOpen(false);
  }, [hidden]);
  return (
    <div
      ref={frame}
      role="dialog"
      aria-modal="true"
      aria-label={movie.title}
      tabIndex={-1}
      className={
        "player " +
        (hidden ? "hidden " : "") +
        (cinema ? "cinemaMode " : "") +
        (fsAnim || "")
      }
      style={picture}
      onContextMenu={(e) => e.preventDefault()}
      onFocus={reveal}
      onPointerMove={reveal}
      onPointerDown={() => reveal()}
    >
      {signal && (
        <div className="signal" role="status">
          {signal}
        </div>
      )}
      <video
        ref={ref}
        preload="auto"
        crossOrigin="anonymous"
        controlsList="nodownload noplaybackrate noremoteplayback"
        onContextMenu={(e) => e.preventDefault()}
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
          if (Number.isFinite(v.duration)) total(v.duration);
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
        onLoadedData={() => load(false)}
        onWaiting={() => load(true)}
        onCanPlay={() => load(false)}
        onEnded={() => {
          finish(true);
          if (host.current) delegate(ref.current.duration, true);
        }}
        onPlaying={() => {
          finish(false);
          load(false);
          play(true);
          notice((text) =>
            text === "Toque em reproduzir para acompanhar." ? "" : text,
          );
        }}
        onPause={() => play(false)}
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
          if (
            e.target.error?.code === 1 ||
            e.target.cinePlanPending ||
            !e.target.hasAttribute("src")
          )
            return;
          if (!options.private) playbackSignal(movie.id, "failure");
          const backup = nextCopy(versions, source, tried.current);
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
          style={comparing ? { opacity: 0 } : undefined}
          hidden
          aria-hidden
        />
      )}
      <PlaybackDiagnostics
        {...{ room, latency, drift, language, source }}
        video={ref}
        quality={plan}
        onDegrade={() => {
          disable(true);
          notice("Efeitos de imagem suspensos por perda de quadros.");
        }}
      />
      <Extras
        {...{
          activeAnimePref: audioTracks.find((t) => t.index === activeAudio)
            ?.pref,
          coordinated,
          setCoordinated,
          detached,
          movie,
          video: ref,
          startTogether,
          pauseRoom,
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
          host: isHost,
          session,
          send,
          films,
          next,
          advance,
          time,
          duration,
          ended,
          rate: ref.current?.playbackRate,
          endpoint,
          source,
          width,
          height,
          mode,
          changeMode,
          sharpness,
          changeSharpness,
          comparing,
          setComparing,
          plan,
          autoPlan,
          aiFailed,
          cinema,
          setCinema,
          unavailable,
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
                {v.height
                  ? v.height >= 2160
                    ? " · 4K"
                    : v.height >= 1440
                      ? " · 2K"
                      : v.height >= 1080
                        ? " · Full HD"
                        : " · " + v.height + "p"
                  : ""}
                {v.prepared ? " · PT" : ""}
              </option>
            ))}
          </select>
        )}
        {detached ? (
          <span>Sessão encerrada nesta aba</span>
        ) : offline ? (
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
                ? `${count} · ${isHost ? "Controle" : "Espectador"}`
                : "Conectando…"}{" "}
              {invite && <Copy />}
              {count > 0 && roundTrip > 0 && (
                <small
                  className="roomLatency"
                  title="Menor tempo de ida e volta das últimas amostras"
                >
                  {roundTrip} ms
                </small>
              )}
            </button>
          )
        )}
      </div>
      {room &&
        !detached &&
        sceneLoading &&
        !waitingForFilm &&
        !error &&
        !converting && (
          <div className="signal" role="status">
            {loading ? "Carregando a cena da sala…" : "Preparando o trecho…"}
          </div>
        )}
      {waitingForFilm && !waitingForFilm.lead && !error && !converting && (
        <div className="signal" role="status">
          Preparando a sala · {waitingForFilm.ready}/{waitingForFilm.total}{" "}
          prontos
        </div>
      )}
      {waitingForFilm && !error && !converting && waitingForFilm.lead > 0 && (
        <div className="signal" role="status">
          Iniciando juntos…
        </div>
      )}
      {detached ? (
        <center>
          {message}
          <button className="primary" onClick={close}>
            Voltar aos filmes
          </button>
        </center>
      ) : converting ? (
        <center>{converting}</center>
      ) : error || (slow && needsMedia) ? (
        <center>
          {error || "A cena está demorando para carregar."}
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
      {pauseCard && (
        <aside className="pauseOverlay" aria-hidden="true">
          <small>
            Pausado
            {duration > 0
              ? ` · ${Math.min(99, Math.round((time / duration) * 100))}% assistido`
              : ""}
          </small>
          <strong>{movie.title}</strong>
          <span>
            {[
              movie.year,
              movie.minutes && `${movie.minutes} min`,
              movie.extra?.director,
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
          {movie.overview && movie.overview !== "Sinopse em processamento." && (
            <p>{movie.overview}</p>
          )}
          {movie.extra?.cast?.length > 0 && (
            <span>Elenco: {movie.extra.cast.slice(0, 3).join(", ")}</span>
          )}
        </aside>
      )}
      {canControl &&
        duration > 180 &&
        isEpisodic &&
        (() => {
          const introRange =
            normalizeIntroRange(extras?.intro) || animeSkip?.op || null;
          const inIntro =
            skippedIntroFor !== movie.id &&
            introRange &&
            time >= introRange[0] &&
            time < introRange[1] - 1;
          if (inIntro) {
            return (
              <button
                type="button"
                className="skipIntroBtn"
                onClick={() => {
                  setSkippedIntroFor(movie.id);
                  seek(introRange[1]);
                }}
              >
                Pular abertura →
              </button>
            );
          }
          if (!next) return null;
          const edStart =
            Array.isArray(animeSkip?.ed) && animeSkip.ed.length === 2
              ? animeSkip.ed[0]
              : duration > 300
                ? duration - 95
                : Infinity;
          if (time < edStart) return null;
          return (
            <button
              type="button"
              className="skipIntroBtn"
              onClick={() => {
                if (room) {
                  send({ kind: "episode", value: next.id });
                } else {
                  advance?.();
                }
              }}
            >
              Próximo episódio →
            </button>
          );
        })()}
      <div className="bar">
        <div className="movieInfo">
          {(message || language) && <small>{message || language}</small>}
        </div>
        <Timeline
          key={source}
          src={endpoint + "/api/play/" + source + "/storyboard.jpg"}
          skipStoryboard={!!movie.isAnime}
          videoRef={ref}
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
            disabled={!canControl || !!waitingForFilm}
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
          <button
            type="button"
            className="timeToggle"
            aria-pressed={remaining}
            title="Clique para alternar entre tempo total e restante"
            onClick={() => toggleRemaining((x) => !x)}
          >
            {clock(time)} /{" "}
            {remaining && duration > 0
              ? "−" + clock(Math.max(0, duration - time))
              : clock(duration)}
          </button>
          {width > 0 &&
            height > 0 &&
            (() => {
              const labelFor = (q) =>
                q >= 2160
                  ? "4K"
                  : q >= 1440
                    ? "2K"
                    : q >= 1080
                      ? "Full HD"
                      : q + "p";
              const nativeLabel =
                height >= 2160 || width >= 3800
                  ? "4K"
                  : height >= 1440 || width >= 2500
                    ? "2K"
                    : height >= 1080 || width >= 1880
                      ? "Full HD"
                      : height >= 720 || width >= 1200
                        ? "720p"
                        : height + "p";
              const activeValue = limit > 0 && limit < height ? limit : 0;
              const choices = [
                { value: 0, label: nativeLabel, sub: `${width} × ${height}` },
                ...[2160, 1440, 1080, 720, 480, 360]
                  .filter((q) => q < height)
                  .map((q) => ({ value: q, label: labelFor(q), sub: q + "p" })),
              ];
              return (
                <div className="qualityMenu" ref={qualityRef}>
                  <button
                    type="button"
                    className="qualityTrigger"
                    aria-haspopup="listbox"
                    aria-expanded={qualityOpen}
                    aria-label="Qualidade do filme"
                    title={`Qualidade (${width} × ${height})`}
                    onClick={() => setQualityOpen((o) => !o)}
                  >
                    {activeValue ? labelFor(activeValue) : nativeLabel}
                  </button>
                  {qualityOpen && (
                    <div
                      className="qualityPopover"
                      role="listbox"
                      aria-label="Escolher qualidade"
                    >
                      {choices.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          role="option"
                          aria-selected={activeValue === opt.value}
                          className={
                            activeValue === opt.value ? "selected" : ""
                          }
                          onClick={() => {
                            setLimit(opt.value);
                            setQualityOpen(false);
                          }}
                        >
                          <span>{opt.label}</span>
                          <small>{opt.sub}</small>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })()}
          {movie.isAnime && audioTracks.length > 0 && (
            <div
              className="animeLangPills"
              role="group"
              aria-label="Idioma do áudio"
            >
              {audioTracks.map((t, i) => (
                <button
                  key={t.index ?? `${t.code}-${i}`}
                  type="button"
                  title={t.title}
                  aria-pressed={activeAudio === t.index}
                  className={activeAudio === t.index ? "active" : ""}
                  onClick={() => selectAudioTrack(t.index)}
                >
                  {t.code}
                </button>
              ))}
            </div>
          )}
          <select
            aria-label="Velocidade"
            disabled={!!room}
            onChange={(e) => {
              if (ref.current) ref.current.playbackRate = +e.target.value;
            }}
            defaultValue={room ? 1 : preferences.speed}
          >
            {speeds.map((n) => (
              <option value={n} key={n}>
                {n}×
              </option>
            ))}
          </select>
          <button
            aria-label={isFullscreen ? "Sair da tela cheia" : "Tela cheia"}
            title={isFullscreen ? "Sair da tela cheia (F)" : "Tela cheia (F)"}
            onClick={full}
          >
            {isFullscreen ? <Minimize /> : <Maximize />}
          </button>
        </div>
      </div>
    </div>
  );
}
