import { useSound } from "./Sound";
import { portrait } from "./settings";
import React, { useEffect, useState, useRef, useMemo } from "react";
import { captions, indexCaptions } from "./captions";
const clock = (t) =>
  new Date(Math.max(0, t || 0) * 1000).toISOString().slice(11, 19);
function buffered(v) {
  if (v)
    for (let i = 0; i < v.buffered.length; i++)
      if (
        v.buffered.start(i) <= v.currentTime &&
        v.currentTime <= v.buffered.end(i)
      )
        return v.buffered.end(i) - v.currentTime;
  return 0;
}
export function Extras({
  movie,
  panel,
  show,
  video,
  picture,
  setPicture,
  language,
  reportIssue,
  identity,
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
  const sound = useSound(video);
  const [countdown, setCountdown] = useState(0);
  useEffect(() => {
    const end = session?.startAt;
    if (!end) {
      setCountdown(0);
      return;
    }
    let timer;
    function step() {
      const seconds = Math.ceil((end - Date.now()) / 1000);
      setCountdown(Math.max(0, seconds));
      if (seconds > 0)
        timer = setTimeout(step, Math.min(250, end - Date.now()));
      else if (host)
        video.current?.play().catch(() => tell("Clique para reproduzir."));
    }
    step();
    return () => clearTimeout(timer);
  }, [session?.startAt, host]);
  const [nickname, nick] = useState("");
  const [timer, sleep] = useState(0),
    [notice, tell] = useState(""),
    [subs, subtitle] = useState([]),
    [delay, offset] = useState(0),
    [choice, choose] = useState(""),
    [count, tick] = useState(null);
  const [captionOff, muteCaptions] = useState(false);
  useEffect(() => {
    function keys(e) {
      if (
        e.key.toLowerCase() === "c" &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !["INPUT", "SELECT", "TEXTAREA"].includes(e.target.nodeName)
      )
        muteCaptions((x) => !x);
    }
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, []);
  const [ready, check] = useState(false);
  useEffect(() => {
    if (!session) check(false);
  }, [!!session]);
  const [stamp, clockNow] = useState(Date.now);
  useEffect(() => {
    const times =
      session?.members
        ?.map((m) => m.reactionUntil)
        .filter((t) => t > Date.now()) || [];
    if (!times.length) return;
    const h = setTimeout(
      () => clockNow(Date.now()),
      Math.min(...times) - Date.now() + 20,
    );
    return () => clearTimeout(h);
  }, [session, stamp]);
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
  const skipped = useRef(false);
  useEffect(() => {
    if (
      !skipped.current &&
      !room &&
      options.skip &&
      extras.intro > time &&
      time > 0 &&
      time < 3 &&
      extras.intro < duration
    ) {
      skipped.current = true;
      seek(extras.intro);
    }
  }, [time, duration, extras.intro, options.skip, room]);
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
      muteCaptions(false);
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
      {countdown > 0 && (
        <div className="signal" role="status">
          Começa em {countdown} s
        </div>
      )}
      {room && session?.members && options.crew !== "off" && (
        <aside
          aria-label="Participantes"
          tabIndex={0}
          className={"crew " + (options.crew === "hover" ? "folded" : "")}
        >
          {session.members.map((m, i) => (
            <span key={i}>
              <i
                role="img"
                aria-label={"Avatar de " + m.name}
                style={portrait(m.avatar)}
              />
              {m.name}
              {i === 0 ? " · Controle" : ""}
              {m.loading ? " · Carregando" : m.ready ? " ✓" : ""}{" "}
              {m.reactionUntil > Math.max(stamp, Date.now()) ? m.reaction : ""}
            </span>
          ))}
        </aside>
      )}
      {!captionOff && cue && (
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
          <div className="utility">
            <button onClick={() => patch(movie.id, { vote: 1 })}>
              {extras.vote === 1 ? "✓ Gostei" : "Gostei"}
            </button>
            <button
              onClick={() => patch(movie.id, { favorite: !extras.favorite })}
            >
              {extras.favorite ? "★ Favorito" : "Favoritar"}
            </button>
            <button
              onClick={() => copy(location.origin + "/?filme=" + movie.id)}
            >
              Compartilhar
            </button>
          </div>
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
            <details>
              <summary>Imagem, áudio e diagnóstico</summary>
              {Object.entries({
                light: "Brilho",
                contrast: "Contraste",
                color: "Saturação",
                zoom: "Zoom",
              }).map(([k, label]) => (
                <label key={k}>
                  {label} · {Math.round(100 * (picture["--" + k] ?? 1))}%
                  <input
                    type="range"
                    min={k === "zoom" ? 1 : 0.5}
                    max="2"
                    step=".05"
                    value={picture["--" + k] ?? 1}
                    onChange={(e) =>
                      setPicture({
                        ...picture,
                        ["--" + k]: Number(e.target.value),
                      })
                    }
                  />
                </label>
              ))}
              <button onClick={() => setPicture({})}>Restaurar imagem</button>
              {sound}
              <label>
                Proporção
                <select
                  value={picture["--fit"] || "contain"}
                  onChange={(e) =>
                    setPicture({ ...picture, "--fit": e.target.value })
                  }
                >
                  <option value="contain">Original</option>
                  <option value="cover">Preencher a tela</option>
                </select>
              </label>
              <small>
                {video.current?.videoWidth} × {video.current?.videoHeight} ·{" "}
                {language} ·{" "}
                {navigator.onLine ? "Navegador online" : "Sem conexão"}
              </small>
              <small>
                Buffer · {Math.floor(buffered(video.current))} s à frente
              </small>
              {video.current?.audioTracks?.length > 1 && (
                <label>
                  Faixa de áudio
                  <select
                    defaultValue={Array.from(
                      video.current.audioTracks,
                    ).findIndex((t) => t.enabled)}
                    onChange={(e) =>
                      Array.from(video.current.audioTracks).forEach(
                        (track, i) => (track.enabled = i === +e.target.value),
                      )
                    }
                  >
                    {Array.from(video.current.audioTracks).map((track, i) => (
                      <option key={i} value={i}>
                        {track.label || track.language || "Faixa " + (i + 1)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <button
                onClick={() =>
                  copy(
                    [
                      movie.title,
                      language,
                      video.current?.videoWidth +
                        "×" +
                        video.current?.videoHeight,
                      clock(time),
                      "erro " + (video.current?.error?.code || "não detectado"),
                    ].join(" · "),
                  )
                }
              >
                Copiar diagnóstico
              </button>
            </details>
            <details>
              <summary>Atalhos do teclado</summary>
              <small>
                K ou espaço · reproduzir ou pausar
                <br />
                J/L ou setas · 10 s, com Shift · 30 s<br />
                0–9 · posição percentual
                <br />M · som, ↑ ↓ · volume
                <br />C · legendas, F · tela cheia, P · janela
                <br />
                Esc · fechar opções ou sair
              </small>
            </details>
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
                <small>
                  {session.locked
                    ? "Novas entradas bloqueadas"
                    : session.public
                      ? "Sala pública · Qualquer pessoa pode entrar por Assistir junto."
                      : "Sala privada · Entrada por convite."}
                </small>
                {host && !session.locked && (
                  <button onClick={() => action("public", !session.public)}>
                    {session.public
                      ? "Tornar sala privada"
                      : "Tornar sala pública"}
                  </button>
                )}
                <form
                  className="utility"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (nickname.trim())
                      action("profile", {
                        name: nickname.trim(),
                        avatar: identity?.avatar ?? 0,
                      });
                  }}
                >
                  <input
                    aria-label="Apelido na sala"
                    maxLength={40}
                    value={nickname}
                    placeholder="Apelido nesta sala"
                    onChange={(e) => nick(e.target.value)}
                  />
                  <button disabled={!nickname.trim()}>Usar apelido</button>
                </form>
                {host && (
                  <details>
                    <summary>Gerenciar sala</summary>
                    <button
                      onClick={() => {
                        if (send({ kind: "countdown", value: !countdown })) {
                          video.current.pause();
                        } else tell("Aguarde um instante.");
                      }}
                    >
                      {countdown
                        ? "Cancelar contagem"
                        : "Começar em 5 segundos"}
                    </button>
                    <button onClick={() => action("shared", !session.shared)}>
                      {session.shared
                        ? "Só anfitrião controla"
                        : "Permitir controle por todos"}
                    </button>
                    {session.members?.slice(1).map((m) => (
                      <div key={m.id} className="utility">
                        <small>{m.name}</small>
                        <button onClick={() => action("transfer", m.id)}>
                          Transferir controle
                        </button>
                        <button
                          onClick={() => {
                            if (confirm("Remover " + m.name + " da sessão?"))
                              action("remove", m.id);
                          }}
                        >
                          Remover
                        </button>
                      </div>
                    ))}
                  </details>
                )}
                {session.shared && <small>Todos podem pausar e avançar.</small>}
                {host &&
                  session.queue
                    .filter(
                      (id) => id !== movie.id && films.some((m) => m.id === id),
                    )
                    .map((id) => (
                      <button
                        key={id}
                        onClick={() => {
                          if (confirm("Trocar o filme para todos?"))
                            action("next", id);
                        }}
                      >
                        Assistir juntos agora · {title(id)}
                      </button>
                    ))}
                <label>
                  Participantes
                  <select
                    value={options.crew || "visible"}
                    onChange={(e) => patch("options", { crew: e.target.value })}
                  >
                    <option value="visible">Mostrar fora da tela cheia</option>
                    <option value="hover">Só ao passar o mouse</option>
                    <option value="off">Ocultar</option>
                  </select>
                </label>
                <small>
                  Em tela cheia, passe o mouse no canto superior esquerdo para
                  revelar os participantes.
                </small>
                {host && (
                  <button onClick={() => action("lock", !session.locked)}>
                    {session.locked
                      ? "Liberar entrada"
                      : "Bloquear novas entradas"}
                  </button>
                )}
                <div className="utility">
                  {["😂", "❤️", "😱", "👏", "🔥"].map((emoji) => (
                    <button
                      key={emoji}
                      onClick={() => action("reaction", emoji)}
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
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
                      copy(
                        location.origin +
                          "/#" +
                          id +
                          "/" +
                          (session.nextRoom || room),
                      )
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
            {reportIssue && (
              <details>
                <summary>Reportar problema</summary>
                <small>
                  O título e o último motivo escolhido ficam disponíveis para a
                  administração enquanto esta aba estiver conectada.
                </small>
                {Object.entries({
                  audio: "Áudio",
                  video: "Imagem",
                  trava: "Travamento",
                  legenda: "Legenda",
                }).map(([k, label]) => (
                  <button
                    key={k}
                    onClick={() =>
                      tell(
                        reportIssue(movie.id, k)
                          ? "Aviso enviado."
                          : "Monitor indisponível.",
                      )
                    }
                  >
                    {label}
                  </button>
                ))}
              </details>
            )}
            {!room && (
              <label>
                <input
                  type="checkbox"
                  checked={!!options.skip}
                  onChange={(e) => patch("options", { skip: e.target.checked })}
                />{" "}
                Pular aberturas marcadas
              </label>
            )}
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
