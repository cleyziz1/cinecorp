import { SeriesGrid, Episodes } from "./AnimeSeries";
import { episodeFor, filterSeries } from "./freeAnime";
import AnimeDuo, { animeInvite } from "./AnimeDuo";
import React, { useState, useRef, useEffect } from "react";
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
  const [invite, setInvite] = useState(animeInvite);
  const [catalog, setCatalog] = useState(
    !invite?.slug && invite?.key !== "tab",
  );
  const [language, filter] = useState("");
  const [value, setValue] = useState(""),
    [active, set] = useState(
      invite
        ? episodeFor(invite.key) || { title: "Convite para assistir junto" }
        : null,
    ),
    [error, warn] = useState("");
  const stage = useRef(null);

  const pending = useRef(null);
  const panel = useRef(null);
  useEffect(() => {
    if (active?.embed || invite)
      panel.current?.scrollIntoView({ block: "start" });
  }, [active?.embed, invite]);
  useEffect(() => () => pending.current?.abort(), []);
  useEffect(() => {
    if (invite?.slug)
      open(provider + "episodio/" + invite.slug + "/", null, false, true);
  }, [invite]);
  function close() {
    if (invite) {
      setInvite(null);
      history.replaceState(null, "", "/");
    }
    pending.current?.abort();
    set(null);
  }

  function choose(id) {
    const item = episodeFor(id);
    if (!item) return;
    if (invite) close();
    pending.current?.abort();
    warn("");
    set(item);
  }
  async function open(input, title, next = false, joining = false) {
    if (invite && !joining) close();
    const source = animeSource(input);
    if (!source) {
      warn(
        "Digite o nome de um anime ou cole um link de animesonlinecc.to ou de um vídeo do YouTube.",
      );
      return;
    }
    warn("");

    pending.current?.abort();
    window.scrollTo(0, 0);
    if (source.video) {
      set(
        episodeFor(new URL(source.url).searchParams.get("v")) || {
          ...source,
          title: title || source.title,
        },
      );
      return;
    }
    setCatalog(false);
    const controller = new AbortController();
    pending.current = controller;
    if (!next) set({ ...source, loading: true });
    const url = new URL(source.url);
    try {
      const response = await fetch(
        "/api/anime?" +
          new URLSearchParams({
            path:
              url.pathname === "/" ? url.pathname + url.search : url.pathname,
          }),
        { signal: controller.signal },
      );
      const result = await response.json();
      if (controller.signal.aborted) return;
      if (!response.ok)
        set({
          ...source,
          message: result.error || "Não foi possível abrir este link.",
        });
      else set({ ...source, ...result });
    } catch {
      if (!controller.signal.aborted)
        set({
          ...source,
          message:
            "Não foi possível carregar. Tente novamente ou abra no site.",
        });
    }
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
        <button
          className="secondary"
          onClick={() => {
            setCatalog(false);
            setValue("");
            open(provider);
          }}
        >
          <Compass size={18} />
          Explorar Animes Online
        </button>
      </div>

      <div className="animeTabs">
        <button
          aria-pressed={catalog}
          onClick={() => {
            setCatalog(true);
            setValue("");
            warn("");
            if (active && !active.video && !invite) close();
          }}
        >
          Em dupla · Grátis
        </button>
        <button
          aria-pressed={!catalog}
          onClick={() => {
            setCatalog(false);
            setValue("");
            warn("");
          }}
        >
          Animes Online
        </button>
      </div>
      <form
        className="animeForm"
        onSubmit={(e) => {
          e.preventDefault();

          if (catalog && animeSource(value)?.url.startsWith(provider + "?")) {
            const results = filterSeries(value, language);
            if (results.length === 1) choose(results[0].ids[0]);
            else document.querySelector(".freeAnime")?.scrollIntoView();
            return;
          }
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
            placeholder={
              catalog
                ? "Pesquisar séries ou colar link"
                : "Buscar anime ou colar link do episódio"
            }
          />
        </label>
        <button className="primary">{catalog ? "Buscar" : "Abrir"}</button>
      </form>
      {error ? (
        <p role="alert">{error}</p>
      ) : (
        <p>
          {catalog
            ? "Escolha uma série e clique em Assistir junto. Cada pessoa usa o próprio player, sem extensão ou compartilhamento de tela."
            : "O Animes Online exige extensão ou compartilhamento para assistir em dupla. Para entrar só com o convite, use Em dupla · Grátis."}
        </p>
      )}
      {active && (
        <section ref={panel} className="animeStage">
          <div className="animeBar">
            <strong>{active.title}</strong>
            {active.url && (
              <a href={active.url} target="_blank" rel="noopener noreferrer">
                Abrir no site <ArrowUpRight size={17} />
              </a>
            )}
            {(active.embed || (invite && !invite.slug)) && (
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
            )}
            <button aria-label="Fechar episódio" onClick={close}>
              <X size={22} />
            </button>
          </div>
          {active.loading && <p role="status">Carregando…</p>}
          {active.message && <p role="alert">{active.message}</p>}
          {(active.embed || (invite && !invite.slug)) && (
            <AnimeDuo
              key={
                invite?.id ||
                active.show?.ids[0] ||
                (active.video ? active.url : "episode")
              }
              onEpisode={(id) => set(episodeFor(id))}
              active={active}
              stage={stage}
              invite={invite}
              leave={close}
            />
          )}
          {active.show && (
            <Episodes active={active} choose={choose} guest={!!invite} />
          )}
          {active.episode && !active.embed && (
            <p role="status">
              Este episódio não oferece um player compatível. Use “Abrir no
              site” para assistir.
            </p>
          )}
          {active.items?.length > 0 && (
            <div className="animeLinks">
              {active.items.map((item) => (
                <button
                  key={item.url}
                  onClick={() =>
                    open(
                      item.url,
                      null,
                      active.episode && item.url.includes("/episodio/"),
                    )
                  }
                >
                  {item.title}
                </button>
              ))}
            </div>
          )}
          {!active.episode && active.items?.length === 0 && (
            <p role="status">Nenhum resultado encontrado. Tente outro nome.</p>
          )}
        </section>
      )}
      {catalog && (
        <SeriesGrid
          language={language}
          filter={filter}
          query={value.includes("://") ? "" : value}
          choose={choose}
        />
      )}
      {(!catalog || (!value && !language)) && (
        <>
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
        </>
      )}
    </main>
  );
}
