import { test } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "./server.mjs";
import films from "./src/films.json" with { type: "json" };
const app = await createApp(":memory:");
const post = (route, payload, cookie = "", origin = "http://localhost") =>
  app.inject({
    method: "POST",
    url: "/api/" + route,
    headers: { host: "localhost", cookie, origin },
    payload,
  });
const creds = {
  name: "Teste",
  email: "teste@example.test",
  password: crypto.randomUUID(),
  avatar: 1,
};
let cookie;
const movie = films[7].id;
test("origem e avatar inválidos", async () => {
  assert.equal(
    (await post("register", creds, "", "https://example.org")).statusCode,
    403,
  );
  assert.equal(
    (await post("register", { ...creds, avatar: 9 })).statusCode,
    400,
  );
});
test("cadastro, login e senha incorreta", async () => {
  const r = await post("register", creds);
  assert.equal(r.statusCode, 200);
  assert.equal(r.cookies[0].httpOnly, true);
  assert.equal((await post("register", creds)).statusCode, 409);
  assert.equal(
    (await post("login", { ...creds, password: "incorreta" })).statusCode,
    401,
  );
  cookie = (await post("login", creds)).headers["set-cookie"].split(";")[0];
});
test("apelido, nove avatares e preferências por conta", async () => {
  const preferences = { quality: 720, volume: 37, speed: 1.25 };
  for (let avatar = 0; avatar < 9; avatar++)
    assert.equal(
      (await post("save", { avatar, name: "  Sol ", preferences }, cookie))
        .statusCode,
      200,
    );
  for (const change of [
    { name: " " },
    { avatar: 9 },
    { preferences: { ...preferences, volume: 110 } },
    { preferences: { ...preferences, quality: 900 } },
  ])
    assert.equal(
      (await post("save", { avatar: 8, ...change }, cookie)).statusCode,
      400,
    );
  const { user } = (await post("login", creds)).json();
  assert.equal(user.name, "Sol");
  assert.equal(user.avatar, 8);
  assert.deepEqual(user.preferences, preferences);
});
test("lista, posição, avatar e isolamento", async () => {
  assert.equal((await post("save", { movie, saved: true })).statusCode, 401);
  assert.equal(
    (await post("save", { movie, saved: true }, cookie)).json().user.library[0]
      .saved,
    1,
  );
  assert.equal(
    (await post("save", { movie, duration: 50, position: 60 }, cookie))
      .statusCode,
    400,
  );
  const u = (
    await post("save", { movie, duration: 50, position: 12 }, cookie)
  ).json().user;
  assert.equal(u.library[0].position, 12);
  assert.equal(u.library[0].saved, 1);
  assert.equal(
    (await post("save", { avatar: 3 }, cookie)).json().user.avatar,
    3,
  );
  assert.equal(
    (await post("register", { ...creds, email: "b@test.test" })).json().user
      .library.length,
    0,
  );
  await post("logout", {}, cookie);
  assert.equal(
    (await post("save", { movie, saved: false }, cookie)).statusCode,
    401,
  );
});
test("mídia desconhecida e range inválido", async () => {
  assert.equal((await app.inject("/api/play/foo")).statusCode, 404);
  assert.equal(
    (
      await app.inject({
        url: "/api/play/" + movie,
        headers: { range: "unknown" },
      })
    ).statusCode,
    416,
  );
});
test.after(() => app.close());
import { edge, frontend, allowedOrigin, mediaOrigin } from "./src/settings.js";
test("somente o domínio de produção usa a ponte Vercel", () => {
  assert.equal(mediaOrigin(frontend), edge);
  assert.equal(mediaOrigin("http://localhost:4173"), "http://localhost:4173");
  assert.ok(allowedOrigin(edge, frontend));
  assert.ok(!allowedOrigin(edge, frontend + ".example.org"));
  assert.ok(!allowedOrigin(edge, "https://preview.vercel.app"));
});

import {
  videoId,
  followClock,
  liveKey,
  liveSource,
  playerUrl,
} from "./src/live.js";
test("Lives aceita somente IDs do YouTube em origens conhecidas", () => {
  const id = "M7lc1UVf-VE";
  for (const url of [
    "https://youtu.be/" + id,
    "https://www.youtube.com/live/" + id + "?si=abc",
    "https://youtube.com/watch?v=" + id,
  ])
    assert.equal(videoId(url), id);
  for (const url of [
    "https://youtube.com.evil.test/live/" + id,
    "https://youtu.be/abc",
    "javascript:alert(1)",
    "https://youtu.be/",
  ])
    assert.equal(videoId(url), null);
});
test("Lives filtra oscilações e mensagens antigas, compensa latência e evita saltos repetidos", () => {
  const seeks = [];
  const p = {
    getPlayerState: () => 1,
    getCurrentTime: () => 20,
    seekTo: (t) => seeks.push(t),
  };
  const tick = followClock();
  const send = (time, now, lag = 0) =>
    tick(p, { time, at: now - lag, playing: true }, now);
  send(14, 1000);
  send(20, 2000);
  send(26, 3000);
  send(26, 4000, 3500);
  assert.deepEqual(seeks, []);
  send(26, 5000);
  send(26, 6000, 200);
  send(26, 7000);
  send(26, 8000);
  assert.deepEqual(seeks, [26.2]);
});

