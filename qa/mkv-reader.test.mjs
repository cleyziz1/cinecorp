import test from "node:test";
import assert from "node:assert/strict";
import { createMkvSubtitleReader } from "../src/mkvSubs.js";

for (const [status, range] of [
  [200, "bytes 0-15/16"],
  [206, "bytes 1-15/16"],
  [206, "bytes 0-9/16"],
]) {
  test(`MKV rejeita ${status} ${range} antes de ler o corpo`, async () => {
    let reads = 0;
    let failures = 0;
    const response = {
      status,
      headers: { get: (key) => (key === "content-range" ? range : null) },
      get body() {
        reads++;
        throw Error("corpo indisponível");
      },
      arrayBuffer() {
        reads++;
        return new ArrayBuffer(16);
      },
    };
    const reader = createMkvSubtitleReader(
      "mock",
      async () => response,
      null,
      () => failures++,
    );
    assert.equal(await reader.init(), null);
    assert.equal(failures, 1);
    assert.equal(reads, 0);
    reader.dispose();
  });
}

test("MKV sem Cues lê uma faixa de texto por intervalos e libera a sessão", async () => {
  // Elementos EBML pequenos com tamanho de um byte.
  const element = (id, ...payload) => [...id, 0x80 | payload.length, ...payload];
  const ascii = (str) => Array.from(str, (c) => c.charCodeAt(0));
  const track = element(
    [0xae],
    ...element([0xd7], 1),
    ...element([0x83], 17),
    ...element([0x22, 0xb5, 0x9c], ...ascii("por")),
    ...element([0x86], ...ascii("S_TEXT/UTF8")),
  );
  const cluster = element(
    [0x1f, 0x43, 0xb6, 0x75],
    ...element([0xe7], 3, 232),
    ...element([0xa3], 0x81, 0, 0, 0, ...ascii("Ola")),
  );
  const data = Uint8Array.from(
    element(
      [0x18, 0x53, 0x80, 0x67],
      ...element([0x16, 0x54, 0xae, 0x6b], ...track),
      ...cluster,
    ),
  );
  const offsets = [];
  const reader = createMkvSubtitleReader("mock", async (_, { headers }) => {
    const [, first, last] = /^bytes=(\d+)-(\d+)$/.exec(headers.Range);
    const start = Number(first);
    const end = Math.min(data.length - 1, Number(last));
    offsets.push(start);
    return new Response(data.slice(start, end + 1), {
      status: 206,
      headers: { "Content-Range": `bytes ${start}-${end}/${data.length}` },
    });
  });
  assert.equal((await reader.init())?.code, "PT");
  await reader.loadAround(1);
  assert.equal(reader.cueAt(0.9), "");
  assert.equal(reader.cueAt(1), "Ola");
  assert.equal(reader.cueAt(4), "");
  reader.dispose();
  await reader.loadAround(2);
  assert.equal(reader.cueAt(1), "");
  assert.deepEqual(offsets, [0, data.length - cluster.length]);
});

test("MKV aborta leitura ativa ao trocar de vídeo sem notificar falha", async () => {
  let signal;
  let failures = 0;
  const reader = createMkvSubtitleReader(
    "mock",
    (_, options) => {
      signal = options.signal;
      return new Promise((_, reject) => {
        signal.addEventListener("abort", () => reject(Error("abort")));
      });
    },
    null,
    () => failures++,
  );
  const pending = reader.init();
  reader.dispose();
  assert.equal(signal.aborted, true);
  assert.equal(await pending, null);
  assert.equal(failures, 0);
});
