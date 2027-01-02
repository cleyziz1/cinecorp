import { mediaOrigin } from "./settings";
import { forgetLiveHost } from "./liveConnection";
import { Pulse } from "./Pulse";
import { LibraryTools, ListChoice, Explore } from "./LibraryTools";
import { preparePlan } from "./playbackPlan";
import { Editorial, enrich, orderBySaga } from "./Editorial";
import { Security, Dashboard, usePresence } from "./Control";
import "./studio.css";
import { useCarousel } from "./useCarousel";
import HeroPreview from "./HeroPreview";
import Preview, { ModalPreview } from "./Preview";
import React, {
  useState as use,
  useRef,
  useMemo,
  useEffect,
  useCallback,
  lazy,
  Suspense,
} from "react";
import { createRoot } from "react-dom/client";
import {
  House,
  Tv,
  ListVideo,
  Radio,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Play,
  Plus,
  Check,
  UsersRound,
  Star,
  X,
  Search,
  Bookmark,
  Flame,
  Clapperboard,
  Orbit,
  Popcorn,
  History,
  LogOut,
  Dices,
  Copy,
  ArrowRight,
  Ticket,
} from "lucide-react";
import "@fontsource-variable/manrope";
import "@fontsource/barlow-condensed/800.css";
import "./style.css";
import seed from "./films.json";
const Lives = lazy(() => import("./Lives"));
import CrossSearch, { findOther } from "./CrossSearch";
import {
  cachedFilms,
  saveFilms,
  reader,
  continueWatching,
} from "./catalogSession";
import { ResumeCard } from "./CollectionTools";
import EventNotice from "./EventNotice";
import "./sources.css";
const pages = import.meta.glob([
  "./series/SeriesPage.jsx",
  "./install/InstallPage.jsx",
]);
const SeriesPage =
  pages["./series/SeriesPage.jsx"] && lazy(pages["./series/SeriesPage.jsx"]);
const InstallPage =
  pages["./install/InstallPage.jsx"] &&
  lazy(pages["./install/InstallPage.jsx"]);
const Animes = lazy(() => import("./Animes"));
const Player = lazy(() => import("./Player"));
import { useShelf, Filters, Details, Schedule } from "./Discovery";
import { state, browse, rating, recommend, collection } from "./library";
import "./discover.css";
import "./experience.css";
const Scene = lazy(() => import("./Scene"));
const highlights = [7, 5, 9, 2, 16, 10, 3].map((i) => seed[i].id);
const selection = [5, 16, 2, 41, 9, 24, 22, 25, 4, 45, 7, 43].map(
  (i) => seed[i].id,
);

