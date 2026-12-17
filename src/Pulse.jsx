import React, { useState, useEffect, useRef } from "react";
export function useViewing(ref, room, patch, privateMode, id, send) {
  const notify = useRef(send);
  notify.current = send;
  useEffect(() => {
    if (privateMode) return;
    const video = ref.current;
    const opened = performance.now();
    let startup,
      viewed = 0,
      qualified = false,
      signalTimer;
    let since = null,
      elapsed = 0;
    const start = () => {
      if (since !== null) return;
      since = performance.now();
      if (!room && !startup) startup = Math.max(1, Math.round(since - opened));
      if (!qualified)
        signalTimer = setTimeout(qualify, Math.max(1, 30000 - viewed));
    };
    function qualify() {
      if (since === null || qualified) return;
      const remaining = 30000 - viewed - (performance.now() - since);
      if (remaining > 0) {
        signalTimer = setTimeout(qualify, remaining);
        return;
      }
      qualified = notify.current?.(id, "qualified", startup);
      if (!qualified) signalTimer = setTimeout(qualify, 15000);
    }
    const stop = () => {
      clearTimeout(signalTimer);
      if (since !== null) {
        const delta = performance.now() - since;
        elapsed += delta;
        viewed += delta;
        since = null;
      }
    };
    const flush = () => {
      const active = since !== null;
      stop();
      if (active) start();
      const seconds = Math.floor(elapsed / 1000);
      if (seconds) {
        patch("metrics", {
          seconds,
          room: !!room,
          day: new Date().toLocaleDateString("sv-SE"),
        });
        elapsed -= seconds * 1000;
      }
    };
    const events = {
      playing: start,
      pause: stop,
      seeking: stop,
      waiting: stop,
      ended: stop,
    };
    for (const [name, fn] of Object.entries(events))
      video.addEventListener(name, fn);
    const timer = setInterval(flush, 30000);
    window.addEventListener("pagehide", flush);
    return () => {
      for (const [name, fn] of Object.entries(events))
        video.removeEventListener(name, fn);
      clearInterval(timer);
      window.removeEventListener("pagehide", flush);
      flush();
      clearTimeout(signalTimer);
    };
  }, [privateMode, id, room]);
}
function RowPrefs({ shelf, patch }) {
  const defaults = [
    "Continuar assistindo",
    "Minha lista",
    "Recomendações",
    "Para você",
    "Em até 90 minutos",
    "Seus gêneros favoritos",
    "Em alta · 7 dias",
    "Em alta no mundo · TMDB",
    "Vencedores do Oscar",
    "Seleção CineCorp",
    "Adicionados recentemente",
    "Top 10 por nota",
    "Histórico",
    "Ação",
    "Animação",
    "Aventura",
    "Drama",
  ];
  const names = [...new Set([...(shelf.custom?.rows || []), ...defaults])],
    hidden = shelf.custom?.hidden || [];
  return (
    <details>
      <summary>Organizar página inicial</summary>
      {names.map((name, i) => (
        <div className="utility" key={name}>
          <label>
            <input
              type="checkbox"
              checked={!hidden.includes(name)}
              onChange={(e) =>
                patch("custom", {
                  hidden: e.target.checked
                    ? hidden.filter((n) => n !== name)
                    : [...hidden, name],
                })
              }
            />
            {name}
          </label>
          <button
            disabled={!i}
            aria-label={"Subir " + name}
            onClick={() => {
              const rows = [...names];
              rows.splice(i, 1);
              rows.splice(i - 1, 0, name);
              patch("custom", { rows });
            }}
          >
            ↑
          </button>
        </div>
      ))}
      <button onClick={() => patch("custom", { rows: [], hidden: [] })}>
        Restaurar ordem e visibilidade
      </button>
    </details>
  );
}
export function Pulse({ shelf, films, patch, open, genres }) {
  const days = Object.entries(shelf.metrics || {}),
    month = new Date().toLocaleDateString("sv-SE").slice(0, 7);
  const time = (list, k) => {
    const total = Math.floor(
      list.reduce((n, [_, row]) => n + (row[k] || 0), 0) / 60,
    );
    return Math.floor(total / 60) + " h " + (total % 60) + " min";
  };
  const recent = films
    .filter((m) => !shelf.custom?.seen?.includes(m.id))
    .slice(0, 12);
  const [message, note] = useState("");
  const favorite = shelf.custom?.genres || [];
  return (
    <section className="studio">
      <h2>Seu CineCorp</h2>
      <h3>Tempo de reprodução neste navegador</h3>
      <small>
        Este mês ·{" "}
        {time(
          days.filter(([day]) => day.startsWith(month)),
          "seconds",
        )}
        <br />
        Em grupo · {time(days, "group")}
        <br />
        Desde o início da medição · {time(days, "seconds")}
      </small>
      <button
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(
              "Meu mês no CineCorp · " +
                time(
                  days.filter(([day]) => day.startsWith(month)),
                  "seconds",
                ) +
                " de cinema",
            );
            note("Resumo copiado.");
          } catch {
            note("Cópia indisponível.");
          }
        }}
      >
        Copiar retrospectiva
      </button>
      <small>{message}</small>
      <label>
        <input
          type="checkbox"
          checked={!!shelf.options?.private}
          onChange={(e) => patch("options", { private: e.target.checked })}
        />{" "}
        Assistir sem salvar posição, histórico ou tempo
      </label>
      <RowPrefs shelf={shelf} patch={patch} />
      <h3>Gêneros favoritos</h3>
      <div className="utility">
        {genres.map((g) => (
          <button
            key={g}
            aria-pressed={favorite.includes(g)}
            onClick={() =>
              patch("custom", {
                genres: favorite.includes(g)
                  ? favorite.filter((x) => x !== g)
                  : [...favorite, g],
              })
            }
          >
            {favorite.includes(g) ? "✓ " : ""}
            {g}
          </button>
        ))}
      </div>
      <h3>
        {shelf.custom?.seen
          ? "Novidades desde a última consulta"
          : "Adicionados recentemente"}
      </h3>
      {recent.map((m) => (
        <button key={m.id} onClick={() => open("info", m)}>
          {m.title}
        </button>
      ))}
      {recent.length ? (
        <button
          onClick={() => patch("custom", { seen: films.map((m) => m.id) })}
        >
          Marcar catálogo como visto
        </button>
      ) : (
        <small>Nenhum filme novo.</small>
      )}
    </section>
  );
}
