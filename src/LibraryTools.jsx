import React, { useRef, useState } from "react";
import { pack, unpack } from "./backup";
import { request } from "./Control";
export function ListChoice({ film, entry, patch, lists }) {
  const [name, set] = useState("");
  function create() {
    const label = name.trim();
    if (!label || lists.length >= 24 || lists.some((l) => l.name === label))
      return;
    patch("custom", { lists: [...lists, { name: label, ids: [film.id] }] });
    set("");
  }
  return (
    <div className="utility">
      <button
        aria-pressed={!!entry.favorite}
        onClick={() => patch(film.id, { favorite: !entry.favorite })}
      >
        {entry.favorite ? "★ Favorito" : "☆ Favoritar"}
      </button>
      <button
        aria-pressed={!!entry.again}
        onClick={() => patch(film.id, { again: !entry.again })}
      >
        {entry.again ? "✓ Reassistir" : "Quero reassistir"}
      </button>
      <details>
        <summary>Adicionar a uma coleção pessoal</summary>
        {lists.map(({ name, ids }, i) => (
          <button
            key={i}
            onClick={() =>
              patch("custom", {
                lists: lists.map((l, j) =>
                  i === j
                    ? {
                        name,
                        ids: ids.includes(film.id)
                          ? ids.filter((id) => id !== film.id)
                          : [...ids, film.id],
                      }
                    : l,
                ),
              })
            }
          >
            {ids.includes(film.id) ? "✓ " : "+ "}
            {name}
          </button>
        ))}
        <input
          aria-label="Nome da coleção"
          placeholder="Nova coleção"
          value={name}
          maxLength={50}
          onChange={(e) => set(e.target.value)}
        />
        <button
          disabled={
            !name.trim() ||
            lists.length >= 24 ||
            lists.some((l) => l.name === name.trim())
          }
          onClick={create}
        >
          Criar e adicionar
        </button>
      </details>
    </div>
  );
}
export function LibraryTools({ shelf, patch, byId, user, open, shared = [] }) {
  const lists = shelf.custom?.lists || [],
    [note, tell] = useState(""),
    [undo, remember] = useState(null),
    drag = useRef(null);
  function save(next) {
    remember(lists);
    patch("custom", { lists: next });
  }
  function replace(i, ids) {
    save(lists.map((l, j) => (i === j ? { ...l, ids } : l)));
  }
  function move(i, a, b) {
    const ids = [...lists[i].ids];
    if (a === b || b < 0 || b >= ids.length) return;
    ids.splice(b, 0, ids.splice(a, 1)[0]);
    replace(i, ids);
  }
  async function run(fn) {
    try {
      tell("");
      await fn();
    } catch (e) {
      tell(e.message || "Não foi possível concluir.");
    }
  }
  function apply(data) {
    if (!data) throw Error("Nenhuma cópia disponível.");
    unpack(data);
    if (
      confirm(
        "Substituir coleções, avaliações, marcações e opções deste navegador? O histórico será mantido.",
      )
    ) {
      patch("restore", data);
      tell("Biblioteca importada.");
    }
  }
  function download(data) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(data)], { type: "application/json" }),
    );
    a.download = "cinecorp.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  }
  return (
    <div className="utility">
      {shared.length > 0 && (
        <details open>
          <summary>Lista compartilhada</summary>
          {shared.map((id) => (
            <button key={id} onClick={() => open("info", byId.get(id))}>
              {byId.get(id).title}
            </button>
          ))}
          <button
            disabled={lists.length >= 24}
            onClick={() =>
              save([
                ...lists,
                { name: "Recebidos " + (lists.length + 1), ids: shared },
              ])
            }
          >
            Salvar coleção
          </button>
          {shared.filter((id) => shelf[id]?.favorite || shelf[id]?.vote === 1)
            .length > 0 && (
            <p>
              Em comum com seus favoritos e curtidos ·{" "}
              {shared
                .filter((id) => shelf[id]?.favorite || shelf[id]?.vote === 1)
                .map((id) => byId.get(id).title)
                .join(", ")}
            </p>
          )}
        </details>
      )}
      <details>
        <summary>Minhas coleções · {lists.length}</summary>
        <small>
          Crie coleções na ficha de cada filme. Arraste os títulos ou use as
          setas para ordenar.
        </small>
        {lists.map(({ name, ids }, i) => (
          <details key={i}>
            <summary>
              {name} · {ids.length}
            </summary>
            {ids.map((id, j) => (
              <div
                className="utility"
                key={id}
                draggable
                onDragStart={() => (drag.current = { i, j })}
                onDragEnd={() => (drag.current = null)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (drag.current?.i === i) move(i, drag.current.j, j);
                }}
              >
                <button
                  disabled={!byId.has(id)}
                  onClick={() => open("info", byId.get(id))}
                >
                  {byId.get(id)?.title || "Indisponível"}
                </button>
                <button
                  aria-label="Mover para cima"
                  disabled={!j}
                  onClick={() => move(i, j, j - 1)}
                >
                  ↑
                </button>
                <button
                  aria-label="Mover para baixo"
                  disabled={j === ids.length - 1}
                  onClick={() => move(i, j, j + 1)}
                >
                  ↓
                </button>
                <button
                  onClick={() =>
                    replace(
                      i,
                      ids.filter((x) => x !== id),
                    )
                  }
                >
                  Remover
                </button>
              </div>
            ))}
            <button
              disabled={!ids.length}
              onClick={() =>
                run(async () => {
                  await navigator.clipboard.writeText(
                    location.origin + "/?lista=" + ids.join(","),
                  );
                  tell("Link copiado. Ele contém apenas os filmes.");
                })
              }
            >
              Compartilhar lista
            </button>
            <button onClick={() => save(lists.filter((l, j) => i !== j))}>
              Remover coleção
            </button>
          </details>
        ))}
        {undo && (
          <button
            onClick={() => {
              patch("custom", { lists: undo });
              remember(null);
            }}
          >
            Desfazer última mudança
          </button>
        )}
      </details>
      <details>
        <summary>Transferir biblioteca</summary>
        <small>
          Inclui coleções pessoais, favoritos, avaliações, cenas e opções.
          Histórico e Minha lista da conta são salvos separadamente.
        </small>
        <button onClick={() => run(() => download(pack(shelf)))}>
          Exportar arquivo
        </button>
        <label>
          Importar arquivo{" "}
          <input
            type="file"
            accept=".json"
            onChange={(e) => {
              const f = e.target.files[0];
              e.target.value = "";
              if (f)
                run(async () => {
                  if (f.size > 150000) throw Error("Arquivo muito grande.");
                  apply(JSON.parse(await f.text()));
                });
            }}
          />
        </label>
        {user && (
          <>
            <button
              onClick={() =>
                run(async () => {
                  if (
                    !confirm(
                      "Substituir a cópia da biblioteca guardada na conta?",
                    )
                  )
                    return;
                  const data = {
                    action: "backup",
                    accountId: user.id,
                    backup: pack(shelf),
                  };
                  if (new Blob([JSON.stringify(data)]).size > 7000)
                    throw Error(
                      "Use a exportação em arquivo para bibliotecas grandes.",
                    );
                  const res = await request(data);
                  if (res.ok) tell("Cópia salva na conta.");
                })
              }
            >
              Salvar cópia na conta
            </button>
            <button
              onClick={() =>
                run(async () =>
                  apply(
                    (await request({ action: "restore", accountId: user.id }))
                      .backup,
                  ),
                )
              }
            >
              Trazer cópia da conta
            </button>
          </>
        )}
      </details>
      <small role="status">{note}</small>
    </div>
  );
}
export function Explore({
  genres,
  filters,
  set,
  filter,
  genre,
  query,
  search,
  shelf,
  patch,
  films,
  open,
}) {
  const favorites = shelf.custom?.searches || [];
  return (
    <div className="utility">
      <details>
        <summary>
          Mais filtros e buscas salvas
          {filters.scope ||
          filters.resolution ||
          filters.second ||
          filters.audio
            ? " •"
            : ""}
        </summary>
        <select
          aria-label="Onde buscar"
          value={filters.scope || ""}
          onChange={(e) => set({ ...filters, scope: e.target.value })}
        >
          <option value="">Título, ano ou gênero</option>
          <option value="ampla">
            Incluir sinopse, elenco, direção e coleção
          </option>
        </select>
        <select
          aria-label="Resolução conhecida"
          value={filters.resolution || ""}
          onChange={(e) => set({ ...filters, resolution: e.target.value })}
        >
          <option value="">Resolução conhecida</option>
          <option value="720">HD ou maior</option>
          <option value="1080">Full HD ou maior</option>
          <option value="2160">4K</option>
        </select>
        <select
          aria-label="Segundo gênero"
          value={filters.second || ""}
          onChange={(e) => set({ ...filters, second: e.target.value })}
        >
          <option value="">Segundo gênero</option>
          {genres
            .filter((g) => g !== genre)
            .map((g) => (
              <option key={g}>{g}</option>
            ))}
        </select>
        <select
          aria-label="Áudio conhecido"
          value={filters.audio || ""}
          onChange={(e) => set({ ...filters, audio: e.target.value })}
        >
          <option value="">Áudio conhecido</option>
          <option value="Português">Português confirmado</option>
        </select>
        <button
          onClick={() =>
            patch("custom", {
              searches: [{ query, genre, filters }, ...favorites].slice(0, 10),
            })
          }
        >
          Salvar busca
        </button>
        {favorites.map((s, i) => (
          <div key={i}>
            <button
              onClick={() => {
                set(s.filters);
                filter(s.genre);
                search(s.query);
              }}
            >
              {[s.query, s.genre, ...Object.values(s.filters)]
                .filter(Boolean)
                .join(" · ") || "Todo o catálogo"}
            </button>
            <button
              onClick={() =>
                patch("custom", {
                  searches: favorites.filter((v, j) => i !== j),
                })
              }
            >
              Excluir busca
            </button>
          </div>
        ))}
      </details>
      <details>
        <summary>Escolha pelo humor</summary>
        {Object.entries({
          "Quero rir": "Comédia",
          Adrenalina: "Ação",
          "Em família": "Família",
          "Quero me emocionar": "Drama",
          "Relembrar a infância": "Animação",
        }).map(([m, g]) => {
          const list = films.filter((f) => f.genres.includes(g));
          return list.length ? (
            <button
              key={g}
              onClick={() =>
                open("info", list[Math.floor(Math.random() * list.length)])
              }
            >
              {m}
            </button>
          ) : null;
        })}
      </details>
    </div>
  );
}
