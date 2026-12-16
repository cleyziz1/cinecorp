import { restore } from "./backup";
import React, { useState, useEffect, useRef } from "react";
import { collection, readShelf, shelfKey } from "./library";
export function useShelf(user) {
  const key = shelfKey(user);
  const [snapshot, set] = useState(() => ({
    key,
    records: key ? readShelf(key) : {},
  }));
  const [warning, warn] = useState("");
  const active = useRef(snapshot);
  if (active.current.key !== key)
    active.current = { key, records: key ? readShelf(key) : {} };
  useEffect(() => {
    function storage(e) {
      if (e.key === key && key) {
        active.current = { key, records: readShelf(key) };
        set(active.current);
      }
    }
    window.addEventListener("storage", storage);
    return () => window.removeEventListener("storage", storage);
  }, [key]);
  function patch(id, changes) {
    if (active.current.key !== key) return;
    const records = active.current.records;
    const item = { ...records[id], ...changes };
    if (id === "metrics") {
      const { day, seconds, room } = changes;
      delete item.day;
      delete item.seconds;
      delete item.room;
      const old = records[id]?.[day];
      item[day] = {
        seconds: (old?.seconds || 0) + seconds,
        group: (old?.group || 0) + (room ? seconds : 0),
      };
    }
    for (const k of Object.keys(item))
      if (item[k] === undefined) delete item[k];
    const updated =
      id === "restore" ? restore(records, changes) : { ...records, [id]: item };
    active.current = { key, records: updated };
    set(active.current);
    if (key)
      try {
        localStorage.setItem(key, JSON.stringify(updated));
      } catch {
        warn("Armazenamento indisponível. Preferências apenas nesta aba.");
      }
  }
  return [active.current.records, patch, warning];
}
export function Filters({ value, set, films, reset }) {
  const choices = [
    [
      "mode",
      "Biblioteca",
      [
        ["history", "Histórico"],
        ["resume", "Continuar assistindo"],
        ["liked", "Gostei"],
        ["favorite", "Favoritos"],
        ["again", "Reassistir"],
        ["done", "Assistidos"],
        ["fresh", "Ainda não vi"],
      ],
    ],
    [
      "sort",
      "Ordenar por",
      [
        ["alpha", "Título A–Z"],
        ["rating", "Melhores notas"],
        ["year", "Mais recentes"],
        ["short", "Mais curtos"],
      ],
    ],
    [
      "limit",
      "Duração",
      [
        [90, "Até 90 min"],
        [120, "Até 2 h"],
        [150, "Até 2h30"],
      ],
    ],
    [
      "resolution",
      "Resolução conhecida",
      [
        [720, "HD ou maior"],
        [1080, "Full HD ou maior"],
        [2160, "4K"],
      ],
    ],
    ["stars", "Nota mínima", [6, 7, 8, 9].map((n) => [n, n + " ou mais"])],
    [
      "saga",
      "Coleções",
      [...new Set(films.map(collection).filter(Boolean))]
        .sort()
        .map((c) => [c, c]),
    ],
  ];
  const field = (k) => ({
    value: value[k] || "",
    onChange: (e) => set({ ...value, [k]: e.target.value }),
  });
  return (
    <div className="refine">
      {choices.map(([key, label, options]) => (
        <select key={key} aria-label={label} {...field(key)}>
          <option value="">{label}</option>
          {options.map(([v, t]) => (
            <option key={v} value={v}>
              {t}
            </option>
          ))}
        </select>
      ))}
      <input
        type="number"
        aria-label="Ano inicial"
        min="1888"
        max="2100"
        placeholder="De"
        {...field("year")}
      />
      <input
        type="number"
        aria-label="Ano final"
        min="1888"
        max="2100"
        placeholder="Até"
        {...field("until")}
      />
      <button onClick={reset}>Limpar filtros</button>
    </div>
  );
}
export function Details({ film, entry, patch, history, related, open }) {
  const mins = film.minutes || Math.round(entry.duration / 60);
  const end = mins
    ? new Date(
        Date.now() +
          Math.max(0, mins * 60 - (entry.resume ? entry.position : 0)) * 1000,
      )
    : null;
  return (
    <div className="moreFilm">
      <small>
        {[
          collection(film),
          film.originalTitle !== film.title && film.originalTitle,
          film.originalLanguage?.toUpperCase(),
          entry.height && entry.height + "p",
          entry.audio,
          entry.stamp &&
            "Visto em " + new Date(entry.stamp).toLocaleDateString("pt-BR"),
          end &&
            "Termina às " +
              end.toLocaleTimeString("pt-BR", {
                hour: "2-digit",
                minute: "2-digit",
              }),
        ]
          .filter(Boolean)
          .join(" · ")}
      </small>
      <div className="miniActions">
        {[
          [1, "Gostei"],
          [-1, "Não gostei"],
        ].map(([n, label]) => (
          <button
            key={n}
            aria-pressed={entry.vote === n}
            onClick={() => patch(film.id, { vote: entry.vote === n ? 0 : n })}
          >
            {label}
          </button>
        ))}
        <button
          aria-pressed={entry.done}
          onClick={() => history(film, !entry.done)}
        >
          {entry.done ? "✓ Assistido" : "Marcar como assistido"}
        </button>
        {entry.started && (
          <button onClick={() => history(film, false)}>
            Remover do histórico
          </button>
        )}
      </div>
      {!!related.length && (
        <>
          <h3>Filmes semelhantes</h3>
          <div className="similar">
            {related.map((m) => (
              <button key={m.id} onClick={() => open("info", m)}>
                {m.poster && <img src={m.poster} alt="" loading="lazy" />}
                {m.title}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
export function Schedule({ film, friends, patch }) {
  const [name, rename] = useState("");
  const [response, respond] = useState("");
  const [time, choose] = useState("");
  function save() {
    const date = new Date(time),
      utc = (d) => d.toISOString().replace(/[:-]/g, "").split(".")[0] + "Z";
    if (!(date > new Date()))
      return alert("Selecione uma data e hora futuras.");
    const text = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//CineCorp//BR",
      "BEGIN:VEVENT",
      "UID:" + crypto.randomUUID() + "@cinecorp",
      "DTSTAMP:" + utc(new Date()),
      "DTSTART:" + utc(date),
      "DTEND:" + utc(new Date(+date + (film.minutes || 120) * 60000)),
      "SUMMARY:CineCorp · " +
        film.title.replace(/[\r\n]/g, " ").replace(/([\\;,])/g, "\\$1"),
      "URL:" + location.href,
      "END:VEVENT",
      "END:VCALENDAR",
      "",
    ].join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/calendar" }));
    a.download = "cinecorp.ics";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  return (
    <>
      <details className="schedule">
        <summary>Amigos neste navegador</summary>
        <input
          aria-label="Apelido do amigo"
          placeholder="Apelido"
          maxLength={32}
          value={name}
          onChange={(e) => rename(e.target.value)}
        />
        <button
          className="secondary"
          disabled={
            !name.trim() ||
            friends.includes(name.trim()) ||
            friends.length >= 40
          }
          onClick={() => {
            patch("options", { friends: [...friends, name.trim()] });
            rename("");
          }}
        >
          Adicionar
        </button>
        {friends.map((f) => (
          <div key={f} className="miniActions">
            <button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(
                    f +
                      ", vamos assistir " +
                      film.title +
                      " no CineCorp? " +
                      location.href,
                  );
                  respond("Convite copiado.");
                } catch {
                  respond("Use o link da sala.");
                }
              }}
            >
              Copiar convite para {f}
            </button>
            <button
              aria-label={"Excluir " + f}
              onClick={() =>
                patch("options", { friends: friends.filter((x) => x !== f) })
              }
            >
              ×
            </button>
          </div>
        ))}
        <small role="status">{response}</small>
      </details>
      <details className="schedule">
        <summary>Agendar sessão</summary>
        <input
          type="datetime-local"
          aria-label="Data e hora"
          value={time}
          onChange={(e) => choose(e.target.value)}
        />
        <button className="secondary" onClick={save}>
          Salvar convite no calendário
        </button>
      </details>
    </>
  );
}
