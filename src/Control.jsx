import { PlaybackHealth } from "./PlaybackHealth";
import { CatalogEditor } from "./CatalogEditor";
import React, { useState, useEffect, useRef } from "react";
import { mediaOrigin } from "./settings";
import { LibraryHealth } from "./CollectionTools";
import { AdminReport } from "./AdminReport";
export function usePresence(enabled, watch, room) {
  const state = useRef(),
    socket = useRef();
  const issue = useRef();
  const [popular, rank] = useState([]);
  const day = useRef("");
  state.current = JSON.stringify({
    watch,
    room: watch ? room : "",
    issue: issue.current,
  });
  useEffect(() => {
    if (!enabled) return;
    let stop = false,
      timer,
      tries = 0;
    function join() {
      if (stop) return;
      const ws = new WebSocket(
        mediaOrigin(location.origin).replace(/^http/, "ws") + "/api/activity",
      );
      socket.current = ws;
      ws.onopen = () => {
        ws.readySince = performance.now();
        ws.send(state.current);
      };
      ws.onmessage = (e) => {
        if (stop || ws !== socket.current) return;
        try {
          const data = JSON.parse(e.data);
          if (data.day) day.current = data.day;
          if (Array.isArray(data.popular)) rank(data.popular);
          if (data.qualified && day.current)
            sessionStorage.setItem(
              "cinecorp.qualified." + data.qualified,
              day.current,
            );
        } catch {}
      };
      ws.onclose = () => {
        if (!stop && tries < 3) timer = setTimeout(join, 5000 * ++tries);
      };
    }
    join();
    return () => {
      stop = true;
      clearTimeout(timer);
      socket.current?.close();
    };
  }, [enabled]);
  useEffect(() => {
    if (socket.current?.readyState === 1) socket.current.send(state.current);
  }, [watch, room]);
  const reportIssue = enabled
    ? (movie, type) => {
        if (socket.current?.readyState !== 1) return false;
        issue.current = { movie, type };
        state.current = JSON.stringify({
          ...JSON.parse(state.current),
          issue: issue.current,
        });
        socket.current.send(state.current);
        return true;
      }
    : null;
  function playbackSignal(movie, event, ms) {
    const ws = socket.current;
    if (!enabled || !watch || ws?.readyState !== 1) return false;
    try {
      if (
        event === "qualified" &&
        day.current &&
        sessionStorage.getItem("cinecorp.qualified." + movie) === day.current
      )
        return true;
    } catch {}
    if (event === "qualified" && performance.now() - ws.readySince < 30000)
      return false;
    ws.send(JSON.stringify({ movie, event, ms }));
    return true;
  }
  return { reportIssue, playbackSignal, popular };
}
export async function request(data, route = "save") {
  const res = await fetch("/api/" + route, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(data?.action === "metadata" ? 30000 : 12000),
  });
  const body = await res.json().catch(() => null);
  if (!body || typeof body !== "object")
    throw Error("Serviço indisponível. Tente novamente.");
  if (!res.ok) throw Error(body.error || "Falha na solicitação.");
  return body;
}
export function Security({ recover, finish }) {
  const [action, choose] = useState(recover ? "recover" : "sessions"),
    [message, note] = useState(""),
    [busy, wait] = useState(false),
    [step, setStep] = useState(1),
    [email, setEmail] = useState(""),
    [code, setCode] = useState("");
  return (
    <form
      className="studio"
      onSubmit={async (e) => {
        e.preventDefault();
        const values = Object.fromEntries(new FormData(e.currentTarget));
        if (recover && step === 1) {
          note("");
          setStep(2);
          return;
        }
        if (recover && values.password !== values.confirmPassword) {
          note("As senhas não coincidem. Digite novamente.");
          return;
        }
        wait(true);
        note("");
        try {
          const payload = recover
            ? { email, code: code.trim(), password: values.password, action }
            : { ...values, action };
          const result = await request(payload, "login");
          if (result.code)
            note("Guarde fora do site. Código de uso único: " + result.code);
          else if (result.sessions)
            note(
              result.sessions
                .map(
                  (s) =>
                    (s.current ? "Atual" : "Outra sessão") +
                    " · expira em " +
                    new Date(s.expires).toLocaleString("pt-BR"),
                )
                .join(" / "),
            );
          else finish();
        } catch (err) {
          note(err.message);
        } finally {
          wait(false);
        }
      }}
    >
      <h2>{recover ? "Recuperar acesso" : "Segurança"}</h2>
      {!recover && (
        <select
          aria-label="Ação de segurança"
          value={action}
          onChange={(e) => {
            choose(e.target.value);
            note("");
          }}
        >
          <option value="sessions">Consultar sessões</option>
          <option value="issue">Gerar novo código de recuperação</option>
          <option value="change">Alterar senha</option>
          <option value="endAll">Encerrar todas as sessões</option>
        </select>
      )}
      {recover ? (
        step === 1 ? (
          <>
            <input
              type="email"
              autoComplete="username"
              name="email"
              placeholder="E-mail da conta"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <input
              name="code"
              autoComplete="off"
              placeholder="Código de recuperação (64 caracteres)"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              required
              pattern="[a-f0-9]{64}"
            />
            <small>
              Para manter o CinePomp gratuito (sem servidor de e-mail pago), o
              envio automático por e-mail não está ativo. Use o código único de
              64 caracteres gerado em <b>Perfil → Segurança e sessões</b>.
            </small>
            <button className="primary" disabled={busy}>
              Continuar
            </button>
          </>
        ) : (
          <>
            <small>
              Conta: <b>{email}</b>
            </small>
            <input
              name="password"
              autoComplete="new-password"
              placeholder="Nova senha (mín. 8 caracteres)"
              type="password"
              minLength={8}
              maxLength={128}
              required
            />
            <input
              name="confirmPassword"
              autoComplete="new-password"
              placeholder="Confirme a nova senha"
              type="password"
              minLength={8}
              maxLength={128}
              required
            />
            <button className="primary" disabled={busy}>
              Salvar nova senha
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() => {
                setStep(1);
                note("");
              }}
            >
              Voltar
            </button>
          </>
        )
      ) : (
        <>
          <input
            type="email"
            autoComplete="username"
            name="email"
            placeholder="E-mail da conta"
            required
          />
          <input
            name="password"
            autoComplete="current-password"
            placeholder="Senha atual"
            type="password"
            minLength={8}
            maxLength={128}
            required
          />
          {action === "change" && (
            <input
              type="password"
              name="next"
              autoComplete="new-password"
              placeholder="Nova senha"
              minLength={8}
              maxLength={128}
              required
            />
          )}
          <small>
            {action === "issue"
              ? "O novo código substitui o anterior. Guarde-o em local seguro."
              : action === "sessions"
                ? "Confirme suas credenciais para consultar as sessões."
                : "As sessões serão encerradas. Entre novamente após confirmar."}
          </small>
          <button className="primary" disabled={busy}>
            Confirmar
          </button>
        </>
      )}
      <output style={{ overflowWrap: "anywhere" }}>{message}</output>
    </form>
  );
}
export function Dashboard({ films, update, health }) {
  const [stats, set] = useState(null),
    [status, note] = useState("");
  const busy = useRef(false),
    previous = useRef(null);
  const [idle, notify] = useState(false),
    [automatic, enable] = useState(false);
  const [changes, log] = useState([]),
    seen = useRef(new Map(films.map((m) => [m.id, m.title])));
  useEffect(() => {
    const next = new Map(films.map((m) => [m.id, m.title]));
    const updates = [];
    for (const [id, title] of next)
      if (!seen.current.has(id)) updates.push("Entrou · " + title);
    for (const [id, title] of seen.current)
      if (!next.has(id)) updates.push("Saiu da listagem · " + title);
    seen.current = next;
    if (updates.length) log((old) => [...updates, ...old].slice(0, 40));
  }, [films]);
  async function check(sync = false) {
    if (busy.current) return;
    busy.current = true;
    note(sync ? "Lendo a pasta de filmes…" : "Consultando…");
    try {
      if (sync) {
        const { report, films: rows } = await request({ action: "syncDrive" });
        if (!report) throw Error();
        if (rows?.length) update(rows);
        set((prev) => ({ ...prev, drive: report }));
        note(report.error || "Catálogo conferido no Drive.");
        return;
      }
      const data = await request({ action: "admin" });
      if (!data.checked) throw Error();
      if (data.watching) notify(false);
      else if (previous.current > 0) notify(true);
      previous.current = data.watching;
      set(data);
      note("Consulta às " + new Date(data.checked).toLocaleTimeString("pt-BR"));
    } catch {
      if (sync) {
        note(
          "A sincronização não foi confirmada. Confira o horário da última leitura.",
        );
        return;
      }
      set(null);
      notify(false);
      previous.current = null;
      note("Atividade desconhecida. Não publique.");
    } finally {
      busy.current = false;
    }
  }
  useEffect(() => {
    check();
  }, []);
  useEffect(() => {
    if (!automatic) return;
    let checks = 0;
    function refresh() {
      if (document.hidden || busy.current) return;
      if (++checks >= 15) enable(false);
      check();
    }
    const t = setInterval(refresh, 60000);
    function onVisibility() {
      if (document.hidden) {
        set(null);
        note("Consulta suspensa.");
        notify(false);
      } else if (automatic) refresh();
    }
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [automatic]);
  return (
    <section className="studio">
      <h2>Administração</h2>
      <small role="status">{status}</small>
      <label>
        <input
          type="checkbox"
          checked={automatic}
          onChange={(e) => enable(e.target.checked)}
        />{" "}
        Atualizar a cada minuto por até 15 consultas
      </label>
      {idle && (
        <p role="alert">
          O último player monitorado saiu. Confirme com os espectadores antes de
          publicar.
        </p>
      )}
      {stats && (
        <>
          <p>
            {stats.online} abas conectadas · {stats.watching} players abertos ·{" "}
            {stats.rooms} salas de filmes observadas
          </p>
          <strong>
            {stats.watching
              ? "Há sessões abertas. Não publique."
              : "Atividade inconclusiva. Confirme a saída de todos antes de publicar."}
          </strong>
        </>
      )}
      <p>
        Contagem aproximada. Abas desconectadas, versões antigas e vídeos
        incorporados podem ficar de fora.
      </p>
      <button onClick={() => check()}>Consultar atividade</button>
      {stats?.drive?.metadata && (
        <CatalogEditor
          films={films}
          info={stats.drive.metadata}
          request={request}
          onChange={(result) => {
            update(result.films);
            set((prev) => ({
              ...prev,
              drive: { ...prev?.drive, metadata: result.metadata },
            }));
          }}
        />
      )}
      <LibraryHealth films={films} health={health} />
      <AdminReport films={films} stats={stats} />
      <PlaybackHealth health={health} />
      {changes.length > 0 && (
        <details>
          <summary>Mudanças desde a abertura do painel</summary>
          {changes.map((line, i) => (
            <small key={i}>{line}</small>
          ))}
        </details>
      )}
      <h3>Avisos das abas conectadas</h3>
      {stats?.reports?.length ? (
        stats.reports.map((r, i) => (
          <small key={i}>
            {films.find((m) => m.id === r.movie)?.title ||
              "Título indisponível"}{" "}
            · {r.type}
          </small>
        ))
      ) : (
        <small>Sem avisos nesta consulta.</small>
      )}
      <h3>Catálogo · {films.length} filmes</h3>
      {stats?.drive ? (
        <>
          <small>
            Google Drive · {stats.drive.scanned || 0} arquivos de vídeo ·{" "}
            {stats.drive.total} títulos
          </small>
          <small>
            Última leitura completa ·{" "}
            {stats.drive.checked
              ? new Date(stats.drive.checked).toLocaleString("pt-BR")
              : "Ainda não concluída"}
          </small>
          {stats.drive.error && <small role="alert">{stats.drive.error}</small>}
          <button onClick={() => check(true)}>Sincronizar Drive agora</button>
          {stats.drive.changes?.map((s, i) => (
            <small key={i}>{s}</small>
          ))}
          <details>
            <summary>
              Pendências e versões ({stats.drive.issues?.length || 0})
            </summary>
            {stats.drive.issues?.map((s, i) => (
              <p key={i}>{s}</p>
            ))}
          </details>
        </>
      ) : null}
      <button
        onClick={async () => {
          try {
            const res = await fetch("/api/catalog", { cache: "no-store" });
            const data = await res.json();
            if (!res.ok || !Array.isArray(data) || !data.length) throw Error();
            update(data);
            note("Catálogo atualizado. Consulte novamente a atividade.");
            set(null);
          } catch {
            note("Catálogo indisponível");
          }
        }}
      >
        Atualizar catálogo
      </button>
    </section>
  );
}
