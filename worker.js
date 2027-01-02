import { unpack } from "./src/backup.js";
import { traffic } from "./traffic.js";
import {
  animeRoute,
  animeAccess,
  animeLost,
  announceAnime,
  relayAnime,
} from "./anime-room.js";
import { upload } from "./drive.mjs";
import { filmSession, filmAdmission, filmDeparture } from "./film-session.js";
import { liveRoom, liveGrace } from "./live-room.js";
import { DurableObject } from "cloudflare:workers";
import { Directory, index, stream, coverStream } from "./reader.mjs";
const known = async (ctx, key) =>
  typeof key === "string" &&
  /^[a-f0-9]{12}$/.test(key) &&
  !!(await index(ctx, key));
const sectionCache = new Map();
const SECTION_CACHE_TTL_MS = 60_000;
const bytes = (s) => new TextEncoder().encode(s);
const hex = (b) =>
  Array.from(new Uint8Array(b), (n) => n.toString(16).padStart(2, "0")).join(
    "",
  );
const hash = async (s) => hex(await crypto.subtle.digest("SHA-256", bytes(s)));
const safeEqual = (a, b) => {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const x = bytes(a),
    y = bytes(b);
  return x.byteLength === y.byteLength && crypto.subtle.timingSafeEqual(x, y);
};
async function readBoundedJson(request, limit = 8192) {
  const lenHeader = request.headers.get("content-length");
  if (lenHeader !== null) {
    const n = Number(lenHeader);
    if (!Number.isFinite(n) || n < 0 || n > limit) return { error: "size" };
  }
  if (!request.body) return { error: "empty" };
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel();
      return { error: "size" };
    }
    chunks.push(value);
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return { data: JSON.parse(new TextDecoder().decode(merged)) };
  } catch {
    return { error: "json" };
  }
}
const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
  "Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload",
};
const withSecurity = (res) => {
  if (!res || res.status === 101) return res;
  const missing = Object.entries(SECURITY_HEADERS).filter(
    ([k]) => !res.headers.has(k),
  );
  if (!missing.length) return res;
  const headers = new Headers(res.headers);
  for (const [k, v] of missing) headers.set(k, v);
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  });
};
const random = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const json = (body, status = 200, headers = {}) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store", ...SECURITY_HEADERS, ...headers },
  });
