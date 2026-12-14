import { liveRoom } from "./live-room.js";
import { DurableObject } from "cloudflare:workers";
import streams from "./streams.json";
const bytes = (s) => new TextEncoder().encode(s);
const hex = (b) =>
  Array.from(new Uint8Array(b), (n) => n.toString(16).padStart(2, "0")).join(
    "",
  );
const hash = async (s) => hex(await crypto.subtle.digest("SHA-256", bytes(s)));
const random = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const json = (body, status = 200, headers = {}) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store", ...headers },
  });
const bad = (error, status = 400) => json({ error }, status);
import { validAvatar, updateProfile, allowedOrigin } from "./src/settings.js";
const movie = (id) => typeof id === "string" && Object.hasOwn(streams, id);
async function derive(password, salt) {
  const key = await crypto.subtle.importKey(
    "raw",
    bytes(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  return crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: bytes(salt), iterations: 100000 },
    key,
    256,
  );
}
export class Account extends DurableObject {
  async fetch(r) {
    const { op, data, id, session } = await r.json();
    const db = this.ctx.storage.kv;
    let user = db.get("profile");
    const result = (headers) =>
      json(
        {
          user: {
            ...db.get("profile"),
            library: Object.values(db.get("library") || {}).sort(
              (a, b) => b.stamp - a.stamp,
            ),
          },
        },
        200,
        headers,
      );
    const cookie = (value, age) => ({
      "Set-Cookie":
        "__Host-cine=" +
        value +
        "; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=" +
        age,
    });
    if (op === "register" || op === "login") {
      const { password, name, avatar } = data;
      if (
        op === "register" &&
        (!validAvatar(avatar) ||
          typeof name !== "string" ||
          !name.trim() ||
          name.length > 32)
      )
        return bad("Confira o nome e o avatar.");
      const auth = db.get("auth");
      const salt = auth?.salt || random();
      const digest = await derive(password, salt);
      if (op === "register") {
        if (db.get("profile")) return bad("E-mail já cadastrado.", 409);
        db.put("profile", { name: name.trim(), avatar });
        db.put("auth", { salt, digest });
      } else if (!auth || !crypto.subtle.timingSafeEqual(auth.digest, digest))
        return bad("E-mail ou senha incorretos.", 401);
      const token = random();
      const secret = await hash(token);
      const sessions = (db.get("sessions") || [])
        .filter((s) => s.until > Date.now())
        .slice(-9);
      db.put("sessions", [
        ...sessions,
        { secret, until: Date.now() + 2592000000 },
      ]);
      return result(cookie(id + "." + token, 2592000));
    }
    const sessions = db.get("sessions") || [];
    if (op === "logout") {
      db.put(
        "sessions",
        sessions.filter((s) => s.secret !== session),
      );
      return json({ user: null }, 200, cookie("", 0));
    }
    if (
      !user ||
      !sessions.some((s) => s.secret === session && s.until > Date.now())
    )
      return op === "me" ? json({ user: null }) : bad("Entre novamente.", 401);
    if (op === "me") return result();
    const { avatar, movie: key, saved, position, duration } = data;
    if (avatar !== undefined) {
      const profile = updateProfile(user, data);
      if (!profile) return bad("Confira o apelido e as preferências.");
      db.put("profile", profile);
    } else {
      if (!movie(key)) return bad("Filme inválido.");
      const lib = db.get("library") || {};
      const entry = lib[key] || {
        movie: key,
        saved: 0,
        position: 0,
        duration: 0,
        stamp: 0,
      };
      if (typeof saved === "boolean") entry.saved = +saved;
      else if (
        Number.isFinite(position) &&
        Number.isFinite(duration) &&
        position >= 0 &&
        position <= duration &&
        duration <= 86400
      )
        Object.assign(entry, { position, duration, stamp: Date.now() });
      else return bad("Posição inválida.");
      lib[key] = entry;
      db.put("library", lib);
    }
    return result();
  }
}
export class Room extends DurableObject {
  publicRoom(exclude) {
    return liveRoom(
      this.ctx.getWebSockets("live").filter((ws) => ws !== exclude),
      (ws) => ws.deserializeAttachment(),
      (ws, data) => ws.serializeAttachment(data),
    );
  }
  peers() {
    return this.ctx
      .getWebSockets()
      .filter((s) => s.readyState === 1)
      .sort((a, b) => a.deserializeAttachment() - b.deserializeAttachment());
  }
  announce() {
    const peers = this.peers();
    peers.forEach((p, i) =>
      p.send(JSON.stringify({ host: i === 0, count: peers.length })),
    );
  }
  fetch(request) {
    if (new URL(request.url).pathname === "/api/live-room") {
      if (this.ctx.getWebSockets("live").length >= 64)
        return bad("Sala cheia", 409);
      const [client, server] = Object.values(new WebSocketPair());
      this.ctx.acceptWebSocket(server, ["live"]);
      server.serializeAttachment({ role: "lobby" });
      this.publicRoom().announce();
      return new Response(null, { status: 101, webSocket: client });
    }
    const peers = this.peers();
    if (peers.length >= 12) return bad("Sala cheia", 409);
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(
      (peers.at(-1)?.deserializeAttachment() || 0) + 1,
    );
    this.announce();
    return new Response(null, { status: 101, webSocket: client });
  }
  webSocketClose(ws, code, reason) {
    if (code !== 1006) ws.close(1000);
    if (ws.deserializeAttachment()?.role) return this.publicRoom(ws).announce();
    this.announce();
  }
  webSocketError(ws) {
    if (ws.deserializeAttachment()?.role) this.publicRoom(ws).announce();
  }
  webSocketMessage(ws, raw) {
    if (ws.deserializeAttachment()?.role)
      return this.publicRoom().message(ws, raw);
    if (typeof raw !== "string" || raw.length > 512) return ws.close(1008);
    const peers = this.peers();
    if (ws !== peers[0]) return;
    try {
      const { time, paused } = JSON.parse(raw);
      if (
        Number.isFinite(time) &&
        time >= 0 &&
        time < 86400 &&
        typeof paused === "boolean"
      )
        peers.slice(1).forEach((p) => p.send(JSON.stringify({ time, paused })));
    } catch {}
  }
}
export default {
  async fetch(r, env, ctx) {
    const { pathname, origin } = new URL(r.url);
    if (
      r.headers.has("Origin") &&
      !allowedOrigin(origin, r.headers.get("Origin"))
    )
      return bad("Origem inválida.", 403);
    const [, api, op, key, room] = pathname.split("/");
    if (api !== "api") return bad("Não encontrado", 404);
    if (op === "play" && movie(key) && r.method === "GET") {
      const range = r.headers.get("range");
      if (range && !/^bytes=\d*-\d*$/.test(range))
        return bad("Intervalo inválido", 416);
      const source = env.MEDIA || globalThis;
      const media = await source.fetch(
        "https://cine-pomp.cz-santosf.workers.dev" + streams[key],
        { headers: range ? { range } : {} },
      );
      if (
        !media.ok ||
        !/video|octet-stream/.test(media.headers.get("content-type"))
      )
        return bad("Mídia indisponível", media.status === 416 ? 416 : 502);
      const out = new Headers({ "Cache-Control": "private, no-store" });
      for (const h of [
        "content-length",
        "content-range",
        "content-type",
        "accept-ranges",
      ])
        if (media.headers.has(h)) out.set(h, media.headers.get(h));
      return new Response(media.body, { status: media.status, headers: out });
    }
    if (
      pathname === "/api/live-room" &&
      r.method === "GET" &&
      r.headers.get("Upgrade") === "websocket" &&
      allowedOrigin(origin, r.headers.get("Origin"))
    )
      return ctx.exports.Room.getByName("public-live-v1").fetch(r);
    if (
      op === "room" &&
      movie(key) &&
      /^[a-f0-9-]{36}$/.test(room) &&
      r.headers.get("Upgrade") === "websocket" &&
      allowedOrigin(origin, r.headers.get("Origin"))
    )
      return ctx.exports.Room.getByName(key + room).fetch(r);
    if (
      !["register", "login", "save", "me", "logout"].includes(op) ||
      r.method !== (op === "me" ? "GET" : "POST")
    )
      return bad("Não encontrado", 404);
    let data = {};
    if (op !== "me") {
      if (
        !r.headers.get("content-type")?.startsWith("application/json") ||
        !(Number(r.headers.get("content-length")) <= 8192)
      )
        return bad("Requisição inválida.");
      try {
        data = await r.json();
      } catch {
        return bad("JSON inválido.");
      }
      if (!data || typeof data !== "object") return bad("Dados inválidos.");
    }
    let [, id, token] =
      r.headers
        .get("Cookie")
        ?.match(
          /(?:^|;\s*)__Host-cine=([a-f0-9]{64})\.([a-f0-9]{64})(?:;|$)/,
        ) || [];
    if (["register", "login"].includes(op)) {
      if (
        !(
          await env.LIMIT.limit({
            key: r.headers.get("cf-connecting-ip") || "local",
          })
        ).success
      )
        return bad("Tente novamente em um minuto.", 429);
      const { email, password } = data;
      if (
        typeof email !== "string" ||
        !/^\S+@[^\s@]+\.\S+$/.test(email) ||
        email.length > 254 ||
        typeof password !== "string" ||
        password.length < 8 ||
        password.length > 128
      )
        return bad("Confira seu e-mail e senha.");
      id = await hash(email.toLowerCase());
    }
    if (!id)
      return op === "save"
        ? bad("Entre para continuar.", 401)
        : json({ user: null });
    return ctx.exports.Account.getByName(id).fetch(
      "https://account.internal/",
      {
        method: "POST",
        body: JSON.stringify({
          op,
          data,
          id,
          session: token ? await hash(token) : null,
        }),
      },
    );
  },
};
