// Exclusivo para a instância local do emulador. Não seguir redirecionamentos.
import assert from "node:assert/strict";
const base = "http://127.0.0.1:5198";
const creds = {
  name: "Conta de teste",
  avatar: 2,
  email: crypto.randomUUID() + "@example.test",
  password: crypto.randomUUID(),
};
async function send(route, payload, cookie = "", expected = 200) {
  const response = await fetch(base + "/api/" + route, {
    method: "POST",
    redirect: "error",
    headers: { origin: base, cookie, "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  assert.equal(response.status, expected, route + " · HTTP " + response.status);
  const data = await response.json();
  return { ...data, cookie: response.headers.get("set-cookie")?.split(";")[0] };
}
const { user, cookie } = await send("register", creds);
assert(user.id);
assert(cookie);
await send("save", { action: "admin" }, cookie, 403);
const accountId = user.id,
  backup = { version: 1, films: {}, options: { crew: "hover" }, lists: [] };
await send("save", { action: "backup", accountId, backup }, cookie);
assert.deepEqual(
  (await send("save", { action: "restore", accountId }, cookie)).backup,
  backup,
);
await send("save", { action: "restore", accountId: "outra" }, cookie, 409);
const { code } = await send("login", { ...creds, action: "issue" }, cookie);
assert.match(code, /^[a-f0-9]{64}$/);
const password = crypto.randomUUID();
const recover = { ...creds, password, action: "recover", code };
await send("login", recover);
await send("login", recover, "", 401);
await send("save", { action: "restore", accountId }, cookie, 401);
const login = await send("login", { ...creds, password });
assert.equal(login.user.id, accountId);
await send("login", { ...creds, password, action: "endAll" }, login.cookie);
await send("save", { action: "restore", accountId }, login.cookie, 401);
console.log("Conta, cópia, isolamento, recuperação e revogação no emulador OK");
