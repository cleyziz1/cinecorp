import test from "node:test";
import assert from "node:assert/strict";
import { cleanIntroTitle, normalizeIntroRange } from "../src/animeIntro.js";

test("cleanIntroTitle strips season and dub/leg suffixes", () => {
  assert.equal(
    cleanIntroTitle("Kusuriya no Hitorigoto - Temporada 2 Dublado"),
    "Kusuriya no Hitorigoto",
  );
  assert.equal(
    cleanIntroTitle("Chainsaw Man S01 Legendado"),
    "Chainsaw Man",
  );
  assert.equal(
    cleanIntroTitle("Bungo Stray Dogs Wan!"),
    "Bungo Stray Dogs Wan!",
  );
});

test("normalizeIntroRange accepts [start, end] array or positive number", () => {
  assert.deepEqual(normalizeIntroRange([12, 102]), [12, 102]);
  assert.deepEqual(normalizeIntroRange(88), [0, 88]);
  assert.equal(normalizeIntroRange(null), null);
  assert.equal(normalizeIntroRange(undefined), null);
  assert.equal(normalizeIntroRange([90, 90]), null);
  assert.equal(normalizeIntroRange([100, 50]), null);
  assert.equal(normalizeIntroRange(0), null);
});
