import { unpack } from "./src/backup.js";
import { traffic, memoryStore } from "./traffic.js";
import {
  animeRoute,
  animeAccess,
  animeLost,
  announceAnime,
  relayAnime,
} from "./anime-room.js";
import { lookupAnime } from "./anime-catalog.mjs";
import { filmSession, filmAdmission, filmDeparture } from "./film-session.js";
import { liveRoom, liveGrace } from "./live-room.js";
import { validAvatar as valid, updateProfile } from "./src/settings.js";
import Fastify from "fastify";
import cookies from "@fastify/cookie";
import rate from "@fastify/rate-limit";
import websocket from "@fastify/websocket";
import serve from "@fastify/static";
import { DatabaseSync } from "node:sqlite";
import { randomBytes, createHash, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

const token = () => randomBytes(32).toString("hex");
const hash = (s) =>
  createHash("sha256")
    .update(s || "")
    .digest("hex");
const safeEqual = (a, b) => {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const x = Buffer.from(a),
    y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};
const derive = (p, s) =>
  promisify(scrypt)(p, s, 64, { N: 32768, maxmem: 64 * 1024 * 1024 });

export async function createApp(path = "cine.sqlite", source = globalThis) {
  // A fonte injetada mantém os cenários isolados de QA.
  const testAdapter =
    source !== globalThis ? await import("./catalog-runtime.mjs") : null;
  const siteAPI = "https://cinecorp.cz-santosf.workers.dev";
  const catalog = testAdapter
    ? testAdapter.createCatalog()
    : {
        async lookup(_, key) {
          if (!/^[a-f0-9]{12}$/.test(key)) return false;
          const r = await fetch(siteAPI + "/api/catalog");
          if (r.ok && (await r.json()).some((m) => m.id === key)) return true;
          for (const [path, field] of [
            ["animes", "animes"],
            ["series", "shows"],
          ]) {
            const response = await fetch(siteAPI + "/api/" + path);
            if (
              response.ok &&
              (await response.json())[field]?.some((show) =>
                show.episodes?.some((ep) => ep.id === key),
              )
            )
              return true;
          }
          return false;
        },
      };
  const site = process.env.PUBLIC_ORIGIN
    ? new URL(process.env.PUBLIC_ORIGIN)
    : null;
  if (site && site.protocol !== "https:")
    throw Error("PUBLIC_ORIGIN exige HTTPS");
  const app = Fastify({ bodyLimit: 8192 });
  const db = new DatabaseSync(path);
  db.exec(`CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,email TEXT UNIQUE,name TEXT,salt TEXT,password BLOB,avatar INTEGER);
CREATE TABLE IF NOT EXISTS backups(uid INTEGER PRIMARY KEY, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS recovery(uid INTEGER PRIMARY KEY,digest TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS preferences(uid INTEGER PRIMARY KEY, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(key TEXT PRIMARY KEY,uid INTEGER,expires INTEGER);
CREATE TABLE IF NOT EXISTS library(uid INTEGER,movie TEXT,saved INTEGER DEFAULT 0,position REAL DEFAULT 0,duration REAL DEFAULT 0,stamp INTEGER DEFAULT 0,PRIMARY KEY(uid,movie))`);
  app.addHook("onClose", async () => db.close());
  const sql = (s) => db.prepare(s);
  await app.register(cookies);
  await app.register(rate, { global: false });
  await app.register(websocket, { options: { maxPayload: 24576 } });
  app.addHook("onRequest", async (req, res) => {
    res
      .header("X-Content-Type-Options", "nosniff")
      .header("Referrer-Policy", "no-referrer")
      .header("X-Frame-Options", "DENY")
      .header("Cross-Origin-Opener-Policy", "same-origin")
      .header(
        "Permissions-Policy",
        "camera=(), microphone=(), geolocation=(), payment=()",
      );
    if (site)
      res.header(
        "Strict-Transport-Security",
        "max-age=63072000; includeSubDomains; preload",
      );
    if (req.url.startsWith("/api/")) res.header("Cache-Control", "no-store");
    if (
      (site
        ? req.host !== site.host
        : !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.host)) ||
      (req.headers.origin &&
        req.headers.origin !== (site?.origin || "http://" + req.host)) ||
      (req.headers["sec-fetch-site"] === "cross-site" &&
        req.method !== "GET" &&
        req.method !== "HEAD")
    )
      return res.code(403).send({ error: "Origem inválida" });
    req.user = sql(
      "SELECT id,name,avatar FROM users JOIN sessions ON uid=id WHERE key=? AND expires>?",
    ).get(hash(req.cookies.sid), Date.now());
  });
  const admin = process.env.CINECORP_ADMIN_ID;
  const monitors = new Map();
  const counts = memoryStore();
  app.get("/api/activity", { websocket: true }, (ws, req) => {
    if (!admin || !req.headers.origin || monitors.size >= 200)
      return ws.close(1008);
    monitors.set(ws, { watch: false });
    ws.send(traffic(counts).hello());
    ws.on("message", (raw) => {
      const stats = traffic(counts);
      const result = stats.receive(monitors.get(ws) || {}, raw.toString());
      if (!result) return ws.close(1008);
      monitors.set(ws, result.next);
      if (result.ack)
        ws.send(
          JSON.stringify({
            qualified: result.ack,
            day: result.next.day,
            popular: stats.popular(),
          }),
        );
    });
    ws.on("close", () => monitors.delete(ws));
  });
  const account = (u) =>
    u
      ? {
          ...u,
          ...(admin === String(u.id) ? { admin: true } : {}),
          preferences: JSON.parse(
            sql("SELECT data FROM preferences WHERE uid=?").get(u.id)?.data ||
              "null",
          ),
          library: sql(
            "SELECT movie,saved,position,duration,stamp FROM library WHERE uid=? ORDER BY stamp DESC",
          ).all(u.id),
        }
      : null;
  app.get("/api/anime", async (req, res) => {
    const { status, body } = await lookupAnime(
      req.query.path,
      source.fetch.bind(source),
    );
    return res.code(status).send(body);
  });
  app.get("/api/me", async (r) => ({
    user: account(r.user),
    ...(admin ? { monitor: true } : {}),
  }));

  const bad = (res, error, code = 400) => res.code(code).send({ error });
  for (const route of ["register", "login"])
    app.post(
      "/api/" + route,
      { config: { rateLimit: { max: 15, timeWindow: "1 minute" } } },
      async (req, res) => {
        const { password, name, avatar } = req.body || {};
        const mail =
          typeof req.body?.email === "string"
            ? req.body.email.trim().toLowerCase()
            : "";
        if (
          !mail ||
          !/^\S+@[^\s@]+\.\S+$/.test(mail) ||
          mail.length > 254 ||
          typeof password !== "string" ||
          password.length < 8 ||
          password.length > 128
        )
          return bad(res, "Confira o e-mail e a senha (8 a 128 caracteres).");
        if (route === "register") {
          if (
            typeof name !== "string" ||
            !name.trim() ||
            name.length > 32 ||
            !valid(avatar)
          )
            return bad(res, "Confira o nome e o avatar.");
          const salt = token();
          if (
            !sql(
              "INSERT OR IGNORE INTO users(email,name,salt,password,avatar) VALUES(?,?,?,?,?)",
            ).run(mail, name.trim(), salt, await derive(password, salt), avatar)
              .changes
          )
            return bad(res, "E-mail já cadastrado. Entre na sua conta.", 409);
        }
        const u = sql("SELECT * FROM users WHERE email=?").get(mail);
        const key = await derive(password, u?.salt || token());
        const action = route === "login" && req.body.action;
        const current = u && sql("SELECT * FROM users WHERE id=?").get(u.id);
        const reset = action === "recover";
        const validCode =
          reset &&
          u &&
          typeof req.body.code === "string" &&
          /^[a-f0-9]{64}$/.test(req.body.code) &&
          safeEqual(
            sql("SELECT digest FROM recovery WHERE uid=?").get(u.id)?.digest,
            hash(req.body.code),
          );
        if (
          !current ||
          u.salt !== current.salt ||
          (reset ? !validCode : !timingSafeEqual(key, current.password))
        )
          return bad(res, "E-mail ou senha incorretos.", 401);
        if (action) {
          if (!reset && req.user?.id !== u.id)
            return bad(res, "Entre novamente.", 403);
          if (action === "issue") {
            const code = token();
            sql("INSERT OR REPLACE INTO recovery VALUES(?,?)").run(
              u.id,
              hash(code),
            );
            return { code };
          }
          if (action === "sessions")
            return {
              sessions: sql(
                "SELECT expires,key=? AS current FROM sessions WHERE uid=? AND expires>?",
              ).all(hash(req.cookies.sid), u.id, Date.now()),
            };
          if (reset || action === "change") {
            const passwordNew = reset ? password : req.body.next;
            if (
              typeof passwordNew !== "string" ||
              passwordNew.length < 8 ||
              passwordNew.length > 128
            )
              return bad(res, "Use de 8 a 128 caracteres.");
            const salt = token(),
              digest = await derive(passwordNew, salt);
            if (
              reset &&
              !safeEqual(
                sql("SELECT digest FROM recovery WHERE uid=?").get(u.id)
                  ?.digest,
                hash(req.body.code),
              )
            )
              return bad(res, "Código inválido.", 401);
            if (
              !sql(
                "UPDATE users SET salt=?,password=? WHERE id=? AND salt=?",
              ).run(salt, digest, u.id, u.salt).changes
            )
              return bad(res, "Tente novamente.", 409);
            sql("DELETE FROM recovery WHERE uid=?").run(u.id);
          } else if (action !== "endAll") return bad(res, "Ação inválida.");
          sql("DELETE FROM sessions WHERE uid=?").run(u.id);
          res.clearCookie("sid", {
            path: "/",
            httpOnly: true,
            sameSite: "strict",
            secure: !!site,
          });
          return { user: null };
        }
        const sid = token();
        sql("DELETE FROM sessions WHERE expires<=? OR key=?").run(
          Date.now(),
          hash(req.cookies.sid),
        );
        sql("INSERT INTO sessions VALUES(?,?,?)").run(
          hash(sid),
          u.id,
          Date.now() + 2592000000,
        );
        res.setCookie("sid", sid, {
          path: "/",
          sameSite: "strict",
          secure: !!site,
          httpOnly: true,
          maxAge: 2592000,
        });
        return { user: account({ id: u.id, name: u.name, avatar: u.avatar }) };
      },
    );
  app.post("/api/logout", async (r, res) => {
    sql("DELETE FROM sessions WHERE key=?").run(hash(r.cookies.sid));
    res.clearCookie("sid", {
      path: "/",
      httpOnly: true,
      sameSite: "strict",
      secure: !!site,
    });
    return { user: null };
  });
  app.post("/api/save", async (r, res) => {
    if (r.body?.action === "admin")
      return r.user && admin === String(r.user.id)
        ? traffic(counts).summary([...monitors.values()])
        : bad(res, "Acesso restrito", 403);
    if (!r.user) return bad(res, "Entre para continuar.", 401);
    const { movie, saved, position, duration, avatar } = r.body || {};
    const uid = r.user.id;
    if (r.body?.accountId != null && r.body.accountId !== uid)
      return bad(res, "Conta alterada. Atualize a página.", 409);
    if (["backup", "restore"].includes(r.body?.action)) {
      if (r.body.accountId !== uid) return bad(res, "Confirme a conta.", 409);
      if (r.body.action === "restore")
        return {
          backup: JSON.parse(
            sql("SELECT data FROM backups WHERE uid=?").get(uid)?.data ||
              "null",
          ),
        };
      try {
        const backup = JSON.stringify(unpack(r.body.backup));
        if (backup.length > 6800) throw Error();
        sql("INSERT OR REPLACE INTO backups VALUES(?,?)").run(uid, backup);
        return { ok: true };
      } catch {
        return bad(res, "Cópia inválida ou muito grande.");
      }
    }
    if (avatar !== undefined) {
      const profile = updateProfile(account(r.user), r.body);
      if (!profile) return bad(res, "Confira o apelido e as preferências.");
      sql("UPDATE users SET avatar=?,name=? WHERE id=?").run(
        avatar,
        profile.name,
        uid,
      );
      sql(
        "INSERT INTO preferences VALUES(?,?) ON CONFLICT(uid) DO UPDATE SET data=excluded.data",
      ).run(uid, JSON.stringify(profile.preferences));
      Object.assign(r.user, profile);
    } else {
      if (!(await catalog.lookup(source, movie)))
        return bad(res, "Filme inválido.");
      if (typeof saved === "boolean")
        sql(
          "INSERT INTO library(uid,movie,saved) VALUES(?,?,?) ON CONFLICT(uid,movie) DO UPDATE SET saved=excluded.saved",
        ).run(uid, movie, +saved);
      else if (
        Number.isFinite(position) &&
        Number.isFinite(duration) &&
        position >= 0 &&
        position <= duration &&
        duration <= 86400
      )
        sql(
          "INSERT INTO library(uid,movie,position,duration,stamp) VALUES(?,?,?,?,?) ON CONFLICT(uid,movie) DO UPDATE SET position=excluded.position,duration=excluded.duration,stamp=excluded.stamp",
        ).run(uid, movie, position, duration, Date.now());
      else return bad(res, "Dados inválidos.");
    }
    return { user: account(r.user) };
  });
  for (const route of [
    "/api/catalog",
    "/api/series",
    "/api/series-cover/:id",
    "/api/animes",
    "/api/anime-cover/:id",
    "/api/play/:id",
    "/api/play/:id/:file",
    "/api/play/:id/subtitle/:subId",
  ])
    app.get(route, async (req, res) => {
      const controller = new AbortController();
      res.raw.on("close", () => controller.abort());
      const pathOnly = req.url.split("?")[0];
      const useUpstream =
        !testAdapter ||
        pathOnly === "/api/series" ||
        pathOnly.startsWith("/api/series-cover/") ||
        pathOnly === "/api/animes" ||
        pathOnly.startsWith("/api/anime-cover/");
      const response = useUpstream
        ? await fetch(siteAPI + pathOnly, {
            signal: controller.signal,
            headers: req.headers.range ? { range: req.headers.range } : {},
            redirect: "error",
          })
        : await testAdapter.serveCatalog(
            catalog,
            source,
            pathOnly,
            req.headers.range,
            controller.signal,
            (m, asset, range) =>
              source
                .fetch(
                  "https://cinecorp.cz-santosf.workers.dev/api/play/" +
                    m.id +
                    (asset ? "/" + asset : ""),
                  { headers: range ? { range } : {} },
                )
                .then(
                  (r) =>
                    new Response(r.body, {
                      status: r.status,
                      headers: r.headers,
                    }),
                ),
          );
      response.headers.forEach((value, key) => {
        const lower = key.toLowerCase();
        if (
          lower === "content-encoding" ||
          lower === "content-length" ||
          lower === "transfer-encoding" ||
          lower === "connection" ||
          lower === "set-cookie" ||
          lower === "access-control-allow-origin" ||
          lower === "access-control-allow-credentials" ||
          lower === "x-frame-options" ||
          lower === "x-content-type-options" ||
          lower === "referrer-policy" ||
          lower === "permissions-policy" ||
          lower === "strict-transport-security" ||
          lower === "cross-origin-opener-policy"
        )
          return;
        res.header(key, value);
      });
      return res.code(response.status).send(response.body);
    });
  const livePeers = new Map();
  const grace = liveGrace(() => publicRoom().announce());
  app.addHook("onClose", async () => grace.clear());
  const publicRoom = () =>
    liveRoom(
      livePeers.keys(),
      (p) => livePeers.get(p),
      (p, data) => livePeers.set(p, data),
      grace,
    );
  app.get("/api/live-room", { websocket: true }, (ws, req) => {
    if (!req.headers.origin || livePeers.size >= 64) return ws.close(1008);
    livePeers.set(ws, { role: "lobby" });
    publicRoom().announce();
    ws.on("message", (data, binary) =>
      publicRoom().message(ws, binary ? null : data.toString()),
    );
    ws.on("close", () => {
      const previous = livePeers.get(ws);
      livePeers.delete(ws);
      publicRoom().disconnect(ws, previous);
    });
  });

  const animeRooms = new Map();
  app.get("/api/anime-room/:id/:role", { websocket: true }, (ws, req) => {
    const match = animeRoute.exec(req.url);
    if (!req.headers.origin || !match) return ws.close(1008);
    const [, id, role] = match;
    const room = animeRooms.get(id);
    const peers = room?.peers ?? [];
    const grace =
      room?.grace ??
      liveGrace(() => {
        announceAnime(peers);
        if (!peers.length) animeRooms.delete(id);
      });
    const state = animeAccess(
      peers,
      role,
      req.headers["sec-websocket-protocol"],
      grace,
    );
    if (!state) return ws.close(grace.get() && role === "guest" ? 1013 : 1008);
    const peer = { ws, role };
    peers.push(peer);
    animeRooms.set(id, { peers, grace });
    announceAnime(peers);
    ws.on("message", (data, binary) =>
      relayAnime(peers, ws, binary ? null : data.toString()),
    );
    ws.on("close", (code) => {
      peers.splice(peers.indexOf(peer), 1);
      animeLost(peers, state, code, grace);
      if (!peers.length && !grace.get()) animeRooms.delete(id);
    });
  });
  const rooms = new Map();
  function publicFilms() {
    const entries = [];
    for (const [id, peers] of rooms) {
      const host = peers.values().next().value;
      if (host?.readyState === 1 && host.filmState.listing)
        entries.push({
          movie: id.slice(0, 12),
          key: host.filmState.listing,
          count: peers.size,
          id,
        });
    }
    return entries;
  }
  app.get("/api/film-rooms", async () =>
    publicFilms().map(({ movie, key, count }) => ({ movie, key, count })),
  );
  app.get("/api/room/:movie/:key", { websocket: true }, async (ws, req) => {
    const { movie, key } = req.params;
    if (
      !(await catalog.lookup(source, movie)) ||
      ws.readyState !== 1 ||
      !/^(public-)?[-a-f0-9]{36}$/.test(key)
    )
      return ws.close();
    const viaListing = key.startsWith("public-");
    const id = viaListing
      ? publicFilms().find((r) => r.movie === movie && r.key === key)?.id
      : movie + key;
    if (!id) return ws.close(4004);

    const peers = rooms.get(id) || new Set();
    const list = [...peers];
    const seat = filmAdmission(
      list,
      (p) => p.filmState,
      (p, s) => {
        p.filmState = s;
      },
      ws.protocol,
    );
    if (!seat) return ws.close(1008);
    rooms.set(id, peers);
    ws.filmState = seat.state;
    list.splice(seat.index, seat.old ? 1 : 0, ws);
    peers.clear();
    list.forEach((p) => peers.add(p));
    seat.old?.close(4003, "Sessão retomada");
    const social = () =>
      filmSession(
        [...peers],
        (p) => p.filmState,
        (p, s) => {
          p.filmState = s;
        },
        (target) => {
          const list = [...peers];
          peers.clear();
          peers.add(target);
          list.forEach((p) => peers.add(p));
          announce();
        },
      );
    const announce = (joined) => {
      peers.forEach((p) => {
        try {
          if (p.readyState === 1)
            p.send(
              JSON.stringify({
                host:
                  p === peers.values().next().value && !p.filmState.returnHost,
                session: social().snapshot(),
                hasClock: !!peers.values().next().value?.filmState.clock,
                preparing: !!peers.values().next().value?.filmState.gate,
                count: peers.size,
              }),
            );
        } catch {}
      });
      social().roster(joined);
    };
    announce(ws);
    ws.on("message", (raw) => {
      if (raw.length > 1024) return ws.close(1008);
      try {
        const message = JSON.parse(raw);
        if (Number.isFinite(message.filmPing))
          return social().ping(ws, message);
        if (message.action) return social().update(ws, message.action);
        social().playback(ws, message);
      } catch {}
    });
    ws.on("close", (code) => {
      if (!peers.has(ws)) return;
      const leader = peers.values().next().value === ws;
      peers.delete(ws);
      if (leader && peers.size) {
        if (code === 4000) {
          // Saída explícita do anfitrião encerra a sala para todos.
          for (const p of [...peers]) {
            peers.delete(p);
            try {
              p.close(4004, "O anfitrião encerrou a sala.");
            } catch {}
          }
          rooms.delete(id);
          return;
        }
        const next = peers.values().next().value;
        next.filmState = filmDeparture(ws.filmState, next.filmState, code);
      }
      if (!peers.size) rooms.delete(id);
      else announce();
    });
  });
  await app.register(serve, {
    root: fileURLToPath(new URL("./dist", import.meta.url)),
  });
  return app;
}
if (import.meta.main)
  console.log(
    await (
      await createApp()
    ).listen({ port: Number(process.env.PORT || 4173), host: "127.0.0.1" }),
  );
