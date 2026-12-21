import { buffered } from "./filmSync";
import { useSound } from "./Sound";
import { portrait } from "./settings";
import React, { useEffect, useState, useRef } from "react";
import { useSubtitles } from "./useSubtitles";
const clock = (t) =>
  new Date(Math.max(0, t || 0) * 1000).toISOString().slice(11, 19);
export function Extras({
  movie,
  panel,
  show,
  video,
  startTogether,
  pauseRoom,
  picture,
  setPicture,
  language,
  activeAnimePref,
  detached,
  coordinated,
  setCoordinated,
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
  endpoint,
  source,
  width,
  height,
  mode,
  changeMode,
  sharpness = 1,
  changeSharpness,
  comparing = false,
  setComparing,
  plan,
  autoPlan,
  aiFailed,
  cinema,
  setCinema,
  unavailable,
}) {
  const sound = useSound(
    video,
    movie.isAnime,
    extras,
    (changes) => {
      if (!options.private) patch(movie.id, changes);
    },
    source,
  );
  const [tab, setTab] = useState(room ? "room" : "play");
  const activeTab = !(room && session) && tab === "room" ? "play" : tab;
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
      else if (host) startTogether();
    }
    step();
    return () => clearTimeout(timer);
  }, [session?.startAt, host]);
  const [nickname, nick] = useState("");
  const [timer, sleep] = useState(0),
    [notice, tell] = useState(""),
    [choice, choose] = useState(""),
    [count, tick] = useState(null);
  const subtitles = useSubtitles({
    video,
    movie,
    source,
    endpoint,
    detached,
    activeAnimePref,
    language,
    options,
    patch,
    time,
    duration,
    tell,
    inspect: panel && activeTab === "audio",
    openMenu: () => {
      setTab("audio");
      show(true);
    },
  });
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
  const episodic = movie.isSeries || movie.isAnime;
  const auto = !!options.auto;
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
      !auto ||
      document.hidden ||
      document.pictureInPictureElement
    ) {
      tick(null);
      return;
    }
    tick(10);
  }, [ended, room, next?.id, auto]);
  useEffect(() => {
    if (count === null) return;
    if (
      !ended ||
      document.hidden ||
      document.pictureInPictureElement ||
      room ||
      !auto ||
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
  }, [count, ended, room, auto, next?.id]);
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
          className={
            "crew " + (cinema || options.crew === "hover" ? "folded" : "")
          }
        >
          {session.members.map((m, i) => (
            <span key={m.id || i}>
              <i
                role="img"
                aria-label={"Avatar de " + m.name}
                style={portrait(m.avatar)}
              />
              <em
                className={
                  "peerDot " +
                  (m.loading ? "loading" : m.ready ? "ready" : "idle")
                }
                aria-hidden="true"
                title={m.loading ? "Carregando…" : m.ready ? "Pronto" : "Conectado"}
              />
              {m.name}
              {i === 0 && !session.reconnecting ? " · Controle" : ""}
              {m.loading ? " · Carregando" : m.ready ? " · Pronto" : ""}{" "}
              {m.reactionUntil > Math.max(stamp, Date.now()) ? m.reaction : ""}
            </span>
          ))}
        </aside>
      )}
      {subtitles.overlay}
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
          <small>
            {episodic ? "Próximo episódio" : "Próximo filme"}{" "}
            {count !== null && "em " + count + " s"}
          </small>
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
        {subtitles.button}
        <button aria-expanded={panel} onClick={() => show(!panel)}>
          {panel ? "Fechar opções" : room ? "Opções e sessão" : "Opções"}
        </button>
        {panel && (
          <div className="extraBody">
            <div
              className="extraTabs"
              role="tablist"
              aria-label="Seções de opções"
            >
              {[
                ...(room && session ? [["room", "Sala"]] : []),
                ["play", "Reprodução"],
                ["audio", "Áudio"],
                ["image", "Imagem"],
                ["help", "Ajuda"],
              ].map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === id}
                  onClick={() => setTab(id)}
                >
                  {label}
                </button>
              ))}
            </div>
            {activeTab === "image" && (
              <div className="extraSection" role="tabpanel">
                <small>
                  Resolução original:{" "}
                  <b>
                    {width && height ? `${width} × ${height}` : "Carregando…"}
                  </b>
                  {plan?.ai
                    ? ` · IA → ${plan.width} × ${plan.height}`
                    : plan?.upscaled
                      ? ` · Upscale → ${plan.width} × ${plan.height}`
                      : ""}
                </small>
                {!unavailable && changeMode && (
                  <label>
                    Nitidez
                    <select
                      aria-label="Nitidez"
                      value={mode || "auto"}
                      onChange={(e) => changeMode(e.target.value)}
                    >
                      <option value="auto">
                        Auto ·{" "}
                        {autoPlan?.ai ? "IA" : autoPlan ? "Leve" : "Original"}
                      </option>
                      <option value="off">Original</option>
                      <option value="light">Leve (CAS)</option>
                      <option value="strong">Forte (CAS)</option>
                      <option value="upscale1080">Upscale 1080p (CAS)</option>
                      <option value="ai">Upscale IA · 1080p</option>
                    </select>
                  </label>
                )}
                {!unavailable &&
                  width >= 1200 &&
                  height > 0 &&
                  height < 720 && (
                    <small>
                      Fonte 720p widescreen. Use Forte (CAS) ou Upscale 1080p
                      (CAS) para realçar detalhes em tempo real.
                    </small>
                  )}
                {!unavailable &&
                  plan &&
                  !plan.ai &&
                  plan.strength > 0 &&
                  changeSharpness && (
                    <label>
                      <span>
                        Intensidade (CAS) · {Math.round(sharpness * 100)}%
                      </span>
                      <input
                        type="range"
                        aria-label="Intensidade da nitidez"
                        min={0.2}
                        max={1.5}
                        step={0.05}
                        value={sharpness}
                        onChange={(e) =>
                          changeSharpness(Number(e.target.value))
                        }
                      />
                    </label>
                  )}
                {!unavailable &&
                  plan &&
                  (plan.ai || plan.strength > 0) &&
                  setComparing && (
                    <button
                      type="button"
                      aria-pressed={comparing}
                      onPointerDown={() => setComparing(true)}
                      onPointerUp={() => setComparing(false)}
                      onPointerLeave={() => setComparing(false)}
                      onPointerCancel={() => setComparing(false)}
                      onBlur={() => setComparing(false)}
                    >
                      {comparing
                        ? "Mostrando original…"
                        : "Segurar: comparar original"}
                    </button>
                  )}
                {aiFailed &&
                  (mode === "auto" || mode === "ai") &&
                  !unavailable && (
                    <small>IA indisponível neste dispositivo.</small>
                  )}
                {Object.entries({
                  light: "Brilho",
                  contrast: "Contraste",
                  color: "Saturação",
                  zoom: "Zoom",
                }).map(([k, label]) => (
                  <label key={k}>
                    <span>
                      {label} · {Math.round(100 * (picture["--" + k] ?? 1))}%
                    </span>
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
                <button onClick={() => setPicture({})}>Restaurar imagem</button>
              </div>
            )}
            {activeTab === "help" && (
              <div className="extraSection" role="tabpanel">
                <h3>Atalhos do teclado</h3>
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
                <h3>Diagnóstico</h3>
                <small>
                  {video.current?.videoWidth} × {video.current?.videoHeight} ·{" "}
                  {language} ·{" "}
                  {navigator.onLine ? "Navegador online" : "Sem conexão"}
                  <br />
                  Buffer · {Math.floor(buffered(video.current))} s à frente
                </small>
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
                        "erro " +
                          (video.current?.error?.code || "não detectado"),
                      ].join(" · "),
                    )
                  }
                >
                  Copiar diagnóstico
                </button>
                {reportIssue && (
                  <>
                    <h3>Reportar problema</h3>
                    <small>
                      O título e o motivo escolhido ficam disponíveis para a
                      administração enquanto esta aba estiver conectada.
                    </small>
                    <div className="extraRow">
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
                    </div>
                  </>
                )}
              </div>
            )}
            {activeTab === "room" && room && session && (
              <div className="extraSection" role="tabpanel">
                {host && (
                  <label>
                    Pausar juntos se o anfitrião travar
                    <input
                      type="checkbox"
                      checked={coordinated}
                      onChange={(e) => setCoordinated(e.target.checked)}
                    />
                  </label>
                )}
                <h3>“Estou pronto” · {session.ready}</h3>
                <small>
                  {session.locked
                    ? "Novas entradas bloqueadas"
                    : session.public
                      ? "Sala pública · Qualquer pessoa pode entrar por Assistir junto."
                      : "Sala privada · Entrada por convite."}
                </small>
                <div className="extraRow">
                  <button
                    onClick={() => {
                      if (send({ kind: "ready", value: !ready })) check(!ready);
                    }}
                  >
                    {ready ? "Ainda não" : "Estou pronto"}
                  </button>
                  {host && !session.locked && (
                    <button onClick={() => action("public", !session.public)}>
                      {session.public ? "Tornar privada" : "Tornar pública"}
                    </button>
                  )}
                </div>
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
                <div className="utility" role="group" aria-label="Reações">
                  {["😂", "❤️", "😱", "👏", "🔥"].map((emoji) => (
                    <button
                      key={emoji}
                      onClick={() => action("reaction", emoji)}
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
                {host && (
                  <details>
                    <summary>Gerenciar sala</summary>
                    <button
                      onClick={() => {
                        if (send({ kind: "countdown", value: !countdown })) {
                          pauseRoom();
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
                    <button onClick={() => action("lock", !session.locked)}>
                      {session.locked
                        ? "Liberar entrada"
                        : "Bloquear novas entradas"}
                    </button>
                    <button
                      onClick={() => {
                        if (
                          send({
                            kind: "break",
                            value: session.until > now ? 0 : 5,
                          })
                        ) {
                          if (!(session.until > now)) pauseRoom();
                        } else tell("Aguarde um instante e tente novamente.");
                      }}
                    >
                      {session.until > now
                        ? "Encerrar intervalo"
                        : "Intervalo de 5 min"}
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
                {session.until > now && (
                  <small>
                    Intervalo até{" "}
                    {new Date(session.until).toLocaleTimeString("pt-BR")}
                  </small>
                )}
                <h3>Fila e votação</h3>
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
                <div className="extraRow">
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
                </div>
                {host &&
                  session.queue
                    ?.filter(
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
                {lines.map((line) => (
                  <small key={line}>{line}</small>
                ))}
                {session.queue?.map((id, i) => (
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
              </div>
            )}
            {activeTab === "play" && (
              <div className="extraSection" role="tabpanel">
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
                <div className="extraRow">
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
                </div>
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
                      <span>Modo cinema</span>
                      <input
                        type="checkbox"
                        checked={cinema}
                        onChange={(e) => setCinema(e.target.checked)}
                      />
                    </label>
                    <label>
                      <span>
                        {episodic
                          ? "Próximo episódio automático"
                          : "Próximo automático"}
                      </span>
                      <input
                        type="checkbox"
                        checked={!!auto}
                        onChange={(e) =>
                          patch("options", { auto: e.target.checked })
                        }
                      />
                    </label>
                    <label>
                      <span>Pular aberturas marcadas</span>
                      <input
                        type="checkbox"
                        checked={!!options.skip}
                        onChange={(e) =>
                          patch("options", { skip: e.target.checked })
                        }
                      />
                    </label>
                    <details>
                      <summary>Abertura e créditos</summary>
                      <small>
                        Marque a posição atual para usar os atalhos neste
                        navegador.
                      </small>
                      <button onClick={() => patch(movie.id, { intro: time })}>
                        Fim da abertura{" "}
                        {extras.intro ? clock(extras.intro) : ""}
                      </button>
                      <button
                        onClick={() => patch(movie.id, { credits: time })}
                      >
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
              </div>
            )}
            {activeTab === "audio" && (
              <div className="extraSection" role="tabpanel">
                {sound}
                {subtitles.menu}
              </div>
            )}
            <small role="status">{notice}</small>
          </div>
        )}
      </div>
    </>
  );
}