test("Links da aba Lives mantêm só o canal ou vídeo e usam os players oficiais", () => {
  assert.equal(
    liveKey("https://youtube.com/shorts/M7lc1UVf-VE"),
    "M7lc1UVf-VE",
  );
  for (const [url, key, embed] of [
    [
      "https://kick.com/Cine-Test/?foo=bar",
      "kick/cine-test",
      "https://player.kick.com/cine-test?autoplay=true&muted=true",
    ],
    [
      "https://www.twitch.tv/Gaules?parent=foo",
      "twitch/gaules",
      "https://player.twitch.tv/?parent=cinecorpomp.vercel.app&autoplay=true&muted=true&channel=gaules",
    ],
    [
      "https://m.twitch.tv/videos/123456",
      "twitch/videos/123456",
      "https://player.twitch.tv/?parent=cinecorpomp.vercel.app&autoplay=true&muted=true&video=v123456",
    ],
  ]) {
    assert.equal(liveKey(url), key);
    assert.equal(playerUrl(liveSource(key), "cinecorpomp.vercel.app"), embed);
  }
});
test("Recusa páginas não suportadas e canais inválidos também no fragmento", () => {
  for (const link of [
    "https://kick.com.evil.test/x",
    "https://www.twitch.tv/directory",
    "http://kick.com/a",
    "https://kick.com/a/videos/1",
    "https://twitch.tv/abc/clip/123",
    "https://user@kick.com/a",
    "https://kick.com:8443/a",
  ])
    assert.equal(liveKey(link), null);
  for (const key of [
    "kick/channel?test",
    "twitch/videos/abc",
    "twitch/abc&parent=other",
    "kick/%2f",
    "twitch//",
  ])
    assert.equal(liveSource(key), null);
});

import { liveRoom } from "./live-room.js";
test("Sala pública: controle exclusivo, entrada explícita, limite e fim da transmissão", () => {
  const sockets = Array.from({ length: 13 }, () => ({
    readyState: 1,
    data: { role: "lobby" },
    inbox: [],
    send(raw) {
      this.inbox.push(JSON.parse(raw));
    },
  }));
  const [host, guest, visitor] = sockets;
  const room = () =>
    liveRoom(
      sockets,
      (p) => p.data,
      (p, data) => (p.data = data),
    );
  const send = (p, m) => room().message(p, JSON.stringify(m));
  const key = "M7lc1UVf-VE",
    queue = ["kick/gaules"];
  for (const bad of [
    [key],
    ["kick/x?url=foo"],
    ["twitch/abc", "twitch/abc"],
    Array.from({ length: 21 }, (_, i) => "kick/x" + i),
  ]) {
    send(host, { type: "open", key, queue: bad });
    assert.equal(host.data.role, "lobby");
  }
  send(host, { type: "open", key, queue });
  assert.equal(visitor.inbox.at(-1).key, key);
  assert.equal(visitor.inbox.at(-1).queue, undefined);
  send(guest, { type: "open", key, queue: [] });
  send(guest, { type: "join", key: "kick/gaules" });
  assert.equal(guest.data.role, "lobby");
  send(guest, { type: "join", key });
  assert.deepEqual(guest.inbox.at(-1).queue, queue);
  send(guest, { type: "update", key: "kick/gaules", queue: [] });
  assert.equal(host.data.key, key);
  const clock = { type: "clock", key, time: 325, playing: true };
  send(guest, clock);
  send(host, { ...clock, time: -10 });
  send(host, { ...clock, key: "kick/gaules" });
  assert.equal(
    guest.inbox.some((m) => m.type === "clock"),
    false,
  );
  send(host, clock);
  assert.deepEqual(guest.inbox.at(-1), clock);
  assert.equal(
    visitor.inbox.some((m) => m.type === "clock"),
    false,
  );
  for (const p of sockets.slice(2)) send(p, { type: "join", key });
  assert.equal(sockets.at(-1).data.role, "lobby");
  assert.equal(sockets.at(-1).inbox.at(-1).type, "error");
  send(host, { type: "leave" });
  assert.ok(sockets.every((p) => p.data.role === "lobby"));
  assert.equal(visitor.inbox.at(-1).key, "");
});
