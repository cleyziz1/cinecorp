import { liveRoom } from "./live-room.js";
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
import streams from "./streams.json" with { type: "json" };

const token = () => randomBytes(32).toString("hex");
const hash = (s) =>
  createHash("sha256")
    .update(s || "")
    .digest("hex");
const derive = (p, s) =>
  promisify(scrypt)(p, s, 64, { N: 32768, maxmem: 64 * 1024 * 1024 });
const upstream = "https://cine-pomp.cz-santosf.workers.dev";
export async function createApp(path = "cine.sqlite") {
  const site = process.env.PUBLIC_ORIGIN
    ? new URL(process.env.PUBLIC_ORIGIN)
    : null;
  if (site && site.protocol !== "https:")
    throw Error("PUBLIC_ORIGIN exige HTTPS");
  const app = Fastify({ bodyLimit: 8192 });
  const db = new DatabaseSync(path);
  db.exec(`CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,email TEXT UNIQUE,name TEXT,salt TEXT,password BLOB,avatar INTEGER);
CREATE TABLE IF NOT EXISTS preferences(uid INTEGER PRIMARY KEY, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(key TEXT PRIMARY KEY,uid INTEGER,expires INTEGER);
CREATE TABLE IF NOT EXISTS library(uid INTEGER,movie TEXT,saved INTEGER DEFAULT 0,position REAL DEFAULT 0,duration REAL DEFAULT 0,stamp INTEGER DEFAULT 0,PRIMARY KEY(uid,movie))`);
  app.addHook("onClose", async () => db.close());
  const sql = (s) => db.prepare(s);
  await app.register(cookies);
  await app.register(rate, { global: false });
  await app.register(websocket, { options: { maxPayload: 1024 } });
  app.addHook("onRequest", async (req, res) => {
    res
      .header("X-Content-Type-Options", "nosniff")
      .header("Referrer-Policy", "no-referrer")
      .header("X-Frame-Options", "DENY");
    if (req.url.startsWith("/api/")) res.header("Cache-Control", "no-store");
    if (
      (site
        ? req.host !== site.host
        : !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.host)) ||
      (req.headers.origin &&
        req.headers.origin !== (site?.origin || "http://" + req.host))
    )
      return res.code(403).send({ error: "Origem inválida" });
    req.user = sql(
      "SELECT id,name,avatar FROM users JOIN sessions ON uid=id WHERE key=? AND expires>?",
    ).get(hash(req.cookies.sid), Date.now());
  });
  const account = (u) =>
    u
      ? {
          ...u,
          preferences: JSON.parse(
            sql("SELECT data FROM preferences WHERE uid=?").get(u.id)?.data ||
              "null",
          ),
          library: sql(
            "SELECT movie,saved,position,duration FROM library WHERE uid=? ORDER BY stamp DESC",
          ).all(u.id),
        }
      : null;
  app.get("/api/me", async (r) => ({ user: account(r.user) }));

  const bad = (res, error, code = 400) => res.code(code).send({ error });
  for (const route of ["register", "login"])
    app.post(
      "/api/" + route,
      { config: { rateLimit: { max: 15, timeWindow: "1 minute" } } },
      async (req, res) => {
        const { email, password, name, avatar } = req.body || {};
        if (
          typeof email !== "string" ||
          !/^\S+@[^\s@]+\.\S+$/.test(email) ||
          email.length > 254 ||
          typeof password !== "string" ||
          password.length < 8 ||
          password.length > 128
        )
          return bad(res, "Confira o e-mail e a senha (8 a 128 caracteres).");
        const mail = email.toLowerCase();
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
        if (!u || !timingSafeEqual(key, u.password))
          return bad(res, "E-mail ou senha incorretos.", 401);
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
    res.clearCookie("sid", { path: "/" });
    return { user: null };
  });
  app.post("/api/save", async (r, res) => {
    if (!r.user) return bad(res, "Entre para continuar.", 401);
    const { movie, saved, position, duration, avatar } = r.body || {};
    const uid = r.user.id;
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
      if (typeof movie !== "string" || !Object.hasOwn(streams, movie))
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
  app.get("/api/play/:id", async (req, res) => {
    const { id } = req.params;
    if (!Object.hasOwn(streams, id)) return res.code(404).send();
    const range = req.headers.range;
    if (range && !/^bytes=\d*-\d*$/.test(range)) return res.code(416).send();
    const controller = new AbortController();
    res.raw.on("close", () => controller.abort());
    const response = await fetch(upstream + streams[id], {
      headers: range ? { range } : {},
      signal: controller.signal,
    });
    if (
      !response.ok ||
      !response.headers.get("content-type")?.match(/video|octet-stream/)
    ) {
      await response.body?.cancel();
      return res.code(response.status === 416 ? 416 : 502).send();
    }
    for (const h of [
      "content-type",
      "accept-ranges",
      "content-length",
      "content-range",
    ])
      if (response.headers.has(h)) res.header(h, response.headers.get(h));
    return res.code(response.status).send(response.body);
  });
  const livePeers = new Map();
  const publicRoom = () =>
    liveRoom(
      livePeers.keys(),
      (p) => livePeers.get(p),
      (p, data) => livePeers.set(p, data),
    );
  app.get("/api/live-room", { websocket: true }, (ws, req) => {
    if (!req.headers.origin || livePeers.size >= 64) return ws.close(1008);
    livePeers.set(ws, { role: "lobby" });
    publicRoom().announce();
    ws.on("message", (data, binary) =>
      publicRoom().message(ws, binary ? null : data.toString()),
    );
    ws.on("close", () => {
      livePeers.delete(ws);
      publicRoom().announce();
    });
  });
  const rooms = new Map();
  app.get("/api/room/:movie/:key", { websocket: true }, (ws, req) => {
    const { movie, key } = req.params;
    if (!Object.hasOwn(streams, movie) || !/^[-a-f0-9]{36}$/.test(key))
      return ws.close();
    const id = movie + key;
    const peers = rooms.get(id) || new Set();
    if (peers.size >= 12) return ws.close();
    rooms.set(id, peers);
    peers.add(ws);
    const announce = () =>
      peers.forEach((p) =>
        p.send(
          JSON.stringify({
            host: p === peers.values().next().value,
            count: peers.size,
          }),
        ),
      );
    announce();
    ws.on("message", (raw) => {
      if (peers.values().next().value !== ws) return;
      try {
        const { time, paused } = JSON.parse(raw);
        if (
          Number.isFinite(time) &&
          time >= 0 &&
          time < 86400 &&
          typeof paused === "boolean"
        )
          peers.forEach((p) => {
            if (p !== ws) p.send(JSON.stringify({ time, paused }));
          });
      } catch {}
    });
    ws.on("close", () => {
      peers.delete(ws);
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