const short = [
  "Um professor acorda sozinho em uma nave, a anos-luz da Terra. Sem memória, ele precisa descobrir como salvar o Sol e toda a humanidade.",
  "Um piloto veterano volta às pistas da Fórmula 1 para salvar uma equipe em crise e enfrentar o próprio passado.",
  "Ao atravessar uma porta secreta, Coraline encontra uma versão perfeita de sua vida. Mas esse novo mundo esconde um preço assustador.",
  "Durante a Segunda Guerra Mundial, um físico lidera o Projeto Manhattan e muda para sempre o destino da humanidade.",
  "Uma pista leva Judy e Nick até um réptil misterioso. Para desvendar o caso, a dupla precisa explorar novos cantos de Zootopia.",
  "Em 1993, Chun-Li reúne os antigos rivais Ryu e Ken para disputar um torneio que esconde uma conspiração.",
  "Para reencontrar seu pai no Olimpo, Hércules precisa provar que ser um herói exige muito mais que força.",
];
import {
  avatars,
  portrait,
  defaults,
  qualities,
  qualityName,
  speeds,
} from "./settings";
function Avatar({ n = 0 }) {
  return <span className="avatar" style={portrait(n)} />;
}
function Meta({ m }) {
  return (
    <div className="meta">
      {m.rating && (
        <strong>
          <Star size={16} fill="currentColor" />
          {Number(m.rating).toFixed(1).replace(".", ",")}
        </strong>
      )}
      <span>{m.year}</span>
      {m.minutes && (
        <span>
          {Math.floor(m.minutes / 60)}h {m.minutes % 60}min
        </span>
      )}
      <span>{m.genres.slice(0, 2).join(" • ")}</span>
    </div>
  );
}
function Modal({ close, children }) {
  const ref = useRef();
  useEffect(() => {
    ref.current.showModal();
    return () => ref.current?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <article>
        <button className="circle close" aria-label="Fechar" onClick={close}>
          <X />
        </button>
        {children}
      </article>
    </dialog>
  );
}
function Rows({ children, custom, shelf }) {
  const names = custom?.rows || [];
  const rank = (row) => {
    const key = row.props.group || row.props.name;
    return names.includes(key) ? names.indexOf(key) : names.length;
  };
  return (
    <div className="rows">
      {React.Children.toArray(children)
        .filter(
          (row) => !custom?.hidden?.includes(row.props.group || row.props.name),
        )
        .sort((a, b) => rank(a) - rank(b))
        .map((row) =>
          React.cloneElement(row, {
            items: row.props.items.filter((m) => !shelf[m.id]?.hideHome),
          }),
        )}
    </div>
  );
}
function Row({ name, Icon, items, card, more }) {
  const sectionRef = useRef();
  const rail = useRef();
  const [revealed, setRevealed] = use(
    () => typeof IntersectionObserver === "undefined",
  );
  const [edge, setEdge] = use({ start: true, end: false, scroll: true });
  const hasItems = items.length > 0;
  useEffect(() => {
    const el = sectionRef.current;
    if (
      !hasItems ||
      !el ||
      revealed ||
      typeof IntersectionObserver === "undefined"
    )
      return;
    const revealIfVisible = () => {
      const rect = el.getBoundingClientRect();
      if (rect.top <= window.innerHeight + 240) {
        setRevealed(true);
        return true;
      }
      return false;
    };
    if (revealIfVisible()) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (
          entry.isIntersecting ||
          entry.boundingClientRect.top <= window.innerHeight + 240
        ) {
          setRevealed(true);
          io.disconnect();
        }
      },
      { rootMargin: "240px 0px", threshold: 0 },
    );
    io.observe(el);
    window.addEventListener("scroll", revealIfVisible, { passive: true });
    return () => {
      io.disconnect();
      window.removeEventListener("scroll", revealIfVisible);
    };
  }, [revealed, hasItems]);
  const updateEdge = useCallback(() => {
    const el = rail.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    const scroll = max > 4;
    const start = !scroll || el.scrollLeft <= 4;
    const end = !scroll || el.scrollLeft >= max - 4;
    setEdge((prev) =>
      prev.start === start && prev.end === end && prev.scroll === scroll
        ? prev
        : { start, end, scroll },
    );
  }, []);
  useEffect(() => {
    const el = rail.current;
    if (!el) return;
    updateEdge();
    const ro = new ResizeObserver(updateEdge);
    ro.observe(el);
    return () => ro.disconnect();
  }, [items.length, updateEdge]);
  const slide = (d) =>
    rail.current?.scrollBy({
      left: d * rail.current.clientWidth * 0.94,
      behavior: "smooth",
    });
  return items.length ? (
    <section
      ref={sectionRef}
      className={revealed ? "rowReveal in" : "rowReveal"}
    >
      <div className="rowhead">
        <h2>
          <Icon />
          {name}
        </h2>
        <div className="flex">
          {more && (
            <button className="all" onClick={more}>
              Ver todos <ChevronRight size={16} />
            </button>
          )}
        </div>
      </div>
      <div className="railWrap">
        <button
          type="button"
          className="railArrow prev"
          aria-label="Rolar para trás"
          disabled={edge.start}
          hidden={!edge.scroll}
          onClick={() => slide(-1)}
        >
          <ChevronLeft size={30} />
        </button>
        <div
          className={
            "rail" +
            (edge.start ? " at-start" : "") +
            (edge.end ? " at-end" : "") +
            (!edge.scroll ? " no-scroll" : "")
          }
          ref={rail}
          onScroll={updateEdge}
        >
          {items.map((m, i) =>
            card(
              m,
              name === "Top 10 por nota" || name === "Em alta · 7 dias"
                ? i + 1
                : null,
            ),
          )}
        </div>
        <button
          type="button"
          className="railArrow next"
          aria-label="Rolar para frente"
          disabled={edge.end}
          hidden={!edge.scroll}
          onClick={() => slide(1)}
        >
          <ChevronRight size={30} />
        </button>
      </div>
    </section>
  ) : null;
}
function CinemaIntro() {
  const [phase, setPhase] = use(() => {
    try {
      if (
        matchMedia("(prefers-reduced-motion: reduce)").matches ||
        sessionStorage.getItem("cinepomp.intro") === "1"
      )
        return "done";
      return "hold";
    } catch {
      return "done";
    }
  });
  const logoRef = useRef(null);
  const backdropRef = useRef(null);
  const finishedRef = useRef(false);

  const finish = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    document.body.classList.remove("introActive");
    try {
      sessionStorage.setItem("cinepomp.intro", "1");
    } catch {}
    setPhase("done");
  }, []);

  useEffect(() => {
    if (phase === "done") {
      document.body.classList.remove("introActive");
      return;
    }
    document.body.classList.add("introActive");
    const onKey = (e) => {
      if (e.key === "Escape") finish();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.classList.remove("introActive");
    };
  }, [phase, finish]);

  useEffect(() => {
    if (phase !== "hold") return;
    const holdTimer = setTimeout(() => {
      const logo = logoRef.current;
      const backdrop = backdropRef.current;
      const target = document.querySelector("header .brand");
      if (!logo || !target) {
        finish();
        return;
      }

      // Garante medição exata no instante atual antes de encerrar a animação de entrada
      const a = logo.getBoundingClientRect();
      const b = target.getBoundingClientRect();
      if (a.width <= 0 || b.width <= 0) {
        finish();
        return;
      }

      // Destino: centro da logo no header
      const dx = b.left + b.width / 2 - (a.left + a.width / 2);
      const dy = b.top + b.height / 2 - (a.top + a.height / 2);
      const scale = Math.max(0.2, Math.min(0.85, b.width / a.width));

      setPhase("fly");

      // Cortina de cinema dissolve suavemente enquanto a logo voa
      backdrop?.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: 1150,
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
        fill: "forwards",
      });

      // Voo FLIP real via Web Animations API: diminui e vai até a posição natural
      const anim = logo.animate(
        [
          {
            transform: "translate3d(0px, 0px, 0px) scale(1)",
            opacity: 1,
            filter: "drop-shadow(0 0 42px rgba(255, 88, 45, 0.5))",
          },
          {
            transform: `translate3d(${dx}px, ${dy}px, 0px) scale(${scale})`,
            opacity: 1,
            filter: "drop-shadow(0 0 0px rgba(255, 88, 45, 0))",
          },
        ],
        {
          duration: 1300,
          easing: "cubic-bezier(0.22, 1, 0.36, 1)",
          fill: "forwards",
        },
      );

      anim.onfinish = () => finish();
    }, 2400);

    return () => clearTimeout(holdTimer);
  }, [phase, finish]);

  if (phase === "done") return null;
  return (
    <div
      className={"cinemaIntro" + (phase === "fly" ? " flying" : "")}
      onClick={finish}
      role="presentation"
      aria-hidden="true"
    >
      <div className="cinemaBackdrop" ref={backdropRef}>
        <div className="cinemaBeam" />
        <div className="cinemaVignette" />
      </div>
      <div className="cinemaLogo" ref={logoRef}>
        <svg width="40" height="42" viewBox="0 0 40 42" fill="currentColor">
          <path d="M6 2q-5 0-5 6v26q0 8 8 5l26-14q7-4 0-8L10 3Z" />
          <path d="M9 13l16 8-16 8Z" fill="#110e0e" />
          <path d="M1 13l12-8M1 23l9-6" stroke="#110e0e" strokeWidth="3" />
        </svg>
        <strong>
          CINE<span>POMP</span>
        </strong>
        <i className="cinemaFlare" />
      </div>
    </div>
  );
}
function SiteHeader({ page, go, open, user }) {
  const [scrolled, setScrolled] = use(false);
  useEffect(() => {
    const onScroll = () => {
      const next = window.scrollY > 56;
      setScrolled((prev) => (prev === next ? prev : next));
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  return (
    <header className={scrolled ? "scrolled" : ""}>
      <button className="brand" onClick={() => go("Início")}>
        <svg width="40" height="42" viewBox="0 0 40 42" fill="currentColor">
          <path d="M6 2q-5 0-5 6v26q0 8 8 5l26-14q7-4 0-8L10 3Z" />
          <path d="M9 13l16 8-16 8Z" fill="#110e0e" />
          <path d="M1 13l12-8M1 23l9-6" stroke="#110e0e" strokeWidth="3" />
        </svg>
        CINE<span>POMP</span>
      </button>
      <nav>
        {[
          "Início",
          "Filmes",
          ...(SeriesPage ? ["Séries"] : []),
          "Animes",
          ...(user ? ["Minha lista"] : []),
          "Assistir junto",
          ...(user ? ["Lives"] : []),
        ].map((p) => (
          <button
            key={p}
            aria-current={page === p ? "page" : undefined}
            className={page === p ? "active" : ""}
            onClick={() => go(p)}
          >
            {p === "Assistir junto" ? (
              <UsersRound size={18} />
            ) : (
              React.createElement(
                {
                  Início: House,
                  Filmes: Clapperboard,
                  Animes: Sparkles,
                  Séries: Tv,
                  "Minha lista": ListVideo,
                  Lives: Radio,
                }[p],
                { size: 18, className: "navGlyph", "aria-hidden": true },
              )
            )}
            {p}
          </button>
        ))}
      </nav>
      <div className="tools">
        {user && (
          <button
            title="Novidades, preferências e tempo assistido"
            aria-label="Seu CinePomp"
            onClick={() => open("pulse")}
          >
            <History size={21} />
          </button>
        )}
        <button aria-label="Pesquisar" onClick={() => go("Busca")}>
          <Search />
        </button>
        <i />
        {user ? (
          <button
            className="profile"
            aria-label="Minha conta"
            onClick={() => open("profile")}
          >
            <Avatar n={user.avatar} />
            <ChevronDown size={16} />
          </button>
        ) : (
          <button
            className="profile authEntry"
            aria-label="Entrar ou criar conta"
            onClick={() => open("login")}
          >
            Entrar
          </button>
        )}
      </div>
    </header>
  );
}
function HeroSection({ films, byId, pins, enabled, modal, open, actions }) {
  const {
    heroRef,
    order,
    index,
    fading,
    running,
    setFocused,
    active,
    goTo,
    setPlayingId,
  } = useCarousel(films, pins, enabled);
  const [dustReady, setDustReady] = use(false);
  useEffect(() => {
    let cancel;
    if ("requestIdleCallback" in window) {
      const id = window.requestIdleCallback(() => setDustReady(true), {
        timeout: 1800,
      });
      cancel = () => window.cancelIdleCallback(id);
    } else {
      const id = setTimeout(() => setDustReady(true), 600);
      cancel = () => clearTimeout(id);
    }
    return cancel;
  }, []);
  const featured = useMemo(
    () => order.map((id) => byId.get(id)).filter(Boolean),
    [order, byId],
  );
  const hero = featured[index];
  if (!hero) return null;
  const slide = highlights.indexOf(hero.id);
  const dots = featured.slice(0, Math.min(7, featured.length));
  return (
    <main
      className="hero"
      ref={heroRef}
      onFocus={(e) => setFocused(e.target.matches(":focus-visible"))}
      onBlur={() => setFocused(false)}
      aria-label="Filmes em destaque"
      aria-roledescription="carrossel"
    >
      {featured
        .filter((m, i) =>
          [
            index,
            (index + 1) % featured.length,
            (index + featured.length - 1) % featured.length,
          ].includes(i),
        )
        .map((m) => (
          <img
            className={m.id === hero.id ? "back current" : "back"}
            data-film={m.id}
            key={m.id}
            src={m.backdrop || m.poster}
            onError={(e) => {
              const el = e.currentTarget;
              if (m.poster && el.getAttribute("src") !== m.poster)
                el.src = m.poster;
              else el.hidden = true;
            }}
            onLoad={(e) => {
              e.currentTarget.hidden = false;
            }}
            alt=""
            decoding={m.id === hero.id ? "sync" : "async"}
            fetchPriority={m.id === hero.id ? "high" : "low"}
          />
        ))}
      {active && (
        <HeroPreview movie={hero} fading={fading} onStart={setPlayingId} />
      )}
      {dustReady && !modal && (
        <Suspense fallback={null}>
          <Scene />
        </Suspense>
      )}
      <div className={fading ? "copy fading" : "copy"} key={hero.id}>
        <div className="eyebrow">
          <span>///</span> EM DESTAQUE
        </div>
        <h1
          className={
            hero.title.length > 34
              ? "long"
              : hero.title.length > 26
                ? "medium"
                : ""
          }
        >
          <button onClick={() => open("info", hero)}>
            {slide === 0 ? (
              <>
                Devoradores
                <br />
                de Estrelas
              </>
            ) : (
              hero.title
            )}
          </button>
        </h1>
        <Meta m={hero} />
        <p>{short[slide] || hero.overview}</p>
        {actions(hero)}
      </div>
      {dots.length > 1 && (
        <div className="heroDots" role="tablist" aria-label="Escolher destaque">
          {dots.map((m) => {
            const current = m.id === hero.id;
            return (
              <button
                key={m.id}
                type="button"
                role="tab"
                aria-selected={current}
                aria-label={"Destaque: " + m.title}
                className={
                  "heroDot" +
                  (current ? " active" : "") +
                  (current && running ? " ticking" : "")
                }
                onClick={() => goTo(m.id)}
              >
                <span key={current ? hero.id + String(running) : m.id} />
              </button>
            );
          })}
        </div>
      )}
    </main>
  );
}
function validFilm(m) {
  const strings = (value) =>
    Array.isArray(value) && value.every((s) => typeof s === "string");
  return (
    m &&
    typeof m.id === "string" &&
    !!m.id &&
    typeof m.title === "string" &&
    !!m.title.trim() &&
    strings(m.genres) &&
    (m.versions == null ||
      (Array.isArray(m.versions) &&
        m.versions.length <= 13 &&
        m.versions.every(
          (v) =>
            typeof v?.key === "string" &&
            /^[a-f0-9]{12}$/.test(v.key) &&
            (!v.height || Number.isFinite(v.height)) &&
            (!v.minutes || Number.isFinite(v.minutes)),
        ))) &&
    (m.extra?.cast == null || strings(m.extra.cast)) &&
    (!m.enriched ||
      (m.extra && typeof m.extra === "object" && !Array.isArray(m.extra))) &&
    [
      m.originalTitle,
      m.overview,
      m.poster,
      m.backdrop,
      m.extra?.director,
      m.extra?.saga,
      m.extra?.country,
      m.extra?.trailer,
    ].every((v) => v == null || typeof v === "string") &&
    [m.year, m.rating, m.minutes, m.extra?.certificate].every(
      (v) => v == null || typeof v === "string" || typeof v === "number",
    )
  );
}
// Seleção editorial, vinculada ao ano da edição para não misturar remakes.
const oscars = new Map([
  ["10ebd0afa24b", 2023],
  ["193185f80ebd", 2016],
  ["88d227a0cf6d", 2004],
  ["14980b749f57", 1998],
  ["71a93dbf7703", 2003],
]);
function FilmLobby({ byId, join }) {
  const [rooms, setRooms] = use([]);
  useEffect(() => {
    const controller = new AbortController();
    let timer;
    async function refresh() {
      if (!document.hidden) {
        try {
          const response = await fetch(
            mediaOrigin(location.origin) + "/api/film-rooms",
            { cache: "no-store", signal: controller.signal },
          );
          if (!response.ok) throw Error();
          const rows = await response.json();
          setRooms(rows.filter((r) => /^public-[a-f0-9-]{36}$/.test(r.key)));
        } catch {
          if (!controller.signal.aborted) setRooms(null);
        }
      }
      if (!controller.signal.aborted) timer = setTimeout(refresh, 8000);
    }
    refresh();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, []);
  return (
    <>
      {rooms?.map(({ movie, key, count }) => {
        const m = byId.get(movie);
        return (
          m && (
            <section key={key} className="roomBanner">
              {(m.backdrop || m.poster) && (
                <img alt="" src={m.backdrop || m.poster} />
              )}
              <div>
                <b>
                  <UsersRound size={16} /> Sala pública · {count}/12
                </b>
                <strong>{m.title}</strong>
              </div>
              <button
                className="primary"
                disabled={count >= 12}
                onClick={() => join(m, key)}
              >
                {count >= 12 ? "Lotada" : "Entrar"}
              </button>
            </section>
          )
        );
      })}
      {!rooms && <p>Não foi possível atualizar as salas públicas.</p>}
      <p>
        Escolha um filme e clique em “Assistir junto” para criar uma sala
        privada. Para torná-la pública, use “Opções e sessão” no player.
      </p>
    </>
  );
}
const GENRE_OVERRIDES = new Map([
  ["913c26e8640c", ["Animação", "Família"]],
  ["b42747e9b4ce", ["Animação", "Família", "Aventura", "Comédia"]],
  ["53d6bd41cb23", ["Animação", "Ação", "Aventura"]],
  ["c9b5f7cd81d9", ["Animação", "Família"]],
  ["37da64ed27c7", ["Ação"]],
  ["93df574fc2e6", ["Ação", "Aventura", "Família"]],
  ["c180e27ad599", ["Ação", "Ficção científica"]],
  ["e817287d6fa1", ["Animação", "Família", "Comédia", "Aventura", "Fantasia"]],
  [
    "e21cd09926cd",
    ["Animação", "Família", "Comédia", "Aventura", "Ficção científica"],
  ],
  ["b5f3e7ba55ef", ["Animação", "Família", "Fantasia"]],
  ["bbba48444d1e", ["Animação", "Aventura", "Comédia", "Mistério", "Família"]],
  ["ab11824e7c72", ["Animação", "Aventura", "Comédia", "Família", "Fantasia"]],
  ["ecbc6192fcf5", ["Animação", "Aventura", "Comédia", "Família"]],
  ["b2223fe2e959", ["Animação", "Ficção científica", "Família", "Ação"]],
  ["99adefdce9fe", ["Ação", "Aventura", "Ficção científica"]],
  ["62490ced4f37", ["Ação", "Ficção científica", "Aventura"]],
  ["0ac1edb33a00", ["Terror", "Suspense"]],
]);
function normalizeCatalog(rows) {
  return rows.map((m) => {
    const fixed = GENRE_OVERRIDES.get(m.id);
    if (fixed) return { ...m, genres: fixed };
    if (!Array.isArray(m.genres) || m.genres.length < 2) return m;
    if (m.genres.includes("Animação") && m.genres[0] !== "Animação") {
      return {
        ...m,
        genres: [
          "Animação",
          ...m.genres.filter((g) => g !== "Animação" && g !== "Drama"),
        ],
      };
    }
    return m;
  });
}
function App() {
  const [webItems, replaceWeb] = use([]);
  const [target, setTarget] = use("");
  const [readCatalog] = use(reader); // Compartilha pedidos em curso entre abas do catálogo.
  const [catalog, storeFilms] = use(() =>
    enrich(normalizeCatalog(cachedFilms(validFilm) ?? seed)),
  );
  const [catalogState, catalogStatus] = use("loading");
  const [showFilters, toggleFilters] = use(false);
  // A vitrine recebe as novidades em segundo plano. A sessão usa a edição
  // escolhida no início até o espectador sair do player.
  const [playingCatalog, pinCatalog] = use(null);
  const films = playingCatalog ?? catalog;
  const lastFilms = useRef("");
  const setFilms = (rows) => {
    if (!Array.isArray(rows) || !rows.length) return;
    const valid = rows.filter(validFilm);
    if (!valid.length) return;
    const signature = JSON.stringify(valid);
    if (signature === lastFilms.current) return;
    lastFilms.current = signature;
    const incoming = enrich(normalizeCatalog(valid));
    if (valid.length === rows.length) {
      readCatalog.replace("catalog", rows);
      saveFilms(valid);
      storeFilms(incoming);
      return;
    }
    // Uma resposta parcial não deve apagar os demais títulos.
    storeFilms((previous) => {
      const byId = new Map(previous.map((f) => [f.id, f]));
      for (const f of incoming) byId.set(f.id, f);
      return [...byId.values()];
    });
  };
  const [seriesData, setSeries] = use({ shows: [], checked: 0, issues: [] });
  const [seriesView, setSeriesView] = use({});
  const [animeReset, bumpAnimeReset] = use(0);
  const [readingSeries, setReadingSeries] = use(false);
  const refreshSeries = useCallback(
    async (force = false) => {
      if (document.hidden) return;
      setReadingSeries(true);
      try {
        setSeries(await readCatalog("series", force === true));
      } catch {
        setSeries((old) => ({
          ...old,
          issues: ["Não foi possível atualizar as séries agora."],
        }));
      } finally {
        setReadingSeries(false);
      }
    },
    [readCatalog],
  );
  const seriesIndex = useMemo(() => {
    const map = new Map();
    for (const show of seriesData.shows) {
      for (const ep of show.episodes) {
        map.set(ep.id, {
          ...ep,
          title:
            show.title +
            " · T" +
            ep.season +
            " E" +
            ep.episode +
            " · " +
            ep.title,
          seriesTitle: show.title,
          poster: show.poster,
          backdrop: ep.still || show.backdrop,
          year: show.year,
          genres: ["Série"],
          overview: ep.overview || show.overview,
        });
      }
    }
    return map;
  }, [seriesData]);
  const [animesData, setAnimesData] = use({
    animes: [],
    checked: 0,
    issues: [],
  });
  const [readingAnime, loadAnime] = use(false);
  const refreshAnimes = useCallback(
    async (force = false) => {
      loadAnime(true);
      try {
        setAnimesData(await readCatalog("animes", force));
      } finally {
        loadAnime(false);
      }
    },
    [readCatalog],
  );
  const updateAnime = useCallback(
    (data) => {
      readCatalog.replace("animes", data);
      setAnimesData(data);
    },
    [readCatalog],
  );
  const animeById = useMemo(() => {
    const map = new Map();
    for (const anime of animesData.animes || []) {
      for (const ep of anime.episodes || []) {
        map.set(ep.id, {
          ...ep,
          title: `${anime.title} · ${ep.title}`,
          animeTitle: anime.title,
          animeId: anime.id,
          poster: ep.poster || anime.poster,
          backdrop: ep.backdrop || anime.backdrop || anime.poster,
          genres: ["Anime"],
          isAnime: true,
          roomDirect: !ep.avi,
        });
      }
    }
    return map;
  }, [animesData]);
  const byId = useMemo(() => {
    const map = new Map(films.map((m) => [m.id, m]));
    if (!map.has("a0e9135e88a5") && map.has("c180e27ad599"))
      map.set("a0e9135e88a5", map.get("c180e27ad599"));
    for (const [id, ep] of animeById) {
      if (!map.has(id)) map.set(id, ep);
    }
    for (const [id, ep] of seriesIndex) map.set(id, ep);
    return map;
  }, [films, animeById, seriesIndex]);
  const available = (ids) => ids.map((id) => byId.get(id)).filter(Boolean);
  const picks = useMemo(
    () => selection.map((id) => byId.get(id)).filter(Boolean),
    [byId],
  );
  const genres = useMemo(
    () => [...new Set(films.flatMap((m) => m.genres))].sort(),
    [films],
  );

  const [user, setUser] = use(null),
    [page, setPage] = use(() =>
      location.hash.startsWith("#anime/")
        ? "Animes"
        : location.hash.startsWith("#live/")
          ? "Lives"
          : new URLSearchParams(location.search).has("lista")
            ? "Minha lista"
            : "Início",
    ),
    [modal, show] = use(""),
    [selected, select] = use(seed[7]),
    [genre, filter] = use(""),
    [query, search] = use(""),
    [avatar, choose] = use(0),
    [settings, tab] = use(false),
    [prefs, change] = use(defaults),
    [error, fail] = use(""),
    [busy, wait] = use(false),
    [room, setRoom] = use(""),
    [pending, saveAfter] = use(null);
  useEffect(() => {
    const active = [
      "Séries",
      "Busca",
      "Assistir junto",
      "Minha lista",
    ].includes(page);
    if (!active && !location.hash && !location.search) {
      if (page === "Início" && user?.library?.length && !modal) refreshSeries();
      return;
    }
    if (modal === "play") return;
    refreshSeries();
    const id = setInterval(refreshSeries, 60000);
    document.addEventListener("visibilitychange", refreshSeries);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", refreshSeries);
    };
  }, [page, modal, refreshSeries, user?.id, !!user?.library?.length]);
  const [resolved, resolveSession] = use(false);
  const [monitor, enableMonitor] = use(false);
  const health = useMemo(
    () => (user?.admin && user.id != null ? new Map() : null),
    [user?.id, user?.admin],
  );
  const { reportIssue, playbackSignal, popular } = usePresence(
    monitor,
    modal === "play",
    location.hash && !room.startsWith("public-") ? room : "",
  );
  const film = byId.get(selected.id) || selected;
  const [shelf, patch, warning] = useShelf(user);
  const [shared] = use(() =>
    [
      ...new Set(
        (new URLSearchParams(location.search).get("lista") || "")
          .split(",")
          .filter((id) => /^[a-f0-9]{12}$/.test(id)),
      ),
    ].slice(0, 200),
  );
  const [filters, refine] = use({});
  const [restart, resetPosition] = use(false);
  const epoch = useRef(0);
  const pins = useMemo(
    () => [
      ...new Set([
        ...films
          .filter(
            (m) =>
              shelf.custom?.genres?.some((g) => m.genres.includes(g)) &&
              !shelf[m.id]?.dismiss &&
              shelf[m.id]?.vote !== -1,
          )
          .slice(0, 5)
          .map((m) => m.id),
        ...highlights,
      ]),
    ],
    [films, shelf.custom?.genres],
  );
  const library = new Map((user?.library || []).map((x) => [x.movie, x])),
    status = (m) => state(library.get(m.id), shelf[m.id]);
  const shelfRef = useRef(shelf);
  shelfRef.current = shelf;
  const toggleFavorite = useCallback(
    (id) => {
      if (!user) {
        const movie = byId.get(id);
        if (movie) open("info", movie);
        else open("login");
        return;
      }
      patch(id, { favorite: !shelfRef.current[id]?.favorite });
    },
    [patch, user, byId],
  );
  const keep = films.filter((m) => {
    const s = status(m);
    return s.saved || s.favorite;
  });
  const browseFilms = (mode) => browse(films, status, { mode }, "", "");
  const progress = user
    ? continueWatching(
        [...films, ...animeById.values(), ...seriesIndex.values()],
        status,
      )
    : [];
  const historyItems = user ? browseFilms("history") : [];
  const thisYear = new Date().getFullYear();
  const annual = historyItems.filter(
    (m) => new Date(status(m).stamp).getFullYear() === thisYear,
  );
  const favorites = genres
    .map((g) => [g, annual.filter((m) => m.genres.includes(g)).length])
    .sort((a, b) => b[1] - a[1]);
  const picksForMe = recommend(
    films,
    [
      ...new Set([
        ...films.filter((m) => status(m).vote === 1 || status(m).favorite),
        ...historyItems.filter((m) => status(m).vote !== -1).slice(0, 5),
      ]),
    ],
    status,
  )
    .filter((m) => !status(m).started)
    .slice(0, 10);
  const otherResults = useMemo(
    () =>
      page === "Busca"
        ? findOther(query, webItems, seriesData.shows, animesData.animes)
        : null,
    [page, query, webItems, seriesData, animesData],
  );
  const visible = browse(
    page === "Minha lista" ? keep : films,
    status,
    filters,
    query,
    genre,
  );
  const seriesEpisodes = seriesData.shows.find(
    (s) => s.id === film?.seriesId,
  )?.episodes;
  const next = useMemo(() => {
    if (film?.isSeries) {
      const i = seriesEpisodes?.findIndex((ep) => ep.id === film.id) ?? -1;
      return i >= 0 ? seriesIndex.get(seriesEpisodes[i + 1]?.id) || null : null;
    }
    if (film?.isAnime && film.animeId) {
      const anime = (animesData.animes || []).find(
        (a) => a.id === film.animeId,
      );
      const eps = anime?.episodes || [];
      const idx = eps.findIndex((e) => e.id === film.id);
      if (idx >= 0 && idx + 1 < eps.length) {
        return animeById.get(eps[idx + 1].id) || null;
      }
      return null;
    }
    return (
      films
        .filter(
          (m) =>
            collection(film) &&
            collection(film) === collection(m) &&
            orderBySaga(m, film) > 0 &&
            !status(m).started &&
            status(m).vote !== -1,
        )
        .sort(orderBySaga)[0] ||
      recommend(films, [film], status).find((m) => !status(m).started)
    );
  }, [film, films, animesData, animeById, status, seriesEpisodes, seriesIndex]);
  function mark(m, done) {
    if (!user) return;
    const data = {
      position: 0,
      duration: done ? status(m).duration || m.minutes * 60 || 0 : 0,
    };
    api("save", { movie: m.id, ...data })
      .then(() =>
        patch(m.id, { done: done && !data.duration ? true : undefined }),
      )
      .catch((e) => fail(e.message));
  }
  async function api(route, data) {
    const requestEpoch = ["login", "register", "logout"].includes(route)
      ? ++epoch.current
      : epoch.current;
    const response = await fetch(
      "/api/" + route,
      data
        ? {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(
              route === "save"
                ? { ...data, accountId: data.accountId ?? user?.id }
                : data,
            ),
            keepalive: true,
          }
        : { signal: AbortSignal.timeout(6500) },
    );
    const result = await response.json();
    if (!response.ok) throw Error(result.error || "Tente novamente.");
    if (route === "me") enableMonitor(!!result.monitor);
    if (requestEpoch === epoch.current) {
      if ((user?.id || null) !== (result.user?.id || null)) {
        replaceWeb([]);
        setTarget("");
      }
      setUser(result.user);
    }
    return result.user;
  }
  useEffect(() => {
    api("me")
      .catch(() => fail("Servidor indisponível."))
      .finally(() => resolveSession(true));
  }, []);
  useEffect(() => {
    if (modal === "play") return;
    let cancelled = false;
    async function refresh() {
      if (document.hidden) return;
      try {
        const rows = await readCatalog("catalog");
        if (cancelled) return;
        setFilms(rows);
        catalogStatus(rows.every(validFilm) ? "ready" : "stale");
      } catch {
        if (!cancelled) catalogStatus("stale");
      }
    }
    refresh();
    const timer = setInterval(refresh, 120000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [modal === "play", readCatalog]);
  useEffect(() => {
    if (modal === "play" || page === "Animes") return;
    if (
      page === "Busca" ||
      page === "Assistir junto" ||
      location.hash ||
      location.search ||
      user?.library?.length
    )
      refreshAnimes().catch(() =>
        setAnimesData((old) => ({
          ...old,
          issues: ["Falha ao atualizar os animes."],
        })),
      );
  }, [
    page,
    modal === "play",
    user?.id,
    !!user?.library?.length,
    refreshAnimes,
  ]);
  useEffect(() => {
    function keys(e) {
      if (!modal && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        go("Busca");
      }
    }
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [modal, page]);
  const focusReturn = useRef(null);
  // Só o endereço de entrada pode abrir uma ficha ou sala após a carga remota.
  const entry = useRef(location.href);
  useEffect(() => {
    if (!resolved || !entry.current || entry.current !== location.href) return;
    const linked = byId.get(new URLSearchParams(location.search).get("filme"));
    if (linked && !location.hash) {
      open("info", linked);
      return;
    }
    const [id, key] = location.hash.slice(1).split("/");
    const movie = byId.get(id);
    if (movie && location.hash === "#" + movie.id) {
      open("info", movie);
      return;
    }
    if (movie && /^(public-)?[a-f0-9-]{36}$/.test(key)) {
      entry.current = null;
      select(movie);
      setRoom(key);
      preparePlan(movie);
      show("room");
    }
  }, [films, byId, resolved, user]);
  useEffect(() => {
    if (modal === "play" && resolved && !user) {
      saveAfter({
        type: "play",
        movie: film,
        restart,
        roomKey: location.hash && room ? room : "",
      });
      pinCatalog(null);
      show("login");
      fail("");
    }
  }, [modal, resolved, user, film, restart, room]);
  function open(type, m = film, opts = {}) {
    entry.current = null;
    if (
      !user &&
      !opts.authorized &&
      (type === "play" ||
        type === "info" ||
        type === "room" ||
        type === "pulse")
    ) {
      if (!modal) focusReturn.current = document.activeElement;
      if (type === "pulse") {
        saveAfter(null);
      } else {
        saveAfter({
          type,
          movie: m,
          restart: !!opts.restart,
          roomKey: opts.roomKey ?? (location.hash && room ? room : ""),
        });
      }
      pinCatalog(null);
      select(m);
      show("login");
      fail("");
      choose(0);
      tab(false);
      return;
    }
    if (type === "login" || type === "register") {
      if (!opts.keepPending) saveAfter(null);
    } else if (type !== "play") {
      saveAfter(null);
    }
    pinCatalog(type === "play" ? films : null);
    if (!modal) focusReturn.current = document.activeElement;
    resetPosition(!!opts.restart);
    select(m);
    if (type === "info" || type === "room") preparePlan(m);
    if (type === "info") history.replaceState(null, "", "/?filme=" + m.id);
    if (type === "info") document.querySelector("dialog")?.scrollTo(0, 0);
    show(type);
    fail("");
    choose(user?.avatar || 0);
    tab(false);
    change(user?.preferences || defaults);
  }
  function close() {
    entry.current = null;
    pinCatalog(null);
    const back = focusReturn.current;
    focusReturn.current = null;
    requestAnimationFrame(() => {
      if (back?.isConnected) back.focus({ preventScroll: true });
    });
    show("");
    fail("");
    saveAfter(null);
    if (new URLSearchParams(location.search).has("filme"))
      history.replaceState(null, "", "/");
    if (location.hash && page !== "Lives") history.replaceState(null, "", "/");
  }
  const scroll = useRef(new Map());
  function go(p, destination = "") {
    if (!user && (p === "Lives" || p === "Minha lista")) {
      open("login");
      return;
    }
    if (p === "Séries") setSeriesView({ id: destination });
    if (p === "Animes") bumpAnimeReset((n) => n + 1);
    toggleFilters(false);
    setTarget(destination);
    scroll.current.set(page, window.scrollY);
    close();
    if (page === "Lives" && p !== page) history.replaceState(null, "", "/");
    if (p === "Lives" && destination)
      history.replaceState(null, "", "#live/" + destination);
    search("");
    filter("");
    refine({});
    setPage(p);
    requestAnimationFrame(() =>
      window.scrollTo(
        0,
        destination || p === page ? 0 : scroll.current.get(p) || 0,
      ),
    );
  }
  function save(m) {
    if (!user) {
      saveAfter({ type: "save", movie: m });
      open("register", m, { keepPending: true });
      return;
    }
    api("save", { movie: m.id, saved: !status(m).saved }).catch((e) =>
      fail(e.message),
    );
  }
  function together(m) {
    entry.current = null;
    const key = crypto.randomUUID();
    if (!user) {
      saveAfter({ type: "room", movie: m, roomKey: key });
      open("login", m, { keepPending: true });
      return;
    }
    setRoom(key);
    history.replaceState(null, "", "#" + m.id + "/" + key);
    open("room", m);
  }
  async function submit(e) {
    e.preventDefault();
    wait(true);
    fail("");
    try {
      const values = Object.fromEntries(new FormData(e.currentTarget));
      if (typeof values.email === "string") values.email = values.email.trim();
      const authMode = modal === "profile" ? "save" : modal;
      const signedUser = await api(authMode, {
        ...values,
        avatar,
        ...(modal === "profile" ? { preferences: prefs } : {}),
      });
      if (modal !== "profile" && pending && signedUser) {
        const intent = pending;
        saveAfter(null);
        if (intent.type === "save") {
          await api("save", {
            movie: intent.movie.id,
            saved: true,
            accountId: signedUser.id,
          });
          close();
          return;
        }
        if (intent.roomKey) {
          setRoom(intent.roomKey);
          history.replaceState(
            null,
            "",
            "/#" + intent.movie.id + "/" + intent.roomKey,
          );
        }
        if (intent.type === "play") {
          open("play", intent.movie, {
            authorized: true,
            restart: intent.restart,
          });
          return;
        }
        if (intent.type === "info") {
          open("info", intent.movie, { authorized: true });
          return;
        }
        if (intent.type === "room") {
          open("room", intent.movie, { authorized: true });
          return;
        }
      }
      close();
    } catch (e) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  function card(m, rank) {
    const s = status(m);
    if (m.isAnime || m.isSeries)
      return (
        <ResumeCard
          key={m.id}
          movie={m}
          entry={s}
          play={(ep) => {
            setRoom("");
            history.replaceState(null, "", "/");
            open("play", ep, { roomKey: "" });
          }}
        />
      );
    return (
      <Preview
        favorite={user ? s.favorite : false}
        toggleFavorite={user ? toggleFavorite : null}
        key={m.id}
        movie={m}
        open={open}
        disabled={!!modal}
      >
        {rank && <span className="chartRank">{rank}</span>}
        {user && !!s.saved && <Bookmark className="flag" fill="currentColor" />}
        <span className="hover">
          <Play fill="white" />
          <span className="quickMeta">
            {m.qualityHeight > 0 ? m.qualityHeight + "p · " : ""}
            {m.minutes ? m.minutes + " min · " : ""}
            {m.rating ? "★ " + m.rating : "Sem nota"}
            <br />
            {m.genres.slice(0, 2).join(" · ")}
          </span>
        </span>
        {user && s.done && <span className="seenMovie">✓ Assistido</span>}
        {user && s.resume && <progress value={s.position} max={s.duration} />}
      </Preview>
    );
  }
  function actions(m, detail = false) {
    const Saved = status(m).saved ? Check : Plus;
    return (
      <div className="actions">
        <button
          className="primary"
          onPointerEnter={() => preparePlan(m)}
          onFocus={() => preparePlan(m)}
          onClick={() => open("play", m)}
        >
          <Play size={21} fill="currentColor" />
          {progress.includes(m) ? "Continuar" : "Assistir agora"}
        </button>
        {user && (
          <button
            className="secondary"
            aria-pressed={!!status(m).saved}
            onClick={() => save(m)}
          >
            <Saved />
            Minha lista
          </button>
        )}
        {detail && status(m).resume && (
          <button
            className="secondary"
            onClick={() => open("play", m, { restart: true })}
          >
            Do início
          </button>
        )}
        {detail && (
          <button className="secondary" onClick={() => together(m)}>
            <UsersRound />
            Assistir junto
          </button>
        )}
      </div>
    );
  }
  if (!resolved)
    return (
      <main className="loadingCorp" aria-busy="true">
        <strong>
          CINE<span>POMP</span>
        </strong>
        <span role="status">Carregando sua biblioteca…</span>
        <div />
      </main>
    );
  const home = page === "Início";
  return (
    <>
      <CinemaIntro />
      {modal !== "play" && (
        <>
          <div className="scrollProgress" aria-hidden="true" />
          <SiteHeader page={page} go={go} open={open} user={user} />
        </>
      )}
      {page === "Lives" ? (
        user ? (
          <Suspense fallback={<p role="status">Carregando lives…</p>}>
            <Lives
              key={(user?.id || "guest") + ":" + target}
              webItems={webItems}
              replaceWeb={replaceWeb}
              initialKey={target}
              identity={user ? { name: user.name, avatar: user.avatar } : null}
            />
          </Suspense>
        ) : (
          <main className="catalog memberGate">
            <center>
              <h1>Lives exclusivas para membros</h1>
              <p>
                Entre ou crie uma conta gratuita no CinePomp para acompanhar e
                participar das lives.
              </p>
              <div className="actions" style={{ justifyContent: "center" }}>
                <button className="primary" onClick={() => open("login")}>
                  Entrar
                </button>
                <button className="secondary" onClick={() => open("register")}>
                  Criar conta
                </button>
              </div>
            </center>
          </main>
        )
      ) : page === "Séries" && SeriesPage ? (
        <Suspense fallback={<p role="status">Carregando séries…</p>}>
          <SeriesPage
            data={seriesData}
            busy={readingSeries}
            refresh={() => refreshSeries(true)}
            view={seriesView}
            setView={setSeriesView}
            status={status}
            user={user}
            patch={patch}
            shelf={shelf}
            mark={mark}
            login={() => open("login")}
            play={(ep) => {
              setRoom("");
              if (location.hash) history.replaceState(null, "", "/");
              open("play", seriesIndex.get(ep.id), { roomKey: "" });
            }}
            together={(ep) => together(seriesIndex.get(ep.id))}
            onClose={() => go("Início")}
          />
        </Suspense>
      ) : page === "Instalar" && InstallPage ? (
        <Suspense fallback={<p role="status">Carregando instruções…</p>}>
          <InstallPage onClose={() => go("Início")} />
        </Suspense>
      ) : page === "Animes" ? (
        <Suspense fallback={<p role="status">Carregando animes…</p>}>
          <Animes
            key={target + ":" + animeReset}
            initialId={target}
            refresh={refreshAnimes}
            shelf={shelf}
            patch={patch}
            mark={mark}
            user={user}
            animesData={animesData}
            onAnimesChange={updateAnime}
            onRequireLogin={() => open("login")}
            onClose={() => go("Início")}
            onWatch={(episode) => {
              const ep = animeById.get(episode.id) || episode;
              setRoom("");
              if (location.hash) history.replaceState(null, "", "/");
              open("play", ep, { roomKey: "" });
            }}
            onWatchTogether={(episode) => {
              const ep = animeById.get(episode.id) || episode;
              const key = crypto.randomUUID();
              setRoom(key);
              history.replaceState(null, "", "/#" + ep.id + "/" + key);
              open("room", ep, { roomKey: key });
            }}
          />
        </Suspense>
      ) : home ? (
        <>
          <HeroSection
            films={films}
            byId={byId}
            pins={pins}
            enabled={resolved && page === "Início" && !modal}
            modal={modal}
            open={open}
            actions={actions}
          />
          <Rows custom={shelf.custom} shelf={shelf}>
            <Row
              name="Continuar assistindo"
              Icon={History}
              items={user ? progress : []}
              card={card}
            />
            <Row
              name="Minha lista"
              Icon={Bookmark}
              items={user ? keep : []}
              card={card}
              more={() => go("Minha lista")}
            />
            <Row
              group="Recomendações"
              name={
                historyItems[0]
                  ? "Porque você assistiu a " + historyItems[0].title
                  : "Para você"
              }
              Icon={Star}
              items={
                historyItems[0]
                  ? recommend(films, [historyItems[0]], status)
                      .filter((m) => !status(m).started)
                      .slice(0, 8)
                  : picksForMe
              }
              card={card}
            />
            {historyItems[0] && (
              <Row
                name="Para você"
                Icon={Star}
                items={picksForMe.filter(
                  (m) =>
                    !historyItems[0].genres.some((g) => m.genres.includes(g)),
                )}
                card={card}
              />
            )}
            <Row
              name="Em até 90 minutos"
              Icon={History}
              items={films
                .filter(
                  (m) =>
                    m.minutes &&
                    m.minutes <= 90 &&
                    !status(m).started &&
                    !status(m).dismiss &&
                    status(m).vote !== -1,
                )
                .slice(0, 10)}
              card={card}
            />
            <Row
              name="Seus gêneros favoritos"
              Icon={Star}
              items={films
                .filter(
                  (m) =>
                    shelf.custom?.genres?.some((g) => m.genres.includes(g)) &&
                    !status(m).started &&
                    !status(m).dismiss &&
                    status(m).vote !== -1,
                )
                .slice(0, 12)}
              card={card}
            />
            <Row
              name="Em alta · 7 dias"
              Icon={Flame}
              items={available(popular)}
              card={card}
            />
            <Row
              name="Em alta no mundo · TMDB"
              Icon={Flame}
              items={films
                .filter((m) => m.worldRank)
                .sort((a, b) => a.worldRank - b.worldRank)
                .slice(0, 10)}
              card={card}
            />
            <Row
              name="Vencedores do Oscar"
              Icon={Star}
              items={films.filter((m) => oscars.get(m.id) === Number(m.year))}
              card={card}
            />
            <Row
              name="Seleção CinePomp"
              Icon={Flame}
              items={picks}
              card={card}
              more={() => go("Filmes")}
            />
            <Row
              name="Adicionados recentemente"
              Icon={Clapperboard}
              items={films.slice(0, 14)}
              card={card}
            />
            <Row
              name="Top 10 por nota"
              Icon={Star}
              items={films
                .filter((m) => Number(m.rating) > 0)
                .sort(rating)
                .slice(0, 10)}
              card={card}
            />
            <Row
              name="Histórico"
              Icon={History}
              items={historyItems.slice(0, 12)}
              card={card}
              more={() => {
                go("Filmes");
                refine({ mode: "history" });
              }}
            />
            {[
              ["Ação", Orbit],
              ["Animação", Popcorn],
              ["Aventura", Ticket],
              ["Drama", Clapperboard],
            ].map(([g, Icon]) => (
              <Row
                name={g}
                Icon={Icon}
                items={films.filter((m) => m.genres[0] === g)}
                key={g}
                card={card}
                more={() => {
                  go("Filmes");
                  filter(g);
                }}
              />
            ))}
          </Rows>
        </>
      ) : (
        <main className="catalog">
          <h2>{page}</h2>
          {page === "Minha lista" && (
            <LibraryTools
              key={user?.id || "guest"}
              {...{ user, shelf, byId, patch, open }}
              shared={shared.filter((id) => byId.has(id))}
            />
          )}
          {page === "Assistir junto" &&
            !modal &&
            (user ? (
              <FilmLobby
                byId={byId}
                join={(m, key) => {
                  setRoom(key);
                  history.replaceState(null, "", "/#" + m.id + "/" + key);
                  preparePlan(m);
                  open("play", m);
                }}
              />
            ) : (
              <p>
                Entre ou crie uma conta para ver as salas públicas em andamento
                e assistir junto com amigos.
              </p>
            ))}
          <datalist id="suggestions">
            {query &&
              visible
                .slice(0, 7)
                .map((m) => <option key={m.id} value={m.title} />)}
          </datalist>
          <div className="filters">
            <label>
              <Search />
              <input
                list="suggestions"
                autoFocus={page === "Busca"}
                placeholder={
                  page === "Busca"
                    ? "Filmes, séries, animes e lives"
                    : "Buscar pelo título do filme"
                }
                aria-label="Buscar no catálogo"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
            </label>
            <select
              aria-label="Gênero"
              value={genre}
              onChange={(e) => filter(e.target.value)}
            >
              <option value="">Todos os gêneros</option>
              {genres.map((g) => (
                <option key={g}>{g}</option>
              ))}
            </select>
            <button
              className="secondary"
              disabled={!visible.length}
              onClick={() =>
                open(
                  "info",
                  visible[Math.floor(Math.random() * visible.length)],
                )
              }
            >
              <Dices />
              Surpreenda-me
            </button>
          </div>
          <button
            className="toggleFilters"
            aria-controls="catalogFilters"
            aria-expanded={showFilters}
            onClick={() => toggleFilters(!showFilters)}
          >
            {showFilters ? "Fechar filtros" : "Filtros e ordenação"}
            {Object.values(filters).some(Boolean) ? " •" : ""}{" "}
            <ChevronDown size={16} />
          </button>
          <div
            id="catalogFilters"
            className={
              showFilters ? "catalogFilters expanded" : "catalogFilters"
            }
          >
            <Explore
              {...{
                genres,
                filters,
                set: refine,
                genre,
                filter,
                query,
                search,
                shelf,
                patch,
                films: visible,
                open,
              }}
            />
            <Filters
              value={filters}
              set={refine}
              films={films}
              reset={() => {
                search("");
                filter("");
                refine({});
              }}
            />
          </div>
          {page === "Busca" &&
            query &&
            (catalogState === "stale" ||
              animesData.issues?.length > 0 ||
              seriesData.issues?.length > 0) && (
              <p role="status">
                Algumas fontes não foram atualizadas. Os resultados podem estar
                incompletos.
              </p>
            )}
          {otherResults && (
            <CrossSearch
              key={query}
              results={otherResults}
              openVideo={(key) => go("Lives", key)}
              openSeries={(id) => go("Séries", id)}
              openAnime={(id) => go("Animes", id)}
            />
          )}
          {otherResults && visible.length > 0 && (
            <h3>Filmes · {visible.length}</h3>
          )}
          {filters.mode === "history" && (
            <p>
              {visible.length} títulos no histórico ·{" "}
              {visible.filter((m) => status(m).done).length} concluídos
              {annual.length > 0 && (
                <span className="yearStats">
                  Seu {thisYear} · {annual.length} títulos vistos pela última
                  vez neste ano
                  {favorites[0]?.[1] > 0
                    ? " · Gênero mais visto: " + favorites[0][0]
                    : ""}
                </span>
              )}
            </p>
          )}
          <div className="grid">
            {visible.map((m) =>
              page === "Assistir junto"
                ? React.cloneElement(card(m), { onClick: () => together(m) })
                : card(m),
            )}
          </div>
          {!visible.length && !otherResults && (
            <center>
              <p>
                {page === "Minha lista" && !keep.length
                  ? "Salve seus filmes favoritos para assistir depois."
                  : page === "Busca"
                    ? readingSeries ||
                      readingAnime ||
                      catalogState === "loading"
                      ? "Buscando…"
                      : "Nenhum resultado encontrado."
                    : "Nenhum filme encontrado."}
              </p>
              <button
                className="primary"
                onClick={() =>
                  page === "Minha lista" && !user ? open("login") : go("Filmes")
                }
              >
                {page === "Minha lista" && !user ? "Entrar" : "Explorar filmes"}
              </button>
            </center>
          )}
        </main>
      )}
      {user && (
        <EventNotice
          items={webItems}
          replace={replaceWeb}
          hidden={
            !!modal ||
            (page === "Lives" && !!location.hash) ||
            (page === "Animes" && !!location.hash)
          }
          open={(key) => go("Lives", key)}
        />
      )}
      <footer>
        <details>
          <summary>Créditos do catálogo</summary>
          <a
            href="https://www.themoviedb.org/"
            target="_blank"
            rel="noopener noreferrer"
          >
            <img width="90" src="/tmdb.svg" alt="TMDB" />
          </a>
          <p>
            This product uses the TMDB API but is not endorsed or certified by
            TMDB.
          </p>
          <small>
            Dados complementares de Cinemeta e fichas revisadas pelo CinePomp.
          </small>
        </details>
        {user?.admin && (
          <button onClick={() => open("admin")}>Administração</button>
        )}
        <button onClick={() => window.scrollTo(0, 0)}>Voltar ao topo ↑</button>
        {warning} CinePomp ·{" "}
        {catalogState === "loading"
          ? "Atualizando catálogo…"
          : films.length +
            " filmes" +
            (catalogState === "stale"
              ? " · última versão disponível"
              : "")}{" "}
        ·{" "}
        <a href="/drive.html" style={{ color: "inherit" }}>
          Google Drive
        </a>
      </footer>
      {modal === "play" && user ? (
        <Suspense
          fallback={
            <div className="player">
              <p role="status">Preparando player…</p>
              <button onClick={close}>Voltar</button>
            </div>
          }
        >
          <Player
            health={health}
            key={film.id + ":" + (user?.id ?? "guest")}
            movie={film}
            switchFilm={(id, nextRoom) => {
              const m = byId.get(id);
              if (m && m.id !== film.id) {
                const targetRoom = nextRoom || room;
                if (nextRoom) setRoom(nextRoom);
                history.replaceState(
                  null,
                  "",
                  targetRoom ? "/#" + id + "/" + targetRoom : "/",
                );
                open("play", m);
              }
            }}
            reportIssue={reportIssue}
            playbackSignal={playbackSignal}
            identity={user ? { name: user.name, avatar: user.avatar } : null}
            extras={{
              intro: film.extra?.intro,
              credits: film.extra?.credits,
              ...shelf[film.id],
            }}
            options={shelf.options || {}}
            patch={patch}
            films={films}
            episodes={
              film?.isSeries
                ? seriesEpisodes || []
                : film?.isAnime && film.animeId
                  ? (animesData.animes || []).find((a) => a.id === film.animeId)
                      ?.episodes || []
                  : []
            }
            next={next}
            advance={() => {
              if (next) open("play", next);
            }}
            room={location.hash ? room : ""}
            preferences={user?.preferences || defaults}
            start={
              user &&
              !(location.hash && room) &&
              !shelf.options?.private &&
              !restart &&
              status(film).resume
                ? status(film).position
                : 0
            }
            onSave={(data) => {
              if (shelf.options?.private) return;
              if (!user) return;
              if (shelf[film.id]?.done != null)
                patch(film.id, { done: undefined });
              api("save", { movie: film.id, ...data }).catch(() =>
                fail("Não foi possível salvar o progresso."),
              );
            }}
            close={close}
          />
        </Suspense>
      ) : (
        modal && (
          <Modal close={close}>
            {modal === "pulse" ? (
              <Pulse {...{ shelf, films, patch, open, genres }} />
            ) : ["security", "recover"].includes(modal) ? (
              <Security
                recover={modal === "recover"}
                finish={() => {
                  epoch.current++;
                  replaceWeb([]);
                  setTarget("");
                  setUser(null);
                  open("login");
                }}
              />
            ) : modal === "admin" ? (
              user?.admin && (
                <Dashboard films={films} update={setFilms} health={health} />
              )
            ) : modal === "info" ? (
              <>
                <ModalPreview key={film.id} movie={film} />
                <div className="pad">
                  <h2>{film.title}</h2>
                  <Meta m={film} />
                  <p>{film.overview}</p>
                  {actions(film, true)}
                  <ListChoice
                    key={"choice" + film.id}
                    film={film}
                    entry={status(film)}
                    patch={patch}
                    lists={shelf.custom?.lists || []}
                  />
                  <Editorial
                    key={film.id}
                    film={film}
                    films={films}
                    entry={status(film)}
                    open={open}
                    patch={patch}
                  />
                  <Details
                    film={film}
                    entry={status(film)}
                    patch={patch}
                    history={mark}
                    related={recommend(films, [film], status).slice(0, 3)}
                    open={open}
                  />
                </div>
              </>
            ) : modal === "room" ? (
              <div className="pad">
                <h2>Assistir junto</h2>
                <p>{film.title}</p>
                <input
                  aria-label="Convite"
                  readOnly
                  value={location.href}
                  onFocus={(e) => e.target.select()}
                />
                <button
                  className="secondary"
                  onClick={async (e) => {
                    const btn = e.currentTarget;
                    try {
                      await navigator.clipboard.writeText(location.href);
                      btn.textContent = "Convite copiado";
                    } catch {
                      fail("Selecione e copie o link acima.");
                    }
                  }}
                >
                  <Copy />
                  Copiar convite
                </button>
                <Schedule
                  film={film}
                  friends={shelf.options?.friends || []}
                  patch={patch}
                />
                <button className="primary" onClick={() => open("play", film)}>
                  <Play />
                  Entrar na sala
                </button>
              </div>
            ) : (
              <form onSubmit={submit} className="pad">
                {modal === "profile" && (
                  <div className="tabs">
                    <button
                      type="button"
                      aria-pressed={!settings}
                      onClick={() => tab(false)}
                    >
                      Perfil
                    </button>
                    <button
                      type="button"
                      aria-pressed={settings}
                      onClick={() => tab(true)}
                    >
                      Configurações
                    </button>
                  </div>
                )}
                {(modal === "login" || modal === "register") && (
                  <div className="tabs authTabs" role="tablist">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={modal === "login"}
                      aria-pressed={modal === "login"}
                      onClick={() => open("login", film, { keepPending: true })}
                    >
                      Entrar
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={modal === "register"}
                      aria-pressed={modal === "register"}
                      onClick={() =>
                        open("register", film, { keepPending: true })
                      }
                    >
                      Criar conta
                    </button>
                  </div>
                )}
                {pending && (modal === "login" || modal === "register") && (
                  <div className="authIntent" role="status">
                    {(pending.movie.poster || pending.movie.backdrop) && (
                      <img
                        src={pending.movie.poster || pending.movie.backdrop}
                        alt=""
                      />
                    )}
                    <div>
                      <span className="authIntentLabel">
                        {pending.type === "save"
                          ? "Minha lista"
                          : pending.type === "room"
                            ? "Assistir junto"
                            : pending.type === "info"
                              ? "Exclusivo para membros"
                              : "Acesso para membros"}
                      </span>
                      <strong>{pending.movie.title}</strong>
                      <small>
                        {pending.type === "save"
                          ? "Entre ou crie uma conta para salvar este filme."
                          : pending.type === "room"
                            ? "Entre ou crie uma conta para entrar na sala."
                            : pending.type === "info"
                              ? "Entre ou crie uma conta para ver detalhes e assistir."
                              : "Entre ou crie uma conta para assistir agora."}
                      </small>
                    </div>
                  </div>
                )}
                <div className="profileFields" hidden={settings}>
                  {modal === "login" ? (
                    <Suspense fallback={<div className="bot" />}>
                      <Scene bot />
                    </Suspense>
                  ) : (
                    <div
                      className="mascotPreview"
                      key={avatar}
                      role="img"
                      aria-label={"Prévia de " + avatars[avatar]}
                    >
                      <Avatar n={avatar} />
                    </div>
                  )}
                  <h2>
                    {modal === "profile"
                      ? "Meu perfil"
                      : modal === "register"
                        ? "Criar conta"
                        : "Entrar no CinePomp"}
                  </h2>
                  {modal !== "login" && (
                    <>
                      <small>
                        Escolha seu avatar · <b>{avatars[avatar]}</b>
                      </small>
                      <div className="avatars">
                        {avatars.map((name, n) => (
                          <button
                            type="button"
                            key={name}
                            aria-label={name}
                            aria-pressed={avatar === n}
                            onClick={() => choose(n)}
                          >
                            <Avatar n={n} />
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                  {modal !== "login" && (
                    <label className="nickname">
                      Apelido
                      <input
                        defaultValue={user?.name}
                        onInvalid={() => tab(false)}
                        name="name"
                        required
                        maxLength={32}
                        placeholder="Como quer ser chamado?"
                        aria-label="Apelido"
                      />
                    </label>
                  )}
                  {modal !== "profile" && (
                    <>
                      <input
                        required
                        type="email"
                        name="email"
                        autoComplete="email"
                        placeholder="E-mail"
                        aria-label="E-mail"
                      />
                      <input
                        name="password"
                        type="password"
                        required
                        autoComplete={
                          modal === "login"
                            ? "current-password"
                            : "new-password"
                        }
                        minLength={8}
                        maxLength={128}
                        placeholder="Senha (mínimo 8 caracteres)"
                        aria-label="Senha"
                      />
                    </>
                  )}
                </div>
                {settings && (
                  <div className="pref">
                    <h2>Reprodução</h2>
                    <small>
                      Os filmes são sempre reproduzidos na qualidade original do
                      arquivo disponível no catálogo.
                    </small>
                    <label>
                      Volume inicial · {prefs.volume}%
                      <input
                        type="range"
                        min="0"
                        max="100"
                        value={prefs.volume}
                        onChange={(e) =>
                          change({ ...prefs, volume: +e.target.value })
                        }
                      />
                    </label>
                    <label>
                      Velocidade inicial
                      <select
                        value={prefs.speed}
                        onChange={(e) =>
                          change({ ...prefs, speed: +e.target.value })
                        }
                      >
                        {speeds.map((n) => (
                          <option value={n} key={n}>
                            {n}×
                          </option>
                        ))}
                      </select>
                    </label>
                    <small>
                      Nas salas, a velocidade fica em 1× para manter a
                      sincronização.
                    </small>
                    <button type="button" onClick={() => change(defaults)}>
                      Restaurar padrões
                    </button>
                  </div>
                )}
                <button className="primary" disabled={busy}>
                  {modal === "login"
                    ? "Entrar"
                    : modal === "register"
                      ? "Criar conta"
                      : "Salvar alterações"}
                  <ArrowRight />
                </button>
                {modal === "profile" ? (
                  <button
                    type="button"
                    onClick={async () => {
                      await api("logout", {});
                      forgetLiveHost();
                      go("Início");
                    }}
                  >
                    <LogOut />
                    Sair da conta
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      open(modal === "register" ? "login" : "register", film, {
                        keepPending: true,
                      })
                    }
                  >
                    {modal === "register"
                      ? "Já tenho uma conta"
                      : "Criar conta"}
                  </button>
                )}
                {modal === "profile" && user?.admin && (
                  <button type="button" onClick={() => open("admin")}>
                    Administração do CinePomp
                  </button>
                )}
                {modal === "profile" && (
                  <button type="button" onClick={() => open("security")}>
                    Segurança e sessões
                  </button>
                )}
                {modal === "login" && (
                  <button type="button" onClick={() => open("recover")}>
                    Recuperar acesso com código
                  </button>
                )}
              </form>
            )}
            {error && <p role="alert">{error}</p>}
          </Modal>
        )
      )}
      {error && !modal && (
        <button className="toast" onClick={() => fail("")}>
          {error} ×
        </button>
      )}
    </>
  );
}
class Recovery extends React.Component {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error, info) {
    console.error("CineCorp render error:", error, info?.componentStack);
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main
        role="alert"
        style={{
          maxWidth: 560,
          margin: "16vh auto",
          padding: "32px 24px",
          textAlign: "center",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 16,
        }}
      >
        <h1 style={{ margin: 0 }}>Não foi possível exibir esta tela.</h1>
        <p style={{ margin: 0, color: "#b6b1c2" }}>
          Você pode tentar novamente ou voltar ao catálogo.
        </p>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "center",
            gap: 16,
            marginTop: 8,
          }}
        >
          <button
            className="primary"
            onClick={() => this.setState({ failed: false })}
          >
            Tentar novamente
          </button>
          <a
            href="/"
            style={{
              color: "#ffb09c",
              fontWeight: 700,
              textDecoration: "underline",
              textUnderlineOffset: 4,
            }}
          >
            Voltar ao catálogo
          </a>
        </div>
      </main>
    );
  }
}
createRoot(document.querySelector("#root")).render(
  <Recovery>
    <App />
  </Recovery>,
);
