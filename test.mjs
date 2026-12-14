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
    (await post("register", { ...creds, avatar: 7 })).statusCode,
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
