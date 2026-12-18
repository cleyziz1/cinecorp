import React, { useEffect, useRef, useState } from "react";
import { Session, Queue, Lobby, useLiveRoom } from "./LiveQueue";
import { Radio, PanelsTopLeft, ArrowLeft, Play } from "lucide-react";
import { followClock, liveKey, liveSource, playerUrl } from "./live";
import WebList from "./WebList";
let api;
export function youtube() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!api)
    api = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      const timeout = setTimeout(failed, 15000);
      function failed() {
        clearTimeout(timeout);
        api = null;
        script.remove();
        reject(new Error("YouTube indisponível"));
      }
      window.onYouTubeIframeAPIReady = () => {
        clearTimeout(timeout);
        resolve(window.YT);
      };
      script.src = "https://www.youtube.com/iframe_api";
      script.onerror = failed;
      document.head.append(script);
    });
  return api;
}

function Stage({ back, status, error, children }) {
  const { room } = React.useContext(Session);
  return (
    <main className="liveStage">
      <div className="liveTools">
        <button onClick={back}>
          <ArrowLeft size={18} /> Lives
        </button>
        <span role="status">
          <Radio size={17} />
          {error ? "Vídeo indisponível" : status}
        </span>
        <button
          className="secondary"
          disabled={Boolean(error)}
          onClick={() =>
            window.open(
              room.role === "lobby" ? location.href : "/#live/",
              "_blank",
              "noopener",
            )
          }
        >
          <PanelsTopLeft size={18} />{" "}
          {room.role === "lobby"
            ? "Abrir segunda aba"
            : "Ver sala em outra aba"}
        </button>
      </div>
      <div className="stageGrid">
        <div className="stageMedia">
          {error ? <p role="alert">{error}</p> : children}
        </div>
        <Queue />
      </div>
    </main>
  );
}

