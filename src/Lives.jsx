import React, { useEffect, useRef, useState } from "react";
import { Radio, PanelsTopLeft, ArrowLeft, Play } from "lucide-react";
import { followClock, videoId } from "./live";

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
                "A live está indisponível ou não permite reprodução aqui. Tente outro link.",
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
    <main className="liveStage">
      <div className="liveTools">
        <button onClick={back}>
          <ArrowLeft size={18} /> Lives
        </button>
        <span role="status">
          <Radio size={17} />
          {error ? "Live indisponível" : status}
        </span>
        <button
          className="secondary"
          disabled={Boolean(error)}
          onClick={() => window.open(location.href, "_blank", "noopener")}
        >
          <PanelsTopLeft size={18} /> Abrir segunda aba
        </button>
      </div>
      {error ? (
        <p role="alert">{error}</p>
      ) : (
        <div className="liveScreen" ref={mount} />
      )}
      {!error && (
        <p>
          Controle a reprodução na aba principal. Ative o som em apenas uma aba
          para evitar eco.
        </p>
      )}
    </main>
  );
}

export default function Lives() {
  const [id, select] = useState(
    () => location.hash.match(/^#live\/([\w-]{11})$/)?.[1],
  );
  const [error, fail] = useState("");
  function change(next) {
    history.replaceState(null, "", next ? "#live/" + next : "/");
    select(next);
    fail("");
  }
  if (id) return <Stream id={id} back={() => change(null)} />;
  return (
    <main className="liveLanding">
      <div className="liveArt" aria-hidden="true">
        <div />
        <div>
          <Radio strokeWidth={1.35} />
        </div>
      </div>
      <div className="eyebrow">
        <span>///</span> TRANSMISSÃO AO VIVO
      </div>
      <h1>
        Lives em <em>sincronia</em>
      </h1>
      <p>
        Cole o link de uma live do YouTube. Depois, abra a segunda aba neste
        navegador para acompanhar a mesma transmissão.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const next = videoId(e.currentTarget.link.value);
          if (next) change(next);
          else
            fail(
              "Use um link do YouTube com o código do vídeo, como youtube.com/live/…",
            );
        }}
      >
        <input
          name="link"
          aria-label="Link da live do YouTube"
          placeholder="https://www.youtube.com/live/…"
          required
        />
        <button className="primary">
          <Play size={19} fill="currentColor" />
          Abrir live
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      <small>
        Para acompanhar o mesmo instante, escolha uma live que permita voltar no
        vídeo.
      </small>
    </main>
  );
}
