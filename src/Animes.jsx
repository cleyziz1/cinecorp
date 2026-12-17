import { otherVideo, fileInvite, localVideo, findShorts } from "./otherAnime";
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
// O navegador oferece a instalação uma vez, antes de a central ser aberta.
import "./install/prompt";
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
export default function Animes({ initialQuery = "" }) {
  const [invite, setInvite] = useState(animeInvite);
  const [catalog, setCatalog] = useState(
    !invite?.slug && invite?.key !== "tab",
  );
  const [collection, showCollection] = useState("");
  const [language, filter] = useState("");
  const [value, setValue] = useState(invite ? "" : initialQuery),
    [active, set] = useState(
      invite
        ? otherVideo(invite.key) ||
            episodeFor(invite.key) || { title: "Convite para assistir junto" }
        : null,
    ),
    [error, warn] = useState("");

  const [asked, setAsked] = useState(initialQuery);
  if (asked !== initialQuery) {
    setAsked(initialQuery);
    if (!invite) {
      setCatalog(true);
      showCollection("");
      filter("");
      setValue(initialQuery);
    }
  }

  const waiting = invite && fileInvite(invite.key) && !active?.file;
  useEffect(() => {
    const url = active?.file && active.embed;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [active?.embed]);
  async function pickFile(e) {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    try {
      const video = await localVideo(file);
      if (waiting && video.id !== invite.key) {
        warn(
          "O arquivo não corresponde ao convite. Selecione a mesma cópia do episódio.",
        );
        return;
      }
      if (!waiting && invite) close();
      pending.current?.abort();
      warn("");
      set({ ...video, embed: URL.createObjectURL(file) });
    } catch {
      warn("Não foi possível ler o arquivo selecionado.");
    }
  }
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
    const item = otherVideo(id) || episodeFor(id);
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
        "Digite o nome de um anime ou cole um link de animesonlinecc.to, do Vimeo ou do YouTube.",
      );
      return;
    }
    warn("");

    pending.current?.abort();
    window.scrollTo(0, 0);
    if (source.video) {
      setCatalog(true);
      set(
        otherVideo(source.id) ||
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
    const url = new URL(source.url);
    const listing =
      active?.episode &&
      active.embed &&
      !invite &&
      url.pathname.startsWith("/anime/");
    next ||=
      active?.episode &&
      active.embed &&
      !invite &&
      url.pathname.startsWith("/episodio/");
    if (!next && !listing) set({ ...source, loading: true });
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
      if (listing) {
        if (response.ok && result.items?.length)
          set((prev) => ({ ...prev, choices: result.items }));
        else warn("Não foi possível listar os episódios.");
        return;
      }
      if (next) {
        if (!response.ok || !result.episode || !result.embed) {
          warn(
            result.error ||
              "Este episódio não tem um player disponível. A sala continua aberta.",
          );
          return false;
        }
        set({ ...source, ...result });
        return true;
      }
      if (!response.ok)
        set({
          ...source,
          message: result.error || "Não foi possível abrir este link.",
        });
      else set({ ...source, ...result });
    } catch {
      if (controller.signal.aborted) return;
      if (next || listing) {
        warn("Falha ao carregar o episódio. Tente de novo.");
        return false;
      }
      set({
        ...source,
        message: "Não foi possível carregar. Tente novamente ou abra no site.",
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
          <h2>
            {invite && active?.show?.kind === "series" ? "Séries" : "Animes"}
          </h2>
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
            const results =
              collection && collection !== "YouTube"
                ? []
                : filterSeries(value, language);
            const shorts =
              language || collection === "YouTube"
                ? []
                : findShorts(value).filter(
                    (item) =>
                      !collection ||
                      collection === (item.src ? "Wikimedia" : "Vimeo"),
                  );
            if (results.length + shorts.length === 1)
              choose(shorts[0]?.id || results[0].ids[0]);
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
                ? "Pesquisar ou colar link do Vimeo ou YouTube"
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
      {catalog && (!invite || waiting) && (
        <div className="animeFile">
          <label>
            Escolher arquivo local
            <input
              type="file"
              aria-label="Escolher arquivo local"
              accept="video/mp4,video/webm,.mp4,.webm"
              onChange={pickFile}
            />
          </label>
          <span>
            {waiting
              ? "Selecione a mesma cópia do episódio que o anfitrião usou para abrir a sala."
              : "Se os dois tiverem o mesmo MP4 ou WebM, cada um pode abrir a sua cópia. O arquivo fica no aparelho."}
          </span>
        </div>
      )}
      {active && !waiting && (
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
                (active.video
                  ? active.file
                    ? active.embed
                    : active.id || active.url
                  : "episode")
              }
              openEpisode={(slug) =>
                open(provider + "episodio/" + slug + "/", null, true, true)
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
          {!invite?.slug && active.items?.length > 0 && (
            <div className="animeLinks">
              {active.choices && (
                <button onClick={() => set({ ...active, choices: null })}>
                  Voltar à navegação
                </button>
              )}
              {(active.choices || active.items).map((item) => (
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
          collection={collection}
          showCollection={showCollection}
          language={language}
          filter={filter}
          query={value.includes("://") ? "" : value}
          choose={choose}
        />
      )}
      {(!catalog || (!value && !language && !collection)) && (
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
