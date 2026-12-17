import React, { useState } from "react";
import { clearMarks, setMark } from "./marks";
import { clock } from "./playback";
import { setOption } from "./progress";

export default function MarksPanel({ id, store, data, marks, source, read }) {
  const [message, say] = useState("");
  function mark(field, done) {
    const p = read();
    say(setMark(store, id, field, p?.position, p?.duration) || done);
  }
  const line = (name, m, range) =>
    m && (
      <li>
        {name}: {clock(m.start)}
        {range && " a " + clock(m.end)}{" "}
        <small>{m.source === "manual" ? "sua marcação" : m.source}</small>
      </li>
    );
  return (
    <details className="marksPanel">
      <summary>Abertura, créditos e reprodução</summary>
      <label className="checkLine">
        <input
          type="checkbox"
          checked={data.options.next !== false}
          onChange={(e) => setOption(store, "next", e.target.checked)}
        />
        Tocar o próximo episódio após 10 segundos
      </label>
      <p>
        Pause no ponto certo e marque. O atalho para pular aparece só neste
        episódio e neste perfil. As suas marcações têm prioridade.
      </p>
      <div className="markButtons">
        <button
          className="secondary"
          onClick={() =>
            mark("introStart", "Início salvo. Marque agora o fim da abertura.")
          }
        >
          Início da abertura
        </button>
        <button
          className="secondary"
          onClick={() => mark("introEnd", "Abertura salva.")}
        >
          Fim da abertura
        </button>
        <button
          className="secondary"
          onClick={() => mark("credits", "Créditos salvos.")}
        >
          Início dos créditos
        </button>
        {data.marks[id] && (
          <button
            className="secondary"
            onClick={() => {
              clearMarks(store, id);
              say("Marcações removidas.");
            }}
          >
            Remover marcações
          </button>
        )}
      </div>
      <p role="status">{message}</p>
      <ul>
        {line("Abertura", marks.intro, true)}
        {line("Créditos", marks.credits)}
      </ul>
      {source && (
        <label className="checkLine">
          <input
            type="checkbox"
            checked={data.options.suggest === true}
            onChange={(e) => setOption(store, "suggest", e.target.checked)}
          />
          <span>
            Buscar marcações no{" "}
            <a href={source.url} target="_blank" rel="noopener noreferrer">
              {source.name}
            </a>{" "}
            (ODbL). O serviço recebe o código do episódio, a duração e o seu
            endereço IP.
          </span>
        </label>
      )}
    </details>
  );
}
