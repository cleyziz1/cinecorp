import React, { useState, useRef } from "react";
import {
  ArrowUpRight,
  Search,
  Play,
  X,
  TvMinimalPlay,
  Compass,
  Maximize,
} from "lucide-react";
import { animeSource, provider } from "./anime";
import "./animes.css";
const shows = [
  [
    "38HUKzKrA7Q",
    "The Beginning After the End",
    "Crunchyroll Brasil",
    "Legendado",
  ],
  ["5fUa75OWUlY", "Yu-Gi-Oh! Duel Monsters", "Yu-Gi-Oh! Oficial", "Dublado"],
  ["TK9KOftlvSQ", "Beyblade Burst", "Beyblade Brasil", "Dublado"],
  [
    "JVSGq3SPNvE",
    "May I Ask for One Final Thing?",
    "Crunchyroll Brasil",
    "Dublado e legendado",
  ],
  ["YJgP0fVhqKo", "Beyblade", "Beyblade Brasil", "Dublado"],
  [
    "MJT5Cuo1Y1E",
    "An Adventurer’s Daily Grind at Age 29",
    "Crunchyroll Brasil",
    "Legendado",
  ],
];
export default function Animes() {
  const [value, setValue] = useState(""),
    [active, set] = useState(null),
    [error, warn] = useState("");
  const stage = useRef(null);
  function open(input, title) {
    const source = animeSource(input);
    if (!source) {
      warn(
        "Digite o nome de um anime ou cole um link de animesonlinecc.to ou de um vídeo do YouTube.",
      );
      return;
    }
    warn("");
    set({ ...source, title: title || source.title });
    window.scrollTo(0, 0);
  }
  return (
    <main className="animePage">
      <div className="animeIntro">
        <div>
          <div className="eyebrow">
            <span>///</span> CINECORP
          </div>
          <h2>Animes</h2>
        </div>
        <button className="secondary" onClick={() => open(provider)}>
          <Compass size={18} />
          Explorar Animes Online
        </button>
      </div>
      <form
        className="animeForm"
        onSubmit={(e) => {
          e.preventDefault();
          open(value);
        }}
      >
        <label>
          <Search size={21} />
          <input
            required
            aria-label="Nome do anime ou link"
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              warn("");
            }}
            placeholder="Buscar anime ou colar link do episódio"
          />
        </label>
        <button className="primary">Abrir</button>
      </form>
      {error ? (
        <p role="alert">{error}</p>
      ) : (
        <p>
          Busque pelo nome no Animes Online ou cole um link de animesonlinecc.to
          ou do YouTube.
        </p>
      )}
      {active && (
        <section className="animeStage">
          <div className="animeBar">
            <strong>{active.title}</strong>
            <a href={active.url} target="_blank" rel="noopener noreferrer">
              Abrir no site <ArrowUpRight size={17} />
            </a>
            <button
              aria-label="Tela cheia"
              onClick={() =>
                stage.current
                  ?.requestFullscreen?.()
                  .catch(() =>
                    warn(
                      "Use a opção Abrir no site para assistir em tela cheia.",
                    ),
                  )
              }
            >
              <Maximize size={18} />
            </button>
            <button aria-label="Fechar episódio" onClick={() => set(null)}>
              <X size={22} />
            </button>
          </div>
          <iframe
            key={active.embed}
            ref={stage}
            title={active.title}
            src={active.embed}
            allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
            allowFullScreen
            sandbox="allow-scripts allow-same-origin allow-forms allow-presentation"
            referrerPolicy="strict-origin-when-cross-origin"
            className={active.video ? "animeVideo" : "animeSite"}
          />
          <p>Se o provedor bloquear a reprodução aqui, use “Abrir no site”.</p>
        </section>
      )}
      <h3>
        <TvMinimalPlay size={24} />
        Primeiros episódios
      </h3>
      <div className="animeGrid">
        {shows.map(([id, title, channel, language]) => (
          <button
            key={id}
            onClick={() => open("https://youtu.be/" + id, title)}
          >
            <div>
              <img
                alt=""
                loading="lazy"
                src={"https://i.ytimg.com/vi/" + id + "/hqdefault.jpg"}
              />
              <span>
                <Play size={16} fill="currentColor" />
              </span>
            </div>
            <b>{title}</b>
            <small>
              {channel} · {language}
            </small>
          </button>
        ))}
      </div>
    </main>
  );
}
