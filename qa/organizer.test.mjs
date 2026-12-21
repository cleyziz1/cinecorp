import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { classifyFile, cleanName, organizeOnce } from "../organizer.mjs";

test("cleanName remove tags técnicas e códigos de episódio", () => {
  assert.equal(cleanName("1917.2019.720p.BluRay.Dublado.mp4"), "1917 2019");
  assert.equal(cleanName("Loki - 1ª Temporada - Episódio 02.mp4"), "Loki");
  assert.equal(cleanName("Chainsaw Man S01E05 1080p.mkv"), "Chainsaw Man");
});

test("classifyFile separa filmes, séries e animes nas pastas corretas", () => {
  const movie = classifyFile("Duna.1080p.mp4");
  assert.equal(movie.kind, "Filmes");
  assert.equal(movie.destRel, path.join("Filmes", "Duna.mp4"));

  const series = classifyFile("Loki - 2ª Temporada - Episódio 03.mp4");
  assert.equal(series.kind, "Series");
  assert.equal(series.season, 2);
  assert.equal(series.episode, 3);
  assert.equal(
    series.destRel,
    path.join("Series", "Loki", "Temporada 2", "Loki - S02E03.mp4"),
  );

  const anime = classifyFile("Animes/Chainsaw Man/T1 - EP 04.mkv");
  assert.equal(anime.kind, "Animes");
  assert.equal(
    anime.destRel,
    path.join(
      "Animes",
      "Chainsaw Man",
      "Temporada 1",
      "Chainsaw Man - S01E04.mkv",
    ),
  );

  const animeByHint = classifyFile("Frieren S01E01.mp4", {
    animes: ["Frieren"],
  });
  assert.equal(animeByHint.kind, "Animes");
});

test("organizeOnce organiza arquivos e evita duplicatas na segunda execução", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cinecorp-org-"));
  const inputDir = path.join(tmp, "entrada");
  const outputDir = path.join(tmp, "pronto");
  fs.mkdirSync(path.join(inputDir, "Animes", "Frieren"), { recursive: true });
  fs.writeFileSync(path.join(inputDir, "Oppenheimer.mp4"), "video-filme");
  fs.writeFileSync(path.join(inputDir, "Loki - S01E02.mp4"), "video-serie");
  fs.writeFileSync(
    path.join(inputDir, "Loki - S01E02.srt"),
    "1\n00:00:00,000 --> 00:00:02,000\nOi\n",
  );
  fs.writeFileSync(
    path.join(inputDir, "Animes", "Frieren", "EP 01.mp4"),
    "video-anime",
  );

  try {
    const first = organizeOnce({ inputDir, outputDir });
    assert.equal(first.organized.length, 4);
    assert.ok(fs.existsSync(path.join(outputDir, "Filmes", "Oppenheimer.mp4")));
    assert.ok(
      fs.existsSync(
        path.join(
          outputDir,
          "Series",
          "Loki",
          "Temporada 1",
          "Loki - S01E02.mp4",
        ),
      ),
    );
    assert.ok(
      fs.existsSync(
        path.join(
          outputDir,
          "Series",
          "Loki",
          "Temporada 1",
          "Loki - S01E02.srt",
        ),
      ),
    );
    assert.ok(
      fs.existsSync(
        path.join(
          outputDir,
          "Animes",
          "Frieren",
          "Temporada 1",
          "Frieren - S01E01.mp4",
        ),
      ),
    );

    const second = organizeOnce({ inputDir, outputDir });
    assert.equal(second.organized.length, 0);
    assert.equal(second.skipped.length, 4);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
