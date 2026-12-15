import React, { useEffect, useRef, useState } from "react";
import { UsersRound, Copy } from "lucide-react";
import { youtube } from "./Lives";
import { mediaOrigin } from "./settings";
import { animePeer, capturePlayer, stopCapture } from "./animePeer";

export function animeInvite() {
  const match = /^#anime\/([a-f0-9-]{36})\/(tab|[\w-]{11})$/.exec(
    location.hash,
  );
  if (match) return { id: match[1], key: match[2] };
}
export default function AnimeDuo({ active, stage, invite, leave }) {
  const key =
    invite?.key ||
    (active.video ? new URL(active.url).searchParams.get("v") : "tab");
  const tab = key === "tab",
    guest = !!invite;
  const [room, setRoom] = useState(null),
    [status, notify] = useState(""),
    [link, linkTo] = useState(""),
    [confirm, ask] = useState(false),
    [busy, wait] = useState(false);
  const box = useRef(null),
    player = useRef(null),
    session = useRef(null);
  const src = tab
    ? active?.embed
    : "https://www.youtube-nocookie.com/embed/" +
      key +
      "?enablejsapi=1&playsinline=1&autoplay=" +
      (guest ? 0 : 1) +
      "&origin=" +
      encodeURIComponent(location.origin);
  useEffect(() => {
    if (tab || (guest && !room)) return;
    let disposed = false;
    const frame = stage.current;
    youtube()
      .then((YT) => {
        if (disposed) return;
        new YT.Player(frame, {
          events: {
            onReady: (e) => {
              if (!disposed) {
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
    ask(false);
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
      setRoom({ id: invite?.id || crypto.randomUUID(), stream });
    } catch (e) {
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
    const { id, stream } = room;
    const ws = new WebSocket(
      mediaOrigin(location.origin).replace(/^http/, "ws") +
        "/api/anime-room/" +
        id +
        "/" +
        (guest ? "guest" : "host"),
    );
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
      ws.close();
      setRoom(null);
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
    session.current = { sample, ready: () => (guest ? follow() : sample()) };
    notify("Conectando…");
    const timer = !tab && !guest ? setInterval(sample, 1500) : null;
    ws.onmessage = (e) => {
      if (closed) return;
      const m = JSON.parse(e.data);
      if (m.type === "count") {
        paired = m.count === 2;
        if (!guest) linkTo(location.origin + "/#anime/" + id + "/" + key);
        peer?.close();
        peer = null;
        if (!paired) {
          notify("Aguardando a outra pessoa");
          return;
        }
        notify(tab ? "Conectando o player…" : "Em dupla · 2 pessoas");
        if (tab)
          peer = animePeer(
            send,
            stream,
            guest ? stage.current : null,
            (msg) => {
              if (!closed) notify(msg);
            },
          );
        else sample();
      } else if (tab) peer?.receive(m);
      else if (m.type === "clock") {
        last = { ...m, at: performance.now() };
        follow();
      }
    };
    ws.onclose = () =>
      end(
        guest
          ? "Sala encerrada, cheia ou indisponível."
          : "Sala desconectada. Tente novamente.",
      );
    return () => {
      closed = true;
      clearInterval(timer);
      session.current = null;
      stopCapture(stream);
      peer?.close();
      ws.close();
    };
  }, [room]);
  const [copied, copy] = useState(false);
  return (
    <>
      <div className="animeDuo">
        {guest && !room && (
          <p>
            {tab
              ? "Você receberá o vídeo e o áudio do anfitrião por conexão direta."
              : "A reprodução acompanha o YouTube do anfitrião."}
          </p>
        )}
        {!room && !confirm && (
          <button
            className="primary"
            disabled={busy}
            onClick={() => (tab && !guest ? ask(true) : connect())}
          >
            <UsersRound size={17} />
            {guest ? "Entrar na sala" : "Assistir junto"}
          </button>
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
            <button onClick={() => ask(false)}>Cancelar</button>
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
              linkTo("");
              notify("");
              if (guest) leave();
            }}
          >
            {guest ? "Sair da sala" : "Encerrar sala"}
          </button>
        )}
        <span role="status">{status}</span>
      </div>
      <div className="animeSurface" ref={box}>
        {(!guest || room) &&
          (guest && tab ? (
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
