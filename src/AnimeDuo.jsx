import { retryRoom } from "./retryRoom";
import { bindMedia } from "./animeMedia";
import { fileInvite, otherVideo } from "./otherAnime";
import { episodeSync } from "./episodeSync";
import React, { useEffect, useRef, useState } from "react";
import { UsersRound, Copy } from "lucide-react";
import { youtube } from "./youtube";
import { mediaOrigin } from "./settings";
import { animePeer, capturePlayer, stopCapture } from "./animePeer";

export function animeInvite() {
  const match =
    /^#anime\/([a-f0-9-]{36})\/(tab|[\w-]{11}|episode\/([a-zA-Z0-9_-]{1,300}))$/.exec(
      location.hash,
    );
  const extra =
    /^#anime\/([a-f0-9-]{36})\/((?:file|vimeo|classic)\/[a-z0-9-]+)$/.exec(
      location.hash,
    );
  if (extra && (fileInvite(extra[2]) || otherVideo(extra[2])))
    return { id: extra[1], key: extra[2] };
  if (match) return { id: match[1], key: match[2], slug: match[3] };
}
export default function AnimeDuo({
  active,
  stage,
  invite,
  leave,
  onEpisode,
  openEpisode,
}) {
  const guest = !!invite;
  const [share, chooseShare] = useState(false);
  const [setup, showSetup] = useState(false);
  const [installed, detect] = useState(
    () => document.documentElement.dataset.cinecorpSync === "1",
  );
  useEffect(() => {
    const check = () =>
      detect(document.documentElement.dataset.cinecorpSync === "1");
    check();
    window.addEventListener("cinecorp-installed", check);
    return () => window.removeEventListener("cinecorp-installed", check);
  }, []);
  const blogger = guest ? !!invite.slug || invite.key === "tab" : !active.video;
  const episode = active.episode && new URL(active.url).pathname.split("/")[2];
  const key =
    active.id ||
    invite?.key ||
    (active.video
      ? new URL(active.url).searchParams.get("v")
      : share
        ? "tab"
        : "episode/" + episode);
  const group =
    blogger && key !== "tab" ? "blogger" : active.show?.ids[0] || key;
  const [retry, setRetry] = useState(null);
  const session = useRef(null);
  const episodeRef = useRef(episode);
  useEffect(() => {
    episodeRef.current = episode;
    session.current?.changed?.();
  }, [episode, active.embed]);
  const current = useRef(key);
  useEffect(() => {
    current.current = key;
  }, [key]);
  const tab = key === "tab",
    local = blogger && !tab;

  const [room, setRoom] = useState(null),
    [status, notify] = useState(""),
    [link, linkTo] = useState(""),
    [confirm, ask] = useState(false),
    [busy, wait] = useState(false);
  const box = useRef(null),
    player = useRef(null);
  const src =
    blogger || active.kind
      ? active?.embed
      : "https://www.youtube-nocookie.com/embed/" +
        key +
        "?enablejsapi=1&playsinline=1&autoplay=" +
        (guest ? 0 : 1) +
        "&origin=" +
        encodeURIComponent(location.origin);
  useEffect(() => {
    if (blogger || (guest && !room)) return;
    let disposed = false;
    const frame = stage.current;
    if (active.kind) {
      const unbind = bindMedia(
        frame,
        active.kind,
        (p) => {
          player.current = p;
          session.current?.ready();
        },
        () => session.current?.sample(),
        notify,
      );
      return () => {
        unbind();
        player.current = null;
      };
    }
    youtube()
      .then((YT) => {
        if (disposed) return;
        new YT.Player(frame, {
          events: {
            onReady: (e) => {
              if (!disposed) {
                e.target.setVolume(50);
                e.target.unMute();
                player.current = e.target;
                session.current?.ready();
              }
            },
            onStateChange: () => {
              if (!disposed) session.current?.sample();
            },
            onPlaybackRateChange: () => {
              if (!disposed) session.current?.sample();
            },
            onError: () => {
              if (!disposed)
                notify("O YouTube não conseguiu reproduzir este episódio.");
            },
          },
        });
      })
      .catch(() => {
        if (!disposed) notify("YouTube indisponível. Tente novamente.");
      });
    return () => {
      disposed = true;
      player.current = null;
    };
  }, [key, guest && !!room]);

  async function connect() {
    setRetry(null);
    ask(false);
    copy(false);
    wait(true);
    notify("");
    let stream;
    const element = box.current;
    try {
      if (tab && !guest) stream = await capturePlayer(element);
      if (!element?.isConnected) {
        stopCapture(stream);
        return;
      }
      setRoom({ id: invite?.id || crypto.randomUUID(), stream, key: group });
    } catch (e) {
      chooseShare(false);
      notify(
        e.name === "Error"
          ? e.message
          : "Compartilhamento cancelado. Escolha a aba atual do CineCorp com áudio.",
      );
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    if (!room) return;
    if (room.key !== group) {
      setRoom(null);
      linkTo("");
      notify("O modo de reprodução mudou.");
      return;
    }
    const { id, stream } = room;
    const url =
      mediaOrigin(location.origin).replace(/^http/, "ws") +
      "/api/anime-room/" +
      id +
      "/" +
      (guest ? "guest" : "host");
    const protocol = guest ? [] : ["cinecorp-" + crypto.randomUUID()];
    let ws,
      joined = false;
    let peer,
      paired = false,
      closed = false,
      last = null,
      initial = true;
    const send = (m) => {
      if (!closed && ws.readyState === 1) ws.send(JSON.stringify(m));
    };
    function end(message) {
      if (closed) return;
      closed = true;
      stopCapture(stream);
      peer?.close();
      retry.dispose();
      ws.close(1000);
      setRoom(null);
      chooseShare(false);
      linkTo("");
      notify(message);
    }
    stream
      ?.getTracks()
      .forEach((t) => (t.onended = () => end("Compartilhamento encerrado.")));
    function sample() {
      const p = player.current;
      if (!p || guest || !paired) return;
      const state = p.getPlayerState();
      send({
        type: "clock",
        video: active.show ? current.current : undefined,
        time: p.getCurrentTime(),
        playing: state === 1,
        rate: p.getPlaybackRate(),
      });
    }
    function follow() {
      const p = player.current;
      if (!p || !last || !guest) return;
      const target =
        last.time +
        (last.playing ? ((performance.now() - last.at) * last.rate) / 1000 : 0);
      const state = p.getPlayerState();
      if (p.getPlaybackRate() !== last.rate) p.setPlaybackRate(last.rate);
      if (
        initial ||
        (Math.abs(target - p.getCurrentTime()) > (last.playing ? 1.1 : 0.3) &&
          state !== 3)
      ) {
        p.seekTo(target, true);
        initial = false;
      }
      if (last.playing && state !== 1 && state !== 3) p.playVideo();
      if (!last.playing && state !== 2) p.pauseVideo();
      notify(
        last.playing && state !== 1
          ? "Se necessário, toque em reproduzir."
          : "Você acompanha o anfitrião",
      );
    }

    let requested = episodeRef.current;
    function bindEpisode() {
      if (!local || !paired || closed) return;
      peer?.close();
      peer = null;
      if (guest && requested !== episodeRef.current) return;
      if (!guest) send({ type: "episode", slug: episodeRef.current });
      peer = episodeSync(stage.current, guest, send, notify);
    }
    async function followEpisode(slug) {
      requested = slug;
      setRetry(null);
      peer?.close();
      peer = null;
      notify("Abrindo episódio…");
      const ok = await openEpisode(slug);
      if (closed || requested !== slug) return;
      if (!ok) {
        notify("Não foi possível abrir o episódio. A sala continua conectada.");
        setRetry(() => () => followEpisode(slug));
      } else if (episodeRef.current === slug && !peer) bindEpisode();
    }
    session.current = {
      sample,
      changed: bindEpisode,
      ready: () => (guest ? follow() : sample()),
    };
    notify("Conectando…");
    const timer = !blogger && !guest ? setInterval(sample, 1500) : null;
    function receive(e) {
      if (closed) return;
      const m = JSON.parse(e.data);
      if (m.type === "count") {
        joined = true;
        retry.reset();
        initial = true;
        last = null;
        paired = m.count === 2;
        if (!guest)
          linkTo(location.origin + "/#anime/" + id + "/" + current.current);
        peer?.close();
        peer = null;
        if (!paired) {
          notify("Aguardando a outra pessoa");
          return;
        }
        notify(tab ? "Conectando o player…" : "Em dupla · 2 pessoas");
        if (local) bindEpisode();
        else if (tab)
          peer = animePeer(
            send,
            stream,
            guest ? stage.current : null,
            (msg) => {
              if (!closed) notify(msg);
            },
          );
        else sample();
      } else if (local && guest && m.type === "episode") {
        if (
          typeof m.slug === "string" &&
          /^[a-zA-Z0-9_-]{1,300}$/.test(m.slug) &&
          m.slug !== requested
        )
          followEpisode(m.slug);
      } else if (blogger) peer?.receive(m);
      else if (m.type === "clock") {
        last = { ...m, at: performance.now() };
        if (active.show && m.video && current.current !== m.video) {
          if (active.show.ids.includes(m.video)) {
            initial = true;
            onEpisode(m.video);
          }
          return;
        }
        follow();
      }
    }
    function connect() {
      if (closed) return;
      ws = new WebSocket(url, protocol);
      ws.onmessage = receive;
      ws.onclose = ({ code }) => {
        if (closed) return;
        paired = false;
        last = null;
        peer?.close();
        peer = null;
        if (joined && retry.schedule(code)) {
          notify("Reconectando à sala…");
          return;
        }
        end(
          guest
            ? "Sala encerrada, cheia ou indisponível."
            : "Sala desconectada. Tente novamente.",
        );
      };
    }
    const retry = retryRoom(connect, () => ws);
    connect();
    return () => {
      closed = true;
      clearInterval(timer);
      session.current = null;
      stopCapture(stream);
      peer?.close();
      retry.dispose();
      ws.close(1000);
    };
  }, [room, group]);
  useEffect(() => {
    if (room && !guest && active.show)
      linkTo((previous) =>
        previous
          ? location.origin + "/#anime/" + room.id + "/" + key
          : previous,
      );
  }, [room, guest, key]);
  const [copied, copy] = useState(false);
  return (
    <>
      <div className="animeDuo">
        {guest && !room && (
          <p>
            {tab
              ? "Você receberá o vídeo e o áudio do anfitrião por conexão direta."
              : local
                ? "O episódio abre no seu player. Dê play uma vez para acompanhar o anfitrião."
                : "O player acompanha a reprodução do anfitrião."}
          </p>
        )}
        {!room && !confirm && (
          <button
            className="primary"
            disabled={busy || (guest && local && !installed)}
            onClick={() =>
              local && !installed
                ? showSetup(true)
                : tab && !guest
                  ? ask(true)
                  : connect()
            }
          >
            <UsersRound size={17} />
            {guest ? "Entrar na sala" : "Assistir junto"}
          </button>
        )}

        {local && !room && !guest && !busy && (
          <button
            className="secondary"
            onClick={() => {
              chooseShare(true);
              ask(true);
              showSetup(false);
            }}
          >
            Compartilhar player
          </button>
        )}
        {local && !room && installed && (
          <span>Player próprio · Extensão ativa</span>
        )}
        {local && !room && (setup || guest) && !installed && (
          <div
            className="syncSetup"
            role="region"
            aria-label="Instalar a extensão"
          >
            <strong>Assistir sem compartilhar a aba</strong>
            <p>
              As duas pessoas precisam da extensão CineCorp no computador. Ela
              sincroniza os controles do episódio sem transmitir a tela ou o
              áudio.
            </p>
            <a href="/cinecorp-sync.zip" download>
              Baixar extensão do CineCorp (.zip)
            </a>
            <ol>
              <li>Extraia o ZIP em uma pasta permanente.</li>
              <li>
                No Chrome, Edge ou Brave, abra Extensões → Gerenciar extensões e
                ative o modo do desenvolvedor.
              </li>
              <li>
                Clique em “Carregar sem compactação” e selecione a pasta que
                contém manifest.json.
              </li>
              <li>
                Recarregue esta página e abra o episódio ou o convite novamente.
              </li>
            </ol>
          </div>
        )}
        {confirm && (
          <>
            <p>
              Escolha esta aba do CineCorp e marque o áudio. A pessoa com o
              convite receberá a imagem do player e todo o áudio desta aba.
              Compartilhe apenas com alguém de confiança.
            </p>
            <button className="primary" onClick={connect}>
              Compartilhar player
            </button>
            <button
              onClick={() => {
                ask(false);
                chooseShare(false);
              }}
            >
              Cancelar
            </button>
          </>
        )}
        {link && (
          <button
            className="primary"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(link);
                copy(true);
                setTimeout(() => copy(false), 2500);
              } catch {
                window.prompt("Copie o convite", link);
              }
            }}
          >
            <Copy size={16} />
            {copied ? "Convite copiado" : "Copiar convite"}
          </button>
        )}
        {room && (
          <button
            className="secondary"
            onClick={() => {
              setRoom(null);
              chooseShare(false);
              linkTo("");
              notify("");
              if (guest) leave();
            }}
          >
            {guest ? "Sair da sala" : "Encerrar sala"}
          </button>
        )}
        {room && retry && (
          <button onClick={retry}>Tentar abrir episódio novamente</button>
        )}
        {room && local && (
          <small>
            {guest
              ? "O episódio muda junto com o anfitrião."
              : "Use Próximo episódio ou Episódio anterior sem trocar de sala."}
          </small>
        )}
        <span role="status">{status}</span>
      </div>
      <div className="animeSurface" ref={box}>
        {(!guest || room) &&
          (active.kind === "classic" || active.kind === "file" ? (
            <video
              key={src}
              ref={stage}
              className="animeVideo"
              src={src}
              controls
              playsInline
              preload="metadata"
              autoPlay={!guest}
            />
          ) : guest && tab ? (
            <video
              ref={stage}
              className="animeVideo"
              autoPlay
              playsInline
              controls
            />
          ) : (
            <iframe
              key={src}
              ref={stage}
              title={active.title}
              src={src}
              allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
              allowFullScreen
              sandbox="allow-scripts allow-same-origin allow-presentation"
              referrerPolicy="strict-origin-when-cross-origin"
              className="animeVideo"
            />
          ))}
      </div>
    </>
  );
}
