import React, { useState } from "react";
import { maxList, parseList, webMatches } from "./listParser";
export default function WebList({ items, replace, play }) {
  const [query, set] = useState(""),
    [msg, say] = useState(""),
    [text, input] = useState(""),
    [preview, show] = useState([]);
  function load(raw) {
    try {
      const result = parseList(raw);
      show(result.items);
      say(
        result.items.length +
          " disponíveis · " +
          result.skipped +
          " incompatíveis, repetidos ou acima do limite",
      );
    } catch (e) {
      say(e.message);
      show([]);
    }
  }
  const [sports, filterSports] = useState(false);
  const [team, follow] = useState("");
  const filtered = sports
    ? items.filter((item) =>
        /esport|sport|futebol|basquete|v[oô]lei|campeonato|copa|libertadores|formula 1|fórmula 1/i.test(
          item.group + " " + item.title,
        ),
      )
    : items;
  const visible = webMatches(filtered, query + " " + (sports ? team : "")).sort(
    (a, b) => (a.at || Infinity) - (b.at || Infinity),
  );
  function update(key, patch) {
    replace(
      items.map((item) => (item.key === key ? { ...item, ...patch } : item)),
    );
  }
  return (
    <details className="webShelf" open={items.length > 0 || undefined}>
      <summary>Minha programação · {items.length}</summary>
      <p>
        Importe até 100 links autorizados do YouTube, Twitch e Kick. A lista
        fica nesta aba até recarregar.
      </p>
      <label>
        Arquivo M3U ou TXT
        <input
          type="file"
          accept=".m3u,.m3u8,.txt"
          onChange={async (e) => {
            const file = e.target.files[0];
            if (!file) return;
            e.target.value = "";
            show([]);
            input("");
            if (file.size > maxList) return say("A lista deve ter até 256 KB.");
            try {
              load(await file.text());
            } catch {
              say("Não foi possível ler o arquivo.");
            }
          }}
        />
      </label>
      <label>
        Ou cole um link por linha
        <textarea
          rows="3"
          value={text}
          maxLength={maxList}
          onChange={(e) => {
            input(e.target.value);
            show([]);
            say("");
          }}
        />
      </label>
      <button type="button" disabled={!text.trim()} onClick={() => load(text)}>
        Conferir links
      </button>
      <p role="status">{msg}</p>
      {!!preview.length && (
        <>
          <p>
            {preview
              .slice(0, 3)
              .map((x) => x.title)
              .join(" · ")}
          </p>
          <button
            onClick={() => {
              replace(preview);
              show([]);
              input("");
              set("");
              say("Lista disponível na busca.");
            }}
          >
            {items.length ? "Substituir lista" : "Usar lista"}
          </button>
        </>
      )}
      {!!items.length && (
        <>
          <input
            aria-label="Filtrar programação"
            placeholder="Buscar título, grupo ou plataforma"
            value={query}
            onChange={(e) => set(e.target.value)}
          />
          <button aria-pressed={sports} onClick={() => filterSports(!sports)}>
            Esportes
          </button>
          {sports && (
            <label>
              Meu time
              <input
                value={team}
                onChange={(e) => follow(e.target.value)}
                placeholder="Filtrar pelo nome na lista"
              />
            </label>
          )}
          <button
            onClick={() => {
              replace([]);
              filterSports(false);
              say("");
            }}
          >
            Limpar desta aba
          </button>
          <p>
            Defina o horário local de uma live para receber um aviso no CineCorp
            enquanto esta aba estiver aberta.
          </p>
          {visible.length > 1 && (
            <button
              onClick={() =>
                play(
                  visible[0].key,
                  visible.slice(1, 21).map((v) => v.key),
                )
              }
            >
              Reproduzir em fila · {Math.min(visible.length, 21)}
            </button>
          )}
          <div className="webItems">
            {visible.map((v) => (
              <div key={v.key}>
                <button onClick={() => play(v.key)}>
                  <small>
                    {v.provider} {v.group}
                  </small>
                  {v.title}
                </button>
                <details>
                  <summary>
                    {v.at
                      ? new Date(v.at).toLocaleString("pt-BR")
                      : "Agendar lembrete"}
                  </summary>
                  <label>
                    Horário local
                    <input
                      type="datetime-local"
                      aria-label={"Horário de " + v.title}
                      value={v.date || ""}
                      onChange={(e) => {
                        const date = e.target.value;
                        const at = Date.parse(date);
                        update(v.key, {
                          date,
                          at: at > Date.now() ? at : null,
                          notified: false,
                        });
                      }}
                    />
                  </label>
                  {v.date && !v.at && (
                    <small role="alert">Escolha uma data futura.</small>
                  )}
                  {v.at && (
                    <button
                      onClick={() => update(v.key, { date: "", at: null })}
                    >
                      Cancelar lembrete
                    </button>
                  )}
                </details>
              </div>
            ))}
          </div>
          {!visible.length && <p>Nenhum resultado nesta lista.</p>}
        </>
      )}
    </details>
  );
}
