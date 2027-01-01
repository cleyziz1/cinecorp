import { connectLive } from "./liveConnection";
import React, {
  useState,
  useRef,
  useEffect,
  createContext,
  useContext,
} from "react";
import {
  Plus,
  Play,
  ChevronUp,
  ChevronDown,
  Trash2,
  ListVideo,
  SkipForward,
  UsersRound,
} from "lucide-react";
import { liveKey, liveSource } from "./live";
import { mediaOrigin, portrait } from "./settings";

export const Session = createContext(null);
const offline = { role: "lobby", key: "", count: 0, connected: false };
export function useLiveRoom(restore, identity = null) {
  const [room, setRoom] = useState(offline);
  const [notice, notify] = useState("");
  const socket = useRef(null);
  const clock = useRef({});
  const idRef = useRef(identity);
  idRef.current = identity;
  function send(msg) {
    const withIdentity =
      (msg.type === "open" ||
        msg.type === "join" ||
        msg.type === "update" ||
        msg.type === "resume" ||
        msg.type === "resumeHost") &&
      idRef.current
        ? { ...msg, identity: idRef.current }
        : msg;
    socket.current?.send(withIdentity);
  }
  useEffect(() => {
    const connection = connectLive(
      mediaOrigin(location.origin).replace(/^http/, "ws") + "/api/live-room",
      clock,
      setRoom,
      notify,
      restore,
      () => idRef.current,
    );
    socket.current = connection;
    return () => connection.dispose();
  }, []);
  return { room, send, clock, notice, notify };
}

