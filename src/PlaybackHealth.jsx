import { useLayoutEffect, useState } from "react";

// O mapa pertence somente à sessão administrativa desta aba.
export function usePlaybackHealth(ref, health, id, title, source, room, drift) {
  useLayoutEffect(() => {
    const video = ref.current;
    if (!health || !video || !id) return;
    const opened = performance.now();
    let started = false;
    let waiting = null;
    const row = health.get(id) || {
      title: title || "Título indisponível",
      plays: 0,
      stalls: 0,
      stalledMs: 0,
      failures: 0,
      startMs: 0,
      peak: 0,
    };
    const commit = () => {
      health.delete(id);
      health.set(id, row);
      if (health.size > 100) health.delete(health.keys().next().value);
    };
    const stop = () => {
      if (waiting === null) return;
      row.stalledMs += performance.now() - waiting;
      waiting = null;
    };
    const events = {
      playing() {
        stop();
        if (!started) {
          started = true;
          row.plays++;
          row.startMs += performance.now() - opened;
          commit();
        }
      },
      waiting() {
        if (started && !video.paused && !video.seeking && waiting === null) {
          waiting = performance.now();
          row.stalls++;
        }
      },
      pause: stop,
      seeking: stop,
      ended: stop,
      error() {
        stop();
        if (!video.error || video.error.code === 1) return;
        row.failures++;
        commit();
      },
      timeupdate() {
        if (
          started &&
          room &&
          !video.paused &&
          !video.seeking &&
          Number.isFinite(drift.current)
        )
          row.peak = Math.max(
            row.peak,
            Math.round(Math.abs(drift.current) * 1000),
          );
      },
    };
    for (const [key, fn] of Object.entries(events))
      video.addEventListener(key, fn);
    return () => {
      stop();
      for (const [key, fn] of Object.entries(events))
        video.removeEventListener(key, fn);
    };
  }, [ref, health, id, title, source, room, drift]);
}

export function PlaybackHealth({ health }) {
  const [, refresh] = useState(0);
  if (!health) return null;
  const rows = [...health.entries()].reverse();
  const total = (key) => rows.reduce((n, [, row]) => n + row[key], 0);
  const seconds = (ms) => (ms / 1000).toFixed(1).replace(".", ",") + " s";
  return (
    <details>
      <summary>Saúde da reprodução nesta aba · {rows.length} títulos</summary>
      <p>
        Apenas esta conta administrativa, até 100 títulos. O modo privado fica
        de fora. Os dados somem ao sair da conta ou recarregar a página.
      </p>
      <p>
        {total("plays")} inícios · {total("failures")} erros de mídia ·{" "}
        {total("stalls")} esperas ({seconds(total("stalledMs"))})
      </p>
      <small>
        O tempo até o início inclui esperas pelo anfitrião. Erros podem ter sido
        recuperados automaticamente.
      </small>
      {rows.map(([id, row]) => (
        <p key={id}>
          <strong>{row.title}</strong> · {row.plays} inícios · {row.failures}{" "}
          erros
          {" · "}
          {row.stalls} esperas ({seconds(row.stalledMs)})
          {row.plays > 0 &&
            " · início médio em " + seconds(row.startMs / row.plays)}
          {row.peak > 0 && " · maior desvio da sala " + row.peak + " ms"}
        </p>
      ))}
      {rows.length > 0 && (
        <button
          type="button"
          onClick={() => {
            health.clear();
            refresh((n) => n + 1);
          }}
        >
          Limpar métricas desta aba
        </button>
      )}
    </details>
  );
}
