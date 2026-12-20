import test from "node:test";
import assert from "node:assert/strict";
import { scheduleDecoded } from "../src/decodedAudio.js";
import { isPortugueseSubtitle, wantsPortuguese } from "../src/subtitlePolicy.js";

test("Após 600 ms de atraso, descarta áudio vencido e ajusta a velocidade", async () => {
  const starts = [];
  const video = { playbackRate: 1 };
  const context = {
    currentTime: 0.6,
    createBufferSource() {
      return {
        playbackRate: {},
        connect() {},
        start(at, offset) {
          starts.push({ at, offset, rate: this.playbackRate.value });
        },
      };
    },
  };
  async function* frames() {
    for (let i = 0; i < 10; i++)
      yield { buffer: { duration: 0.04 }, timestamp: i * 0.04 };
    yield { buffer: { duration: 0.04 }, timestamp: 0.6 };
    video.playbackRate = 1.04;
    yield { buffer: { duration: 0.04 }, timestamp: 0.64 };
  }
  await scheduleDecoded(
    video, context, {}, new Set(), frames(), () => 0.6, () => true, () => {},
  );
  assert.equal(starts.length, 2);
  assert.ok(starts[0].at >= context.currentTime);
  assert.ok(starts[1].at >= starts[0].at + 0.04);
  assert.equal(starts[1].rate, 1.04);
});

test("Automação só seleciona legendas em português para áudio compatível", () => {
  assert.equal(isPortugueseSubtitle({ label: "French" }), false);
  assert.equal(isPortugueseSubtitle({ lang: "fr", label: "PT" }), false);
  assert.equal(isPortugueseSubtitle({ name: "filme.pt-BR.srt" }), true);
  assert.equal(wantsPortuguese(true, "pt", "PT"), false);
  assert.equal(wantsPortuguese(true, "original", "JP"), true);
  assert.equal(wantsPortuguese(false, null, "Português"), false);
  assert.equal(wantsPortuguese(false, null, "Sem faixa em português no arquivo"), true);
});