function Title({ item }) {
  const { id, provider, channel, video } = liveSource(item);
  const [info, setInfo] = useState(null);
  useEffect(() => {
    if (!id) return;
    const abort = new AbortController();
    fetch(
      "https://www.youtube.com/oembed?format=json&url=" +
        encodeURIComponent("https://www.youtube.com/watch?v=" + id),
      { signal: abort.signal, credentials: "omit" },
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((v) => {
        if (v?.title) setInfo({ id, title: v.title });
      })
      .catch(() => {});
    return () => abort.abort();
  }, [id]);
  const name = id
    ? info?.id === id
      ? info.title
      : id
    : channel || "Vídeo " + video;
  return (
    <span className="queueTitle">
      <small>{provider}</small>
      <strong title={name}>{name}</strong>
    </span>
  );
}

function ResumeHost({ room, send }) {
  return (
    <button
      className="primary"
      disabled={!room.connected}
      onClick={() => send({ type: "resumeHost", session: room.session })}
    >
      Reconectar como anfitrião
    </button>
  );
}

export function Lobby({ room, send }) {
  return room.key ? (
    <section className="roomBanner">
      {liveSource(room.key).id && (
        <img
          alt=""
          src={"https://i.ytimg.com/vi/" + room.key + "/mqdefault.jpg"}
          referrerPolicy="no-referrer"
          onError={(e) => {
            e.currentTarget.hidden = true;
          }}
        />
      )}
      <div>
        <b>
          <UsersRound size={16} /> Sala pública · {room.count}/12
        </b>
        <Title item={room.key} />
      </div>
      {room.canResume ? (
        <ResumeHost room={room} send={send} />
      ) : (
        <button
          className="primary"
          disabled={room.recovering || room.count >= 12}
          onClick={() => send({ type: "join", key: room.key })}
        >
          {room.recovering
            ? "Reconectando…"
            : room.count >= 12
              ? "Lotada"
              : "Entrar"}
        </button>
      )}
    </section>
  ) : null;
}

export function Queue() {
  const { current, items, update, play, room, send, notice, notify } =
    useContext(Session);
  const [error, fail] = useState("");
  const guest = room.role === "guest",
    host = room.role === "host",
    canAdd = !guest || room.canQueue !== false;
  const members = Array.isArray(room.members) ? room.members : [];
  const guests = members.filter((m) => m.role === "guest");
  const allAllowed = guests.length > 0 && guests.every((m) => m.canQueue);
  function move(i, offset) {
    const list = items.slice();
    const [entry] = list.splice(i, 1);
    list.splice(i + offset, 0, entry);
    update(list);
  }
  function add(e) {
    e.preventDefault();
    const field = e.currentTarget.elements.url;
    const key = liveKey(field.value);
    if (!key) return fail("Use um link do YouTube, da Twitch ou do Kick.");
    if (current === key) return fail("Já está em reprodução.");
    if (items.includes(key)) return fail("Este item já está na fila.");
    if (items.length >= 20) return fail("A fila aceita até 20 itens.");
    if (guest) send({ type: "addQueue", key });
    else update([...items, key]);
    field.value = "";
    fail("");
    field.focus();
  }
  return (
    <aside className="liveQueue" aria-label="Fila de reprodução">
      <div className="queueHead">
        <h2>
          <ListVideo size={21} />
          Fila <small>{items.length}</small>
        </h2>
        {!guest && (
          <button disabled={!items.length} onClick={() => play(0)}>
            Próximo <SkipForward size={16} />
          </button>
        )}
      </div>
      {canAdd && (
        <form onSubmit={add}>
          <input
            name="url"
            aria-label="Link para adicionar à fila"
            placeholder="Cole outro link"
            required
            onChange={() => fail("")}
          />
          <button
            className="primary"
            aria-label="Adicionar à fila"
            title="Adicionar à fila"
          >
            <Plus size={21} />
          </button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
      <ol>
        {items.map((item, i) => (
          <li key={item}>
            {guest ? (
              <Title item={item} />
            ) : (
              <>
                <button
                  className="playRow"
                  title="Reproduzir agora"
                  onClick={() => play(i)}
                >
                  <Play size={14} />
                  <Title item={item} />
                </button>
                <button
                  aria-label={"Subir item " + (i + 1)}
                  title="Subir"
                  disabled={!i}
                  onClick={() => move(i, -1)}
                >
                  <ChevronUp size={18} />
                </button>
                <button
                  aria-label={"Descer item " + (i + 1)}
                  title="Descer"
                  disabled={i === items.length - 1}
                  onClick={() => move(i, 1)}
                >
                  <ChevronDown size={18} />
                </button>
                <button
                  aria-label={"Remover item " + (i + 1)}
                  title="Remover"
                  onClick={() => update(items.filter((x) => x !== item))}
                >
                  <Trash2 size={15} />
                </button>
              </>
            )}
          </li>
        ))}
      </ol>
      {!items.length && (
        <p>
          {guest
            ? "O anfitrião ainda não adicionou vídeos."
            : "Adicione vídeos sem interromper a reprodução."}
        </p>
      )}
      <div className="roomOptions">
        {guest || host ? (
          <>
            <b>
              <UsersRound size={16} />
              Sala pública · {room.count}/12
            </b>
            <p>
              {room.recovering
                ? "Reconectando o anfitrião…"
                : guest
                  ? room.canQueue !== false
                    ? "Você pode adicionar vídeos à fila."
                    : "O anfitrião bloqueou a adição de vídeos."
                  : "Quem abrir Lives pode ver o que está tocando e entrar."}
            </p>
            {members.length > 0 && (
              <div className="livePermissions">
                <div className="livePermHead">
                  <span>Na sala ({members.length})</span>
                  {host && guests.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        send({ type: "grantAll", allow: !allAllowed })
                      }
                    >
                      {allAllowed ? "Bloquear fila" : "Liberar todos"}
                    </button>
                  )}
                </div>
                {members.map((m) =>
                  host && m.role === "guest" ? (
                    <button
                      key={m.id}
                      type="button"
                      className="livePermRow"
                      aria-pressed={m.canQueue}
                      onClick={() =>
                        send({
                          type: "grant",
                          peerId: m.id,
                          allow: !m.canQueue,
                        })
                      }
                    >
                      <span className="liveMemberId">
                        <i className="avatar" style={portrait(m.avatar)} />
                        {m.name}
                      </span>
                      <b>{m.canQueue ? "Pode adicionar" : "Bloqueado"}</b>
                    </button>
                  ) : (
                    <div key={m.id} className="livePermRow static">
                      <span className="liveMemberId">
                        <i className="avatar" style={portrait(m.avatar)} />
                        {m.name}
                      </span>
                      <b>
                        {m.role === "host"
                          ? "Anfitrião"
                          : m.canQueue
                            ? "Pode adicionar"
                            : "Espectador"}
                      </b>
                    </div>
                  ),
                )}
              </div>
            )}
            <button
              className="secondary"
              onClick={() => send({ type: "leave" })}
            >
              {guest ? "Sair da sala" : "Encerrar sala"}
            </button>
          </>
        ) : room.canResume ? (
          <ResumeHost room={room} send={send} />
        ) : room.key ? (
          <p>
            Você está em modo privado. Já existe uma sala pública em andamento.
          </p>
        ) : (
          <>
            <p>
              Ao abrir uma sala pública, qualquer pessoa em Lives poderá ver o
              que está tocando e entrar sem convite.
            </p>
            <button
              className="secondary"
              disabled={!room.connected}
              onClick={() => {
                notify("");
                send({ type: "open", key: current, queue: items });
              }}
            >
              <UsersRound size={17} />
              {room.connected ? "Abrir sala pública" : "Conectando à sala…"}
            </button>
          </>
        )}
        {notice && <p role="status">{notice}</p>}
      </div>
    </aside>
  );
}
