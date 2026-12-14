import React, { useEffect, useRef, useState } from "react";
import { Radio, PanelsTopLeft, ArrowLeft, Play } from "lucide-react";
import { followClock, liveKey, liveSource, playerUrl } from "./live";

let api;
function youtube() {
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
          onClick={() => window.open(location.href, "_blank", "noopener")}
        >
          <PanelsTopLeft size={18} /> Abrir segunda aba
        </button>
      </div>
      {error ? <p role="alert">{error}</p> : children}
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
  const [status, setStatus] = useState("Conectando…");
  const [error, fail] = useState("");
  useEffect(() => {
    if (error) return;
    if (!navigator.locks || !window.BroadcastChannel) {
      fail("Use um navegador atualizado e abra o CineCorp por HTTPS.");
      return;
    }
    const key = "cinecorp-live-" + id;
    const channel = new BroadcastChannel(key);
    const controller = new AbortController();
    const follow = followClock();
    let player,
      release,
      timer,
      leader = false,
      last = 0,
      ready = false;
    function publish() {
      if (!ready || !leader) return;
      const state = player.getPlayerState();
      if (state !== 1 && state !== 2) return;
      channel.postMessage({
        at: Date.now(),
        time: player.getCurrentTime(),
        playing: state === 1,
      });
    }
    channel.onmessage = ({ data }) => {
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
    };
    youtube()
      .then((YT) => {
        if (controller.signal.aborted) return;
        const node = document.createElement("div");
        mount.current.replaceChildren(node);
        player = new YT.Player(node, {
          videoId: id,
          playerVars: { playsinline: 1, origin: location.origin },
          events: {
            onReady() {
              if (controller.signal.aborted) return;
              ready = true;
              player.mute();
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
                if (leader) publish();
                else if (Date.now() - last > 5000)
                  setStatus("Aguardando a aba principal");
              }, 1000);
            },
            onStateChange: publish,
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
      channel.close();
      player?.destroy();
    };
  }, [id, error]);
  return (
    <Stage back={back} status={status} error={error}>
      <div className="liveScreen" ref={mount} />
      <p>
        Controle a reprodução na aba principal. Ative o som em apenas uma aba
        para evitar eco.
      </p>
    </Stage>
  );
}

export default function Lives() {
  const [key, select] = useState(() => location.hash.slice("#live/".length));
  const source = liveSource(key);
  const [error, fail] = useState("");
  function change(next) {
    history.replaceState(null, "", next ? "#live/" + next : "/");
    select(next || "");
    fail("");
  }
  if (source)
    return source.provider === "YouTube" ? (
      <Stream id={source.id} back={() => change(null)} />
    ) : (
      <Channel source={source} back={() => change(null)} />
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
    </main>
  );
}