function Channel({ source, back }) {
  const { provider, channel, video } = source;
  const twitch = provider === "Twitch";
  const original = twitch
    ? "https://www.twitch.tv/" + (video ? "videos/" + video : channel)
    : "https://kick.com/" + channel;
  const [narrow, resize] = useState(() => window.innerWidth < 400);
  useEffect(() => {
    const media = window.matchMedia("(max-width: 399px)");
    const update = () => resize(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  const title = provider + " · " + (channel || "Vídeo " + video);
  return (
    <Stage back={back} status={title}>
      {twitch && narrow ? (
        <p>Gire o celular para assistir aqui ou abra o vídeo na Twitch.</p>
      ) : (
        <div className={twitch ? "liveScreen twitchScreen" : "liveScreen"}>
          <iframe
            title={title}
            src={playerUrl(source, location.hostname)}
            allow="autoplay; fullscreen; picture-in-picture"
            allowFullScreen
          />
        </div>
      )}
      <p>
        Cada aba tem controles próprios. A sincronia automática está disponível
        no YouTube.
      </p>
      <a
        className="providerLink"
        href={original}
        target="_blank"
        rel="noopener noreferrer"
      >
        Abrir {twitch ? "na Twitch" : "no Kick"} ↗
      </a>
    </Stage>
  );
}

function Stream({ id, back }) {
  const mount = useRef(null);
  const session = React.useContext(Session);
  const guest = session.room.role === "guest";
  const latest = useRef(session);
  latest.current = session;
  const { clock } = session;
  const [blocked, setBlocked] = useState(false);
  const start = useRef(null);
  const [status, setStatus] = useState("Conectando…");
  const [error, fail] = useState("");
  useEffect(() => {
    if (error) return;
    if (!guest && (!navigator.locks || !window.BroadcastChannel)) {
      fail("Use um navegador atualizado e abra o CineCorp por HTTPS.");
      return;
    }
    const key = "cinecorp-live-" + id;
    const channel = guest ? null : new BroadcastChannel(key);
    const controller = new AbortController();
    const follow = followClock();
    let player,
      release,
      timer,
      leader = false,
      last = 0,
      ready = false;
    function publish() {
      if (!ready || guest) return;
      const state = player.getPlayerState();
      if (state !== 1 && state !== 2) return;
      const sample = { time: player.getCurrentTime(), playing: state === 1 };
      if (leader) channel.postMessage({ ...sample, at: Date.now() });
      const { room, send } = latest.current;
      if (room.role === "host" && room.count > 1)
        send({ type: "clock", key: id, ...sample });
    }
    function receive(data) {
      if (!ready) return;
      if (leader) {
        if (data === "hello") publish();
        return;
      }
      if (
        !data ||
        typeof data.playing !== "boolean" ||
        !Number.isFinite(data.at) ||
        !Number.isFinite(data.time) ||
        data.at > Date.now() ||
        data.at <= last ||
        Date.now() - data.at > 3000
      )
        return;
      last = data.at;
      const state = player.getPlayerState();
      if (!data.playing && state === 1) player.pauseVideo();
      if (data.playing && state !== 1 && state !== 3) {
        player.playVideo();
        setStatus("Se necessário, toque em reproduzir");
        return;
      }
      setStatus(follow(player, data, Date.now()));
    }
    if (channel)
      channel.onmessage = ({ data }) => {
        if (data?.type === "next") {
          // A aba privada acompanha a troca sem poder redirecionar uma sala pública.
          if (
            !leader &&
            latest.current.room.role === "lobby" &&
            typeof data.key === "string" &&
            liveSource(data.key)
          )
            latest.current.change(data.key);
          return;
        }
        receive(data);
      };
    clock.current.next = (key) => {
      if (leader) channel.postMessage({ type: "next", key });
    };
    clock.current.publish = publish;
    clock.current.receive = (data) => {
      if (guest && data.key === id) receive(data);
    };
    youtube()
      .then((YT) => {
        if (controller.signal.aborted) return;
        const node = document.createElement("div");
        mount.current.replaceChildren(node);
        player = new YT.Player(node, {
          videoId: id,
          playerVars: {
            playsinline: 1,
            origin: location.origin,
            disablekb: guest ? 1 : 0,
          },
          events: {
            onReady() {
              if (controller.signal.aborted) return;
              ready = true;
              player.setVolume(50);
              player.unMute();
              if (guest) {
                setStatus("Acompanhando a sala");
                const sample = clock.current.sample;
                if (sample?.key === id) {
                  const elapsed = sample.playing
                    ? Math.max(0, Date.now() - sample.at) / 1000
                    : 0;
                  if (sample.time > 0)
                    player.seekTo(sample.time + elapsed, true);
                  if (!sample.playing) player.pauseVideo();
                  else player.playVideo();
                } else player.playVideo();
                return;
              }
              player.playVideo();
              setStatus("Aguardando a primeira aba");
              channel.postMessage("hello");
              navigator.locks
                .request(key, { signal: controller.signal }, async () => {
                  if (controller.signal.aborted) return;
                  leader = true;
                  setStatus("Aba principal");
                  publish();
                  await new Promise((resolve) => {
                    release = resolve;
                  });
                })
                .catch(() => {
                  if (!controller.signal.aborted)
                    fail("Não foi possível conectar as abas.");
                });
              timer = setInterval(() => {
                if (leader || latest.current.room.role === "host") publish();
                else if (Date.now() - last > 5000)
                  setStatus("Aguardando a aba principal");
              }, 1000);
            },
            onAutoplayBlocked() {
              if (controller.signal.aborted) return;
              start.current = () => {
                player.unMute();
                player.playVideo();
              };
              setBlocked(true);
            },
            onStateChange: ({ data } = {}) => {
              if (data === 1) setBlocked(false);
              if (!ready || guest) return;
              const { room, items, play } = latest.current;
              if (
                data === 0 &&
                (leader || room.role === "host") &&
                items.length
              )
                play(0);
              else publish();
            },
            onError: () =>
              fail(
                "O vídeo está indisponível ou não permite reprodução aqui. Tente outro link.",
              ),
          },
        });
      })
      .catch(() =>
        fail("Não foi possível carregar o YouTube. Volte e tente novamente."),
      );
    return () => {
      ready = false;
      clearInterval(timer);
      controller.abort();
      release?.();
      clock.current.next = null;
      clock.current.publish = null;
      clock.current.receive = null;
      channel?.close();
      player?.destroy();
    };
  }, [id, error, guest, clock]);
  return (
    <Stage back={back} status={status} error={error}>
      <div className="liveScreen" ref={mount} />
      {blocked && (
        <button className="primary" onClick={() => start.current?.()}>
          Reproduzir com som
        </button>
      )}
      <p>
        {guest
          ? "O anfitrião controla a reprodução. Ajuste o volume no seu player."
          : "Controle a reprodução na aba principal. Se houver eco, silencie a segunda aba."}
      </p>
    </Stage>
  );
}

export default function Lives({ webItems = [], replaceWeb, initialKey }) {
  const [key, select] = useState(
    () => initialKey || location.hash.slice("#live/".length),
  );
  const [error, fail] = useState("");
  const [queue, setQueue] = useState([]);
  const publicSession = useLiveRoom((next, list) => {
    select(next);
    setQueue(list);
    history.replaceState(null, "", "#live/" + next);
  });
  const { room, send, notify, notice } = publicSession;
  const guest = room.role === "guest";
  const current = guest ? room.key : key;
  const source = liveSource(current);
  const items = guest ? room.queue : queue;
  function change(next, list = []) {
    if (guest || (!next && room.role === "host")) send({ type: "leave" });
    if (guest) return;
    if (next && room.role === "host")
      send({ type: "update", key: next, queue: list });
    history.replaceState(null, "", next ? "#live/" + next : "/");
    select(next || "");
    setQueue(list);
    fail("");
    notify("");
  }
  function update(list) {
    if (guest) return;
    setQueue(list);
    if (room.role === "host") send({ type: "update", key, queue: list });
  }
  function play(i) {
    if (!guest && items[i]) {
      publicSession.clock.current.next?.(items[i]);
      change(
        items[i],
        items.filter((_, n) => n !== i),
      );
    }
  }
  if (source)
    return (
      <Session.Provider
        value={{ ...publicSession, current, items, update, play, change }}
      >
        {source.provider === "YouTube" ? (
          <Stream key={current} id={source.id} back={() => change(null)} />
        ) : (
          <Channel key={current} source={source} back={() => change(null)} />
        )}
      </Session.Provider>
    );
  return (
    <main className="liveLanding">
      <div className="liveArt" aria-hidden="true">
        <div />
        <div>
          <Radio strokeWidth={1.35} />
        </div>
      </div>
      <div className="eyebrow">
        <span>///</span> YOUTUBE · TWITCH · KICK
      </div>
      <h1>
        Lives e <em>vídeos</em>
      </h1>
      <Lobby room={room} send={send} />
      {notice && <p role="status">{notice}</p>}
      <p>
        Cole o link de uma live do YouTube, Twitch ou Kick. Você também pode
        assistir a vídeos gravados do YouTube e da Twitch.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const next = liveKey(e.currentTarget.link.value);
          if (next) change(next);
          else
            fail(
              "Use um link HTTPS de vídeo do YouTube, de canal ou vídeo da Twitch ou de canal do Kick.",
            );
        }}
      >
        <input
          name="link"
          aria-label="Link da live ou do vídeo"
          placeholder="Cole o link aqui"
          required
        />
        <button className="primary">
          <Play size={19} fill="currentColor" />
          Assistir
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      <small>
        No YouTube, abra uma segunda aba para assistir em sincronia. Lives
        precisam permitir retrocesso.
      </small>
      {!room.role || !["host", "guest"].includes(room.role) ? (
        <WebList items={webItems} replace={replaceWeb} play={change} />
      ) : null}
    </main>
  );
}
