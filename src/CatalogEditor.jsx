import React, { useState } from "react";
import "./catalog-editor.css";
export function CatalogEditor({ films, info, request, onChange }) {
  const [id, select] = useState(""),
    [busy, wait] = useState(false),
    [message, note] = useState(""),
    [choices, show] = useState([]),
    [preview, view] = useState(null);
  const list = [...films].sort((a, b) =>
    a.title.localeCompare(b.title, "pt-BR"),
  );
  const film =
    list.find((f) => f.id === id) ||
    list.find((f) => info.pending.some((p) => p.id === f.id)) ||
    list[0];
  if (!film) return null;
  const locked = info.locked.includes(film.id);
  function pick(id) {
    select(id);
    show([]);
    view(null);
    note("");
  }
  async function run(mode, data = {}) {
    if (busy) return;
    wait(true);
    note("Consultando…");
    select(film.id);
    try {
      const result = await request({
        action: "metadata",
        id: film.id,
        mode,
        ...data,
      });
      if (result.error) throw Error(result.error);
      if (result.results) {
        show(result.results);
        view(null);
        note(
          result.results.length
            ? "Selecione a versão correta."
            : "Nenhum resultado. Tente o título original.",
        );
      } else if (result.options) {
        view(result.options);
        note("Confira o ano e a duração antes de salvar.");
      } else if (result.films) {
        onChange(result);
        view(null);
        show([]);
        note(
          mode === "save"
            ? "Ficha salva e bloqueada."
            : mode === "batch"
              ? "Fila consultada. Os próximos lotes são automáticos."
              : "Painel atualizado.",
        );
      } else throw Error();
    } catch (e) {
      note(
        e instanceof TypeError ||
          ["AbortError", "TimeoutError"].includes(e.name)
          ? "Sem conexão. Tente novamente."
          : e.message || "Operação indisponível.",
      );
    } finally {
      wait(false);
    }
  }
  const selected = preview?.movie || film;
  const reason = info.pending.find((x) => x.id === film.id)?.reason;
  return (
    <details className="catalogEdit">
      <summary>Gerenciar catálogo · {info.pending.length} pendências</summary>
      <p>
        {info.source} · {info.count} de {info.daily} consultas hoje ·{" "}
        {films.length} filmes · {films.length - info.pending.length} fichas com
        dados essenciais completos
      </p>
      <small>
        {films.filter((f) => !f.poster).length} sem capa ·{" "}
        {films.filter((f) => !f.extra?.trailer).length} sem trailer ·{" "}
        {info.locked.length} bloqueadas
      </small>
      {info.until > Date.now() && (
        <p>
          {info.reason} · pausado até{" "}
          {new Date(info.until).toLocaleTimeString("pt-BR")}
        </p>
      )}
      <fieldset disabled={busy}>
        <button type="button" onClick={() => run("batch")}>
          Buscar dados pendentes
        </button>
        <details>
          <summary>Revisar pendências</summary>
          {info.pending.map((x) => (
            <button key={x.id} onClick={() => pick(x.id)}>
              {films.find((f) => f.id === x.id)?.title} · {x.reason}
            </button>
          ))}
        </details>
        <details>
          <summary>Possíveis duplicados · {info.duplicates.length}</summary>
          {info.duplicates.map((pair) => (
            <p key={pair.join()}>
              {pair.map((id) => (
                <button key={id} onClick={() => pick(id)}>
                  {films.find((f) => f.id === id)?.title} · {id.slice(-4)}
                </button>
              ))}
            </p>
          ))}
        </details>
        <label>
          Filme no Drive
          <select value={film.id} onChange={(e) => pick(e.target.value)}>
            {list.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title} ({m.year || "sem ano"}) · {m.id.slice(-4)}
              </option>
            ))}
          </select>
        </label>
        <small>
          {film.minutes || "?"} min · {reason || "Dados essenciais completos"}
        </small>
        <button onClick={() => run(locked ? "unlock" : "lock")}>
          {locked ? "Desbloquear ficha" : "Bloquear ficha"}
        </button>
        {!locked && (
          <>
            <button onClick={() => run("retry")}>Reprocessar filme</button>
            <form
              key={film.id}
              onSubmit={(e) => {
                e.preventDefault();
                run("search", {
                  query: new FormData(e.currentTarget).get("query"),
                });
              }}
            >
              <label>
                Pesquisar em {info.source}
                <input
                  name="query"
                  defaultValue={film.title}
                  required
                  maxLength={120}
                />
              </label>
              <button>Pesquisar</button>
            </form>
            {choices.map((c) => (
              <button
                key={c.id}
                onClick={() => run("preview", { choice: c.id })}
              >
                {c.title} · {c.year} · {c.originalTitle}
              </button>
            ))}
            {preview && (
              <p>
                {selected.title} · {selected.year} · {selected.minutes} min
                <br />
                {selected.overview}
              </p>
            )}
            <form
              key={
                film.id + "-" + selected.title + selected.year + preview?.choice
              }
              onSubmit={(e) => {
                e.preventDefault();
                run("save", {
                  replace: !!preview,
                  choice: preview?.choice,
                  ...Object.fromEntries(new FormData(e.currentTarget)),
                });
              }}
            >
              <label>
                Título exibido
                <input
                  name="title"
                  defaultValue={selected.title}
                  maxLength={120}
                  required
                />
              </label>
              {preview && (
                <>
                  {["poster", "backdrop"].map((k) => (
                    <div key={k}>
                      <strong>{k === "poster" ? "Capa" : "Fundo"}</strong>
                      <div className="artChoices">
                        {film[k] && (
                          <label>
                            <input
                              type="radio"
                              name={k}
                              value=""
                              defaultChecked
                            />
                            <img src={film[k]} alt="Arte atual" />
                            <span>Manter atual</span>
                          </label>
                        )}
                        {preview[k + "s"].map((url, i) => (
                          <label key={url}>
                            <input
                              type="radio"
                              name={k}
                              value={url}
                              defaultChecked={!film[k] && i === 0}
                            />
                            <img
                              loading="lazy"
                              alt={"Opção " + (i + 1)}
                              src={url}
                            />
                          </label>
                        ))}
                      </div>
                    </div>
                  ))}
                  {preview.trailers.map((t, i) => (
                    <label key={t.url}>
                      <input
                        type="radio"
                        name="trailer"
                        value={t.url}
                        defaultChecked={i === 0}
                      />
                      <a href={t.url} target="_blank" rel="noreferrer">
                        {t.name} ↗
                      </a>
                    </label>
                  ))}
                </>
              )}
              <label>
                Substituir trailer por link do YouTube
                <input
                  type="url"
                  name="link"
                  placeholder="https://www.youtube.com/watch?v=…"
                />
              </label>
              <button>Salvar e bloquear ficha</button>
              {preview && (
                <button type="button" onClick={() => view(null)}>
                  Cancelar seleção
                </button>
              )}
            </form>
          </>
        )}
      </fieldset>
      <p role="status">{message}</p>
    </details>
  );
}
