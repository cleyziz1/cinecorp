import React from "react";
import { audit } from "./activity";
import { mediaOrigin } from "./settings";
const soundLabels = {
  pt: "Português detectado em amostra",
  review: "Conferir idioma",
  silent: "Amostras sem som",
  missing: "Sem faixa de áudio",
};
function Copies({ films }) {
  const [results, set] = React.useState({});
  async function check(key) {
    if (!/^[a-f0-9]{12}$/.test(key)) return;
    const note = (message) => set((prev) => ({ ...prev, [key]: message }));
    note("Testando…");
    try {
      const r = await fetch(mediaOrigin(location.origin) + "/api/play/" + key, {
        headers: { Range: "bytes=0-0" },
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      });
      const reader = r.body?.getReader();
      const valid =
        r.status === 206 && (await reader?.read())?.value?.length === 1;
      await reader?.cancel();
      note(
        valid ? "Primeiro byte recebido" : "Verificar mídia · HTTP " + r.status,
      );
    } catch {
      note("Sem resposta. Tente novamente.");
    }
  }
  return (
    <details className="copies">
      <summary>Testar arquivos · {films.length} títulos</summary>
      <p>
        Confira a leitura inicial sem reproduzir o filme. A troca automática
        exige cópias idênticas.
      </p>
      <p>
        Áudio · {films.filter((m) => m.audioCheck === "pt").length} com
        português detectado · {films.filter((m) => m.probeAudio).length}{" "}
        aguardando análise
      </p>
      {[...films]
        .sort(
          (a, b) =>
            Number(a.audioCheck === "pt") - Number(b.audioCheck === "pt"),
        )
        .map((m) => (
          <div key={m.id}>
            <strong>{m.title}</strong>{" "}
            <small>{soundLabels[m.audioCheck] || "Áudio pendente"}</small>
            {(
              m.versions || [
                { key: m.id, height: m.qualityHeight, minutes: m.minutes },
              ]
            ).map((v, i) => (
              <div key={v.key}>
                <button
                  type="button"
                  disabled={results[v.key] === "Testando…"}
                  onClick={() => check(v.key)}
                >
                  Testar {i ? "cópia " + i : "principal"}
                  {v.height ? " · " + v.height + "p" : ""}
                  {v.minutes ? " · " + v.minutes + " min" : ""}
                  {v.prepared ? " · PT" : ""}
                  {i
                    ? v.automatic
                      ? " · reserva automática"
                      : " · manual"
                    : ""}
                </button>
                <small role="status">{results[v.key]}</small>
              </div>
            ))}
          </div>
        ))}
    </details>
  );
}
const seconds = (n) =>
  (n / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " s";
const causes = {
  audio: "áudio",
  video: "imagem",
  trava: "travamento",
  legenda: "legenda",
  falha: "erro de reprodução",
};
const fields = {
  title: "título",
  minutes: "duração",
  year: "ano",
  overview: "sinopse",
  poster: "capa",
  backdrop: "fundo",
  rating: "nota",
  genres: "gêneros",
};
export function AdminReport({ films, stats }) {
  const items = new Map(films.map((f) => [f.id, f]));
  const rows = (stats?.metrics || [])
    .filter((row) => items.has(row.movie))
    .map((row) => ({
      ...row,
      title: items.get(row.movie).title,
      delay: row.starts ? row.ms / row.starts : null,
    }));
  const sum = (key) => rows.reduce((n, row) => n + row[key], 0);
  const errors = rows.filter(
    (row) => Object.keys(row.problems).length || row.delay >= 4000,
  );
  const gaps = audit(films);
  const noInfo = films.filter((m) => !m.extra?.director),
    noTrailer = films.filter((m) => !m.extra?.trailer);
  function download() {
    const body = {
      at: stats.checked,
      total: films.length,
      metrics: rows,
      metadata: gaps,
      missingCredits: noInfo.map((m) => m.title),
      missingTrailer: noTrailer.map((m) => m.title),
    };
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(body, null, 2)], { type: "application/json" }),
    );
    a.download =
      "cinecorp-relatorio-" + new Date().toISOString().slice(0, 10) + ".json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  return (
    <div className="ops">
      {stats && (
        <>
          <h3>Reprodução · 7 dias</h3>
          <div className="opsNumbers">
            {[
              [sum("today"), "Hoje"],
              [sum("plays"), "Na semana"],
              [
                sum("starts") ? seconds(sum("ms") / sum("starts")) : "—",
                "Início médio",
              ],
            ].map(([n, label]) => (
              <div key={label}>
                <strong>{n}</strong>
                <small>{label}</small>
              </div>
            ))}
          </div>
          <small>
            Contagem após 30 segundos assistidos. A média considera o tempo até
            o vídeo começar no modo individual. Prévias e modo privado ficam de
            fora.
          </small>
          <details open={errors.length > 0}>
            <summary>Filmes para verificar · {errors.length}</summary>
            <small>
              Alertas de início médio a partir de 4 s, erros automáticos ou
              relatos dos espectadores.
            </small>
            {errors.map((r) => (
              <p key={r.movie}>
                {r.title}
                <small>
                  {[
                    r.delay >= 4000 && "Início em " + seconds(r.delay),
                    ...Object.entries(r.problems).map(
                      ([k, n]) => n + " × " + causes[k],
                    ),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
              </p>
            ))}
          </details>
          <details>
            <summary>
              Ranking completo · {rows.filter((r) => r.plays).length} títulos
            </summary>
            <small>
              O início mostra até 10 filmes a partir de duas reproduções na
              semana. Empates favorecem os mais vistos hoje.
            </small>
            {rows
              .filter((r) => r.plays)
              .map((r, i) => (
                <div key={r.movie} className="opsRank">
                  <b>{i + 1}</b>
                  <span>
                    {r.title}
                    <small>
                      {r.delay
                        ? seconds(r.delay) + " para iniciar"
                        : "Sem amostra individual"}
                    </small>
                  </span>
                  <strong>{r.plays}</strong>
                </div>
              ))}
          </details>
        </>
      )}
      <h3>Qualidade do catálogo</h3>
      <Copies films={films} />
      <details>
        <summary>Dados incompletos ou duplicados · {gaps.length}</summary>
        {gaps.map(({ title, missing }, i) => (
          <p key={i}>
            {title}
            <small>{missing.map((k) => fields[k] || k).join(", ")}</small>
          </p>
        ))}
      </details>
      {[
        ["Sem direção", noInfo],
        ["Sem trailer oficial", noTrailer],
      ].map(([title, list]) => (
        <details key={title}>
          <summary>
            {title} · {list.length}
          </summary>
          <small>{list.map((m) => m.title).join(" · ")}</small>
        </details>
      ))}
      {stats && <button onClick={download}>Baixar relatório</button>}
    </div>
  );
}
