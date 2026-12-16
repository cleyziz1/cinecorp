import React, { useState, useEffect, useRef } from "react";
import { mediaOrigin } from "./settings";
import { audit } from "./activity";
export function usePresence(enabled, watch, room) {
  const state = useRef(),
    socket = useRef();
  const issue = useRef();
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
      ws.onopen = () => ws.send(state.current);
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
  return enabled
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
}
export async function request(data, route = "save") {
  const res = await fetch("/api/" + route, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(12000),
  });
  const body = await res.json();
  if (!res.ok) throw Error(body.error || "Falha na solicitação.");
  return body;
}
export function Security({ recover, finish }) {
  const [action, choose] = useState(recover ? "recover" : "sessions"),
    [message, note] = useState(""),
    [busy, wait] = useState(false);
  return (
    <form
      className="studio"
      onSubmit={async (e) => {
        e.preventDefault();
        const values = Object.fromEntries(new FormData(e.currentTarget));
        wait(true);
        note("");
        try {
          const result = await request({ ...values, action }, "login");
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
      <input
        type="email"
        autoComplete="username"
        name="email"
        placeholder="E-mail da conta"
        required
      />
      {recover && (
        <input
          name="code"
          autoComplete="off"
          placeholder="Código de recuperação"
          required
          pattern="[a-f0-9]{64}"
        />
      )}
      <input
        name="password"
        autoComplete={recover ? "new-password" : "current-password"}
        placeholder={recover ? "Nova senha" : "Senha atual"}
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
      <output style={{ overflowWrap: "anywhere" }}>{message}</output>
    </form>
  );
}
export function Dashboard({ films, update }) {
  const [stats, set] = useState(null),
    [status, note] = useState("");
  const issues = audit(films);
  async function check() {
    set(null);
    note("Consultando…");
    try {
      const data = await request({ action: "admin" });
      if (!data.checked) throw Error();
      set(data);
      note("Consulta às " + new Date(data.checked).toLocaleTimeString("pt-BR"));
    } catch {
      note("Atividade desconhecida. Não publique.");
    }
  }
  useEffect(() => {
    check();
  }, []);
  return (
    <section className="studio">
      <h2>Administração</h2>
      <small>{status}</small>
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
      <button onClick={check}>Consultar atividade</button>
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
      {issues.map(({ title, missing }, i) => (
        <small key={i}>
          {title} · {missing.join(", ")}
        </small>
      ))}
    </section>
  );
}
