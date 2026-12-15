import React, { useEffect, useState, useRef, useMemo } from "react";
import { captions, indexCaptions } from "./captions";
const clock = (t) =>
  new Date(Math.max(0, t || 0) * 1000).toISOString().slice(11, 19);
export function Extras({
  movie,
  panel,
  show,
  video,
  options,
  extras,
  patch,
  seek,
  room,
  host,
  session,
  send,
  films,
  next,
  advance,
  time,
  duration,
  rate,
  ended,
}) {
  const [timer, sleep] = useState(0),
    [notice, tell] = useState(""),
    [subs, subtitle] = useState([]),
    [delay, offset] = useState(0),
    [choice, choose] = useState(""),
    [count, tick] = useState(null);
  const [ready, check] = useState(false);
  useEffect(() => {
    if (!session) check(false);
  }, [!!session]);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!session?.until) return;
    setNow(Date.now());
    const timer = setTimeout(
      () => setNow(Date.now()),
      Math.max(0, session.until - Date.now()) + 10,
    );
    return () => clearTimeout(timer);
  }, [session?.until]);
  const active = useRef(advance);
  active.current = advance;
  useEffect(() => {
    if (room || !timer) return;
    const handle = setTimeout(() => {
      video.current?.pause();
      sleep(0);
      tick(null);
      tell("Temporizador encerrado.");
    }, timer * 60000);
    return () => clearTimeout(handle);
  }, [timer, room]);
  useEffect(() => {
    if (
      !ended ||
      room ||
      !next ||
      !options.auto ||
      document.hidden ||
      document.pictureInPictureElement
    ) {
      tick(null);
      return;
    }
    tick(10);
  }, [ended, room, next?.id, options.auto]);
  useEffect(() => {
    if (count === null) return;
    if (
      !ended ||
      document.hidden ||
      document.pictureInPictureElement ||
      room ||
      !options.auto ||
      !next
    ) {
      tick(null);
      return;
    }
    if (count === 0) {
      active.current();
      return;
    }
    const cancel = () => tick(null);
    const element = video.current;
    document.addEventListener("visibilitychange", cancel);
    element?.addEventListener("enterpictureinpicture", cancel);
    const handle = setTimeout(() => tick(count - 1), 1000);
    return () => {
      clearTimeout(handle);
      document.removeEventListener("visibilitychange", cancel);
      element?.removeEventListener("enterpictureinpicture", cancel);
    };
  }, [count, ended, room, options.auto, next?.id]);
  const captionAt = useMemo(() => indexCaptions(subs), [subs]);
  const cue = captionAt(time - Math.max(-60, Math.min(60, Number(delay) || 0)));
  const canSkip = !room && extras.intro > time && extras.intro < duration;
  const credits =
    !room && extras.credits > 0 && time >= extras.credits && time < duration;
  const title = (id) =>
    films.find((m) => m.id === id)?.title || "Título indisponível";
  const lines =
    session?.votes.map(([id, n]) => title(id) + " · " + n + " voto(s)") || [];
  const scores = session?.scores || [];
  const average = scores.length
    ? (scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1) + "/5"
    : "";
  async function loadText(e) {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 2e6) return tell("Escolha uma legenda de até 2 MB.");
    try {
      const parsed = captions(await file.text());
      subtitle(parsed);
      offset(0);
      tell(
        parsed.length ? file.name : "Nenhuma legenda compatível encontrada.",
      );
    } catch {
      tell("Não foi possível ler a legenda.");
    }
  }
  async function pip() {
    try {
      if (document.pictureInPictureElement)
        await document.exitPictureInPicture();
      else await video.current.requestPictureInPicture();
    } catch {
      tell("Janela flutuante indisponível.");
    }
  }
  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      tell("Copiado.");
    } catch {
      tell("Cópia indisponível.");
    }
  }
  function action(kind, value) {
    if (send({ kind, value })) tell("Enviado para a sala.");
    else tell("Aguarde a conexão ou tente novamente em um instante.");
  }
  return (
    <>
      {cue && (
        <div
          className="subtitleLine"
          style={{
            fontSize: (options.font || 28) + "px",
            color: options.color || "white",
          }}
        >
          <span>{cue.text}</span>
        </div>
      )}
      {!ended && (canSkip || credits) && (
        <button
          className="skipFilm secondary"
          onClick={() => seek(canSkip ? extras.intro : duration)}
        >
          {canSkip ? "Pular abertura" : "Pular créditos"}
        </button>
      )}
      {ended && !room && next && (
        <div className="upNext">
          <small>Próximo filme {count !== null && "em " + count + " s"}</small>
          <strong>{next.title}</strong>
          <button className="primary" onClick={advance}>
            Assistir agora
          </button>
          {count !== null && (
            <button onClick={() => tick(null)}>Cancelar</button>
          )}
        </div>
      )}
      <div className={"extraPanel" + (panel ? " expanded" : "")}>
        <button aria-expanded={panel} onClick={() => show(!panel)}>
          {panel ? "Fechar opções" : room ? "Opções e sessão" : "Opções"}
        </button>
        {panel && (
          <div className="extraBody">
            {duration > 0 && Number.isFinite(duration) && (
              <small>
                Faltam {clock(duration - time)} · Termina às{" "}
                {new Date(
                  Date.now() + ((duration - time) * 1000) / (rate || 1),
                ).toLocaleTimeString("pt-BR", {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </small>
            )}
            {room && session && (
              <>
                <h3>Sessão · {session.ready} prontos</h3>
                <select
                  aria-label="Filme para a sala"
                  value={choice}
                  onChange={(e) => choose(e.target.value)}
                >
                  <option value="">Escolha um filme</option>
                  {films
                    .filter((m) => m.id !== movie.id)
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.title}
                      </option>
                    ))}
                </select>
                <button
                  disabled={!choice}
                  onClick={() => action("vote", choice)}
                >
                  Votar
                </button>
                <button
                  disabled={!choice}
                  onClick={() => action("suggestion", choice)}
                >
                  Sugerir para a fila
                </button>
                <button
                  onClick={() => {
                    if (send({ kind: "ready", value: !ready })) check(!ready);
                  }}
                >
                  {ready ? "Ainda não" : "Estou pronto"}
                </button>
                {lines.map((line) => (
                  <small key={line}>{line}</small>
                ))}
                {session.queue.map((id, i) => (
                  <button
                    key={id}
                    onClick={() =>
                      copy(location.origin + "/#" + id + "/" + room)
                    }
                  >
                    {i + 1}. {title(id)} · Copiar convite
                  </button>
                ))}
                {host && (
                  <button
                    onClick={() => {
                      if (
                        send({
                          kind: "break",
                          value: session.until > now ? 0 : 5,
                        })
                      ) {
                        if (!(session.until > now)) video.current.pause();
                      } else tell("Aguarde um instante e tente novamente.");
                    }}
                  >
                    {session.until > now
                      ? "Encerrar intervalo"
                      : "Intervalo de 5 min"}
                  </button>
                )}
                {session.until > now && (
                  <small>
                    Intervalo até{" "}
                    {new Date(session.until).toLocaleTimeString("pt-BR")}
                  </small>
                )}
                <label>
                  Avaliar {average}
                  <select
                    defaultValue=""
                    onChange={(e) => action("score", +e.target.value)}
                  >
                    <option value="" disabled>
                      Nota
                    </option>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <option key={n}>{n}</option>
                    ))}
                  </select>
                </label>
                <button
                  onClick={() =>
                    copy(
                      [
                        movie.title,
                        average,
                        ...lines,
                        ...session.queue.map(title),
                      ].join("\n"),
                    )
                  }
                >
                  Copiar resumo
                </button>
              </>
            )}
            <h3>Reprodução</h3>
            {document.pictureInPictureEnabled && (
              <button onClick={pip}>Janela flutuante</button>
            )}
            <button onClick={() => patch(movie.id, { bookmark: time })}>
              Salvar cena
            </button>
            {host && extras.bookmark != null && (
              <button onClick={() => seek(extras.bookmark)}>
                Ir para {clock(extras.bookmark)}
              </button>
            )}
            {!room && (
              <>
                <label>
                  Pausar em
                  <select
                    value={timer}
                    onChange={(e) => sleep(+e.target.value)}
                  >
                    <option value="0">Desligado</option>
                    {[15, 30, 45, 60, 90].map((n) => (
                      <option key={n} value={n}>
                        {n} min
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={!!options.auto}
                    onChange={(e) =>
                      patch("options", { auto: e.target.checked })
                    }
                  />
                  Próximo automático
                </label>
                <details>
                  <summary>Abertura e créditos</summary>
                  <small>
                    Marque a posição atual para usar os atalhos neste navegador.
                  </small>
                  <button onClick={() => patch(movie.id, { intro: time })}>
                    Fim da abertura {extras.intro ? clock(extras.intro) : ""}
                  </button>
                  <button onClick={() => patch(movie.id, { credits: time })}>
                    Início dos créditos{" "}
                    {extras.credits ? clock(extras.credits) : ""}
                  </button>
                  <button
                    onClick={() =>
                      patch(movie.id, { intro: null, credits: null })
                    }
                  >
                    Apagar marcas
                  </button>
                </details>
              </>
            )}
            <h3>Legendas locais</h3>
            <input
              aria-label="Legenda SRT ou VTT"
              type="file"
              accept=".vtt,.srt"
              onChange={loadText}
            />
            {subs.length > 0 && (
              <>
                <label>
                  Atraso em segundos
                  <input
                    type="number"
                    min="-60"
                    max="60"
                    step=".25"
                    value={delay}
                    onChange={(e) => offset(e.target.value)}
                  />
                </label>
                <label>
                  Tamanho
                  <select
                    value={options.font || 28}
                    onChange={(e) =>
                      patch("options", { font: +e.target.value })
                    }
                  >
                    {[20, 24, 28, 32, 40, 48].map((n) => (
                      <option key={n}>{n}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Cor
                  <select
                    value={options.color || "white"}
                    onChange={(e) =>
                      patch("options", { color: e.target.value })
                    }
                  >
                    <option value="white">Branco</option>
                    <option value="yellow">Amarelo</option>
                    <option value="cyan">Azul-claro</option>
                  </select>
                </label>
                <button onClick={() => subtitle([])}>Desativar legendas</button>
              </>
            )}
            <small role="status">{notice}</small>
          </div>
        )}
      </div>
    </>
  );
}