const bad = (error, status = 400) => json({ error }, status);
import { validAvatar, updateProfile, allowedOrigin } from "./src/settings.js";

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
    const { op, data, id, session, validMovie } = await r.json();
    const db = this.ctx.storage.kv;
    let user = db.get("profile");
    const libraryId = await hash("cinecorp-library:" + this.ctx.id.toString());
    const library = () => {
      const lib = db.get("library") || {};
      // Durante a migração o mesmo filme ficou publicado com dois IDs.
      const replacement = lib.a0e9135e88a5,
        original = lib.c180e27ad599;
      if (replacement) {
        lib.c180e27ad599 = {
          ...(original && original.stamp >= replacement.stamp
            ? original
            : replacement),
          movie: "c180e27ad599",
          saved: Math.max(original?.saved || 0, replacement.saved || 0),
        };
        delete lib.a0e9135e88a5;
      }
      return lib;
    };
    const result = (headers) =>
      json(
        {
          user: {
            ...db.get("profile"),
            id: libraryId,
            ...(this.env.CINECORP_ADMIN_ID === libraryId
              ? { admin: true }
              : {}),
            library: Object.values(library()).sort((a, b) => b.stamp - a.stamp),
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
      } else if (data.action === "recover") {
        const codeHash =
          typeof data.code === "string" && /^[a-f0-9]{64}$/.test(data.code)
            ? await hash(data.code)
            : null;
        const newSalt = random(),
          newDigest = await derive(password, newSalt);
        if (
          !auth ||
          !codeHash ||
          !safeEqual(db.get("recovery"), codeHash) ||
          db.get("auth")?.salt !== salt
        )
          return bad("Código ou e-mail incorreto.", 401);
        db.put("auth", { salt: newSalt, digest: newDigest });
        db.delete("recovery");
        db.put("sessions", []);
        return json({ user: null }, 200, cookie("", 0));
      } else if (!auth || !crypto.subtle.timingSafeEqual(auth.digest, digest))
        return bad("E-mail ou senha incorretos.", 401);
      if (op === "login" && data.action) {
        const active = () =>
          db.get("auth")?.salt === salt &&
          (db.get("sessions") || []).some(
            (s) => s.secret === session && s.until > Date.now(),
          );
        if (!active()) return bad("Entre novamente.", 403);
        if (data.action === "sessions")
          return json({
            sessions: db
              .get("sessions")
              .filter((s) => s.until > Date.now())
              .map((s) => ({
                expires: s.until,
                current: s.secret === session,
              })),
          });
        if (data.action === "issue") {
          const code = random(),
            h = await hash(code);
          if (!active()) return bad("Entre novamente.", 403);
          db.put("recovery", h);
          return json({ code });
        }
        if (data.action === "change") {
          if (
            typeof data.next !== "string" ||
            data.next.length < 8 ||
            data.next.length > 128
          )
            return bad("Use de 8 a 128 caracteres.");
          const ns = random(),
            nd = await derive(data.next, ns);
          if (!active()) return bad("Entre novamente.", 403);
          db.put("auth", { salt: ns, digest: nd });
          db.delete("recovery");
        } else if (data.action !== "endAll") return bad("Ação inválida.");
        db.put("sessions", []);
        return json({ user: null }, 200, cookie("", 0));
      }
      const token = random();
      const secret = await hash(token);
      if (db.get("auth")?.salt !== salt) return bad("Entre novamente.", 401);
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
    if (data.accountId != null && data.accountId !== libraryId)
      return bad("Conta alterada. Atualize a página.", 409);
    if (["backup", "restore"].includes(data.action)) {
      if (data.accountId !== libraryId) return bad("Confirme a conta.", 409);
      if (data.action === "restore")
        return json({ backup: db.get("backup") || null });
      try {
        const backup = unpack(data.backup);
        if (JSON.stringify(backup).length > 6800) throw Error();
        db.put("backup", backup);
        return json({ ok: true });
      } catch {
        return bad("Cópia inválida ou muito grande.");
      }
    }
    const { avatar, movie: key, saved, position, duration } = data;
    if (avatar !== undefined) {
      const profile = updateProfile(user, data);
      if (!profile) return bad("Confira o apelido e as preferências.");
      db.put("profile", profile);
    } else {
      if (!validMovie) return bad("Filme inválido.");
      const lib = library();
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
  animeGrace = liveGrace(() => announceAnime(this.animePeers()));
  animePeers(exclude) {
    return this.ctx
      .getWebSockets("anime")
      .filter((ws) => ws !== exclude && ws.readyState === 1)
      .map((ws) => ({ ws, role: ws.deserializeAttachment().anime }));
  }
  publicRoom(exclude) {
    return liveRoom(
      this.ctx.getWebSockets("live").filter((ws) => ws !== exclude),
      (ws) => ws.deserializeAttachment(),
      (ws, data) => ws.serializeAttachment(data),
      (this.liveGrace ??= liveGrace(() => this.publicRoom().announce())),
    );
  }
  peers() {
    return this.ctx
      .getWebSockets()
      .filter((s) => s.readyState === 1 && !s.deserializeAttachment()?.retired)
      .sort((a, b) => this.order(a) - this.order(b));
  }
  order(ws) {
    const saved = ws.deserializeAttachment();
    return saved?.order ?? saved;
  }
  // Diretório interno. Só o alias descartável sai pela API pública.
  filmEntries() {
    return (this.ctx.storage.kv.get("listings") || []).filter(
      (r) => r.until > Date.now(),
    );
  }
  recordFilm(id, key, count) {
    const entries = this.filmEntries().filter((r) => r.id !== id);
    if (key) entries.unshift({ id, key, count, until: Date.now() + 120000 });
    this.ctx.storage.kv.put("listings", entries.slice(0, 500));
  }
  listFilms() {
    return this.filmEntries().map(({ id, key, count }) => ({
      movie: id.slice(0, 12),
      key,
      count,
    }));
  }
  resolveFilm(movie, key) {
    return this.filmEntries().find(
      (r) => r.id.startsWith(movie) && r.key === key,
    )?.id;
  }
  refreshFilm() {
    const peers = this.peers();
    const key = peers[0]?.deserializeAttachment()?.film?.listing;
    const db = this.ctx.storage.kv;
    const id =
      db.get("listedFilm") || peers[0]?.deserializeAttachment()?.film?.roomName;
    if (!id || (!key && !db.get("listedFilm"))) return;
    if (key) {
      db.put("filmPartition", true);
      db.put("listedFilm", id);
    } else db.delete("listedFilm");
    this.ctx.waitUntil(
      this.ctx.exports.Room.getByName("film-directory-v1").recordFilm(
        id,
        key,
        peers.length,
      ),
    );
    if (key) this.ctx.storage.setAlarm(Date.now() + 60000);
  }
  social(peers) {
    return filmSession(
      peers,
      (p) => p.deserializeAttachment()?.film,
      (p, film) => p.serializeAttachment({ order: this.order(p), film }),
      (target) => {
        target.serializeAttachment({
          ...target.deserializeAttachment(),
          order: this.order(peers[0]) - 1,
        });
        this.announce();
      },
    );
  }
  announce(joined) {
    const peers = this.peers();
    const session = this.social(peers).snapshot();
    peers.forEach((p, i) =>
      p.send(
        JSON.stringify({
          host: i === 0 && !session.reconnecting,
          count: peers.length,
          session,
          hasClock: !!peers[0].deserializeAttachment().film?.clock,
          preparing: !!peers[0].deserializeAttachment().film?.gate,
        }),
      ),
    );
    this.social(peers).roster(joined);
  }
  async alarm() {
    if (this.ctx.storage.kv.get("filmPartition")) return this.refreshFilm();
    const dir = (this.directory ??= new Directory(this.ctx.storage, this.env));
    let more = false;
    try {
      const state = await dir.refresh();
      more = await dir.meta.process(state.rows, false, true);
      if (Date.now() - dir.loadSeries().checked >= 900000)
        await dir.refreshSeries();
    } finally {
      await this.ctx.storage.setAlarm(Date.now() + (more ? 30000 : 900000));
    }
  }
  async fetch(request) {
    if (request.url.startsWith("https://library.internal/")) {
      const dir = (this.directory ??= new Directory(
        this.ctx.storage,
        this.env,
      ));
      if (!(await this.ctx.storage.getAlarm()))
        await this.ctx.storage.setAlarm(Date.now() + 900000);
      const action = new URL(request.url).pathname.slice(1);
      return dir.respond(
        action,
        [
          "metadata",
          "classify",
          "sound",
          "importAnimeFolder",
          "removeAnime",
        ].includes(action)
          ? await request.json()
          : undefined,
        (job) => this.ctx.waitUntil(job),
      );
    }

    if (request.url === "https://internal/summary")
      return json(
        traffic(this.ctx.storage.kv).summary(
          this.ctx
            .getWebSockets("monitor")
            .map((ws) => ws.deserializeAttachment()),
        ),
      );
    if (new URL(request.url).pathname === "/api/activity") {
      if (this.ctx.getWebSockets("monitor").length >= 200)
        return bad("Lotado", 429);
      const [client, server] = Object.values(new WebSocketPair());
      this.ctx.acceptWebSocket(server, ["monitor"]);
      server.serializeAttachment({ monitor: true, watch: false, room: "" });
      server.send(traffic(this.ctx.storage.kv).hello());
      return new Response(null, { status: 101, webSocket: client });
    }
    const match = animeRoute.exec(new URL(request.url).pathname);
    if (match) {
      const role = match[2];
      const state = animeAccess(
        this.animePeers(),
        role,
        request.headers.get("Sec-WebSocket-Protocol"),
        this.animeGrace,
      );
      if (!state) return bad("Sala indisponível", 409);
      const [client, server] = Object.values(new WebSocketPair());
      this.ctx.acceptWebSocket(server, ["anime"]);
      server.serializeAttachment(state);
      announceAnime(this.animePeers());
      return new Response(null, {
        status: 101,
        webSocket: client,
        headers: state.ticket
          ? { "Sec-WebSocket-Protocol": "cinecorp-" + state.ticket }
          : {},
      });
    }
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
    const [, , , movie, key] = new URL(request.url).pathname.split("/");
    const viaListing = !!key?.startsWith("public-");
    if (viaListing && peers[0]?.deserializeAttachment()?.film?.listing !== key)
      return bad("Sala indisponível", 404);
    const roomName = viaListing
      ? peers[0].deserializeAttachment().film.roomName
      : movie + key;
    const seat = filmAdmission(
      peers,
      (p) => p.deserializeAttachment().film,
      (p, film) => p.serializeAttachment({ order: this.order(p), film }),
      request.headers.get("Sec-WebSocket-Protocol"),
    );
    if (!seat)
      return peers[0]?.deserializeAttachment()?.film?.locked
        ? bad("Sala fechada", 403)
        : bad("Sala cheia", 409);
    const [client, server] = Object.values(new WebSocketPair());
    const order = seat.old
      ? this.order(seat.old)
      : !peers.length
        ? 1
        : seat.index === 0
          ? this.order(peers[0]) - 1
          : this.order(peers.at(-1)) + 1;
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ order, film: { ...seat.state, roomName } });
    if (seat.old) {
      seat.old.serializeAttachment({ retired: true });
      seat.old.close(4003, "Sessão retomada");
    }
    this.announce(server);
    this.refreshFilm();
    return new Response(null, {
      status: 101,
      webSocket: client,
      headers: seat.state.ticket
        ? { "Sec-WebSocket-Protocol": seat.state.ticket }
        : {},
    });
  }
  filmLost(ws, code) {
    const saved = ws.deserializeAttachment();
    if (!saved?.film) return;
    ws.serializeAttachment({ retired: true });
    const remaining = this.peers();
    const next = remaining[0];
    if (next && saved.order < this.order(next)) {
      if (code === 4000) {
        // Saída explícita do anfitrião encerra a sala para todos.
        for (const p of remaining) {
          p.serializeAttachment({ retired: true });
          try {
            p.close(4004, "O anfitrião encerrou a sala.");
          } catch {}
        }
        this.refreshFilm();
        return;
      }
      next.serializeAttachment({
        order: this.order(next),
        film: filmDeparture(
          saved.film,
          next.deserializeAttachment().film,
          code,
        ),
      });
    }
    this.announce();
    this.refreshFilm();
  }
  webSocketClose(ws, code, reason) {
    if (code !== 1006) ws.close(1000);
    if (ws.deserializeAttachment()?.monitor) return;
    if (ws.deserializeAttachment()?.anime)
      return animeLost(
        this.animePeers(ws),
        ws.deserializeAttachment(),
        code,
        this.animeGrace,
      );
    if (ws.deserializeAttachment()?.role)
      return this.publicRoom(ws).disconnect(ws);
    this.filmLost(ws, code);
  }
  webSocketError(ws) {
    if (ws.deserializeAttachment()?.anime)
      return animeLost(
        this.animePeers(ws),
        ws.deserializeAttachment(),
        1006,
        this.animeGrace,
      );
    if (ws.deserializeAttachment()?.role) this.publicRoom(ws).disconnect(ws);
    else this.filmLost(ws, 1006);
  }
  webSocketMessage(ws, raw) {
    const att = ws.deserializeAttachment();
    if (att?.monitor) {
      const stats = traffic(this.ctx.storage.kv);
      const result = stats.receive(att, raw);
      if (!result) return ws.close(1008);
      ws.serializeAttachment(result.next);
      if (result.ack)
        ws.send(
          JSON.stringify({
            qualified: result.ack,
            day: result.next.day,
            popular: stats.popular(),
          }),
        );
      return;
    }
    if (att?.anime)
      return relayAnime(this.animePeers(), ws, raw);
    if (att?.role)
      return this.publicRoom().message(ws, raw);
    if (typeof raw !== "string" || raw.length > 512) return ws.close(1008);
    try {
      const message = JSON.parse(raw);
      // Fast-path: responde filmPong antes de varrer peers/criar closures da sala.
      if (Number.isFinite(message.filmPing)) {
        ws.send(JSON.stringify({ filmPong: message.filmPing }));
        if (!message.sample) return;
        const peers = this.peers();
        return this.social(peers).ping(ws, { ...message, pongSent: true });
      }
      const peers = this.peers();
      if (message.action) {
        if (
          this.social(peers).update(ws, message.action) &&
          ["public", "lock", "transfer"].includes(message.action.kind)
        )
          this.refreshFilm();
        return;
      }
      this.social(peers).playback(ws, message);
    } catch {}
  }
}
export default {
  async fetch(r, env, ctx) {
    const res = await handleRequest(r, env, ctx);
    return withSecurity(res);
  },
};
async function handleRequest(r, env, ctx) {
  const { pathname, origin } = new URL(r.url);
  const reqOrigin = r.headers.get("Origin");
  const fetchSite = r.headers.get("Sec-Fetch-Site");
  if (reqOrigin && !allowedOrigin(origin, reqOrigin))
    return bad("Origem inválida.", 403);
  if (
    fetchSite === "cross-site" &&
    r.method !== "GET" &&
    r.method !== "HEAD" &&
    !(reqOrigin && allowedOrigin(origin, reqOrigin))
  )
    return bad("Origem inválida.", 403);
  const [, api, op, key, room] = pathname.split("/");
  if (api !== "api") return bad("Não encontrado", 404);
  if (op === "avi" && r.method === "POST" && /^[a-f0-9]{12}$/.test(key))
    return upload(
      r,
      env,
      {
        list: () => index(ctx, "list"),
        sound: async (id, addedAt, sound, asset) => {
          const result = await index(ctx, "sound", {
            id,
            addedAt,
            sound,
            asset,
          });
          return Response.json(result, { status: result.ok ? 200 : 409 });
        },
        classify: async (id, addedAt, convert) => {
          const result = await index(ctx, "classify", {
            id,
            addedAt,
            convert,
          });
          return Response.json(result, { status: result.ok ? 200 : 409 });
        },
      },
      key,
    ).catch(() => bad("Erro de conversão", 502));
  if (
    (op === "animes" || op === "series") &&
    r.method === "GET" &&
    pathname === "/api/" + op
  ) {
    let response;
    try {
      const now = Date.now();
      let cached = sectionCache.get(op);
      if (!cached || now - cached.at >= SECTION_CACHE_TTL_MS) {
        const data = await index(ctx, op);
        cached = { body: JSON.stringify(data), at: now };
        sectionCache.set(op, cached);
      }
      response = new Response(cached.body, {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "public, max-age=30, stale-while-revalidate=60",
          ...SECURITY_HEADERS,
        },
      });
    } catch {
      response = bad("Catálogo temporariamente indisponível.", 503);
    }
    if (r.headers.has("Origin")) {
      response.headers.set(
        "Access-Control-Allow-Origin",
        r.headers.get("Origin"),
      );
      response.headers.set(
        "Access-Control-Expose-Headers",
        "Content-Range, Content-Length, Accept-Ranges, X-Storyboard",
      );
      response.headers.set("Vary", "Origin");
    }
    return response;
  }
  if (op === "series-cover" && r.method === "GET") {
    const match = /^\/api\/series-cover\/([a-f0-9]{12})$/.exec(pathname);
    if (!match) return bad("Não encontrado", 404);
    try {
      const { file } = await index(ctx, "seriesCover:" + match[1]);
      return file
        ? await coverStream(env, file, r.signal)
        : bad("Não encontrado", 404);
    } catch {
      return bad("Capa indisponível", 502);
    }
  }
  if (op === "anime-cover" && r.method === "GET") {
    const m = /^\/api\/anime-cover\/([\w-]{10,128})$/.exec(pathname);
    if (!m) return bad("Não encontrado", 404);
    try {
      const check = await index(ctx, "animeCover:" + m[1]);
      if (!check?.allowed) return bad("Não encontrado", 404);
      const response = await coverStream(env, m[1], r.signal);
      if (r.headers.has("Origin")) {
        response.headers.set(
          "Access-Control-Allow-Origin",
          r.headers.get("Origin"),
        );
        response.headers.set("Vary", "Origin");
      }
      return response;
    } catch {
      return bad("Capa indisponível", 502);
    }
  }
  if ((op === "play" || op === "catalog") && r.method === "GET") {
    const match =
      /^\/api\/play\/([a-f0-9]{12})(?:\/([\w.-]+|subtitle\/[a-zA-Z0-9_-]{10,80}))?$/.exec(
        pathname,
      );
    let response;
    try {
      if (pathname === "/api/catalog") {
        const films = await index(ctx, "list");
        response = films.length
          ? json(films)
          : bad("Catálogo temporariamente indisponível.", 503);
      } else if (match)
        response = await stream(
          env,
          (await index(ctx, match[1])) ??
            (await index(ctx, "copy-" + match[1])),
          match[2],
          r.headers.get("range"),
          r.signal,
        );
      else response = bad("Não encontrado", 404);
    } catch {
      response = bad("Mídia indisponível", 502);
    }
    if (r.headers.has("Origin")) {
      response.headers.set(
        "Access-Control-Allow-Origin",
        r.headers.get("Origin"),
      );
      response.headers.set(
        "Access-Control-Expose-Headers",
        "Content-Range, Content-Length, Accept-Ranges, X-Storyboard",
      );
      response.headers.set("Vary", "Origin");
    }
    return response;
  }
  if (
    pathname === "/api/activity" &&
    env.CINECORP_ADMIN_ID &&
    r.headers.get("Upgrade") === "websocket" &&
    allowedOrigin(origin, r.headers.get("Origin"))
  ) {
    if (
      !(
        await env.LIMIT.limit({
          key: "presence:" + (r.headers.get("cf-connecting-ip") || "local"),
        })
      ).success
    )
      return bad("Aguarde", 429);
    return ctx.exports.Room.getByName("monitor-v1").fetch(r);
  }
  const anime = animeRoute.exec(pathname);
  if (
    anime &&
    r.method === "GET" &&
    r.headers.get("Upgrade") === "websocket" &&
    allowedOrigin(origin, r.headers.get("Origin"))
  )
    return ctx.exports.Room.getByName("anime-" + anime[1], {
      locationHint: "sam",
    }).fetch(r);
  if (
    pathname === "/api/live-room" &&
    r.method === "GET" &&
    r.headers.get("Upgrade") === "websocket" &&
    allowedOrigin(origin, r.headers.get("Origin"))
  )
    return ctx.exports.Room.getByName("public-live-v1", {
      locationHint: "sam",
    }).fetch(r);
  if (pathname === "/api/film-rooms" && r.method === "GET") {
    const list =
      await ctx.exports.Room.getByName("film-directory-v1").listFilms();
    return json(
      list,
      200,
      r.headers.has("Origin")
        ? {
            "Access-Control-Allow-Origin": r.headers.get("Origin"),
            Vary: "Origin",
          }
        : {},
    );
  }
  if (
    op === "room" &&
    (await known(ctx, key)) &&
    /^(public-)?[a-f0-9-]{36}$/.test(room) &&
    r.headers.get("Upgrade") === "websocket" &&
    allowedOrigin(origin, r.headers.get("Origin"))
  ) {
    const id = room.startsWith("public-")
      ? await ctx.exports.Room.getByName("film-directory-v1").resolveFilm(
          key,
          room,
        )
      : key + room;
    if (!id) return bad("Sala indisponível", 404);
    return ctx.exports.Room.getByName(id, { locationHint: "sam" }).fetch(r);
  }
  if (
    !["register", "login", "save", "me", "logout"].includes(op) ||
    r.method !== (op === "me" ? "GET" : "POST")
  )
    return bad("Não encontrado", 404);
  let data = {};
  if (op !== "me") {
    if (!r.headers.get("content-type")?.startsWith("application/json"))
      return bad("Requisição inválida.");
    const parsed = await readBoundedJson(r, 8192);
    if (parsed.error === "size") return bad("Requisição inválida.", 413);
    if (parsed.error) return bad("JSON inválido.");
    data = parsed.data;
    if (!data || typeof data !== "object" || Array.isArray(data))
      return bad("Dados inválidos.");
  }
  let [, id, token] =
    r.headers
      .get("Cookie")
      ?.match(/(?:^|;\s*)__Host-cine=([a-f0-9]{64})\.([a-f0-9]{64})(?:;|$)/) ||
    [];
  if (["register", "login"].includes(op)) {
    if (
      !(
        await env.LIMIT.limit({
          key: r.headers.get("cf-connecting-ip") || "local",
        })
      ).success
    )
      return bad("Tente novamente em um minuto.", 429);
    const { password } = data;
    const email =
      typeof data.email === "string" ? data.email.trim().toLowerCase() : "";
    if (
      !email ||
      !/^\S+@[^\s@]+\.\S+$/.test(email) ||
      email.length > 254 ||
      typeof password !== "string" ||
      password.length < 8 ||
      password.length > 128
    )
      return bad("Confira seu e-mail e senha.");
    id = await hash(email);
  }
  if (
    op === "save" &&
    [
      "admin",
      "syncDrive",
      "metadata",
      "syncAnimes",
      "importAnimeFolder",
      "removeAnime",
    ].includes(data.action)
  ) {
    if (!id || !env.CINECORP_ADMIN_ID) return bad("Acesso restrito", 403);
    if (
      !(
        await env.LIMIT.limit({
          key: "admin:" + (r.headers.get("cf-connecting-ip") || "local"),
        })
      ).success
    )
      return bad("Tente novamente em um minuto.", 429);
    const res = await ctx.exports.Account.getByName(id).fetch(
      "https://account.internal/",
      {
        method: "POST",
        body: JSON.stringify({ op: "me", id, session: await hash(token) }),
      },
    );
    if (!(await res.json()).user?.admin) return bad("Acesso restrito", 403);
    if (data.action === "metadata")
      return json(await index(ctx, "metadata", data));
    if (data.action === "syncDrive") {
      sectionCache.clear();
      return json(await index(ctx, "sync"));
    }
    if (data.action === "syncAnimes") {
      sectionCache.delete("animes");
      return json(await index(ctx, "syncAnimes"));
    }
    if (data.action === "importAnimeFolder") {
      sectionCache.delete("animes");
      return json(await index(ctx, "importAnimeFolder", data));
    }
    if (data.action === "removeAnime") {
      sectionCache.delete("animes");
      return json(await index(ctx, "removeAnime", data));
    }
    const activity = await (
      await ctx.exports.Room.getByName("monitor-v1").fetch(
        "https://internal/summary",
      )
    ).json();
    const { report } = await index(ctx, "status");
    return json({ ...activity, drive: report });
  }
  if (op === "me" && env.CINECORP_ADMIN_ID) {
    const info = id
      ? await (
          await ctx.exports.Account.getByName(id).fetch(
            "https://account.internal/",
            {
              method: "POST",
              body: JSON.stringify({ op, id, session: await hash(token) }),
            },
          )
        ).json()
      : { user: null };
    return json({ ...info, monitor: true });
  }
  if (!id)
    return op === "save"
      ? bad("Entre para continuar.", 401)
      : json({ user: null });
  return ctx.exports.Account.getByName(id).fetch("https://account.internal/", {
    method: "POST",
    body: JSON.stringify({
      op,
      data,
      id,
      validMovie: op === "save" && (await known(ctx, data.movie)),
      session: token ? await hash(token) : null,
    }),
  });
}
