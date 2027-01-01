import test from "node:test";
import assert from "node:assert/strict";
import {
  extractFolderId,
  cleanAnimeTitle,
  detectSeasonNumber,
  parseEpisodeInfo,
  scanAnimeFolder,
  scanAnimes,
} from "../anime-drive.mjs";
import { Directory, stream } from "../reader.mjs";
import { filmAdmission, filmDeparture, filmSession } from "../film-session.js";
import {
  originalAnimeTrack,
  trackDisplayName,
  chooseAudioTrack,
} from "../src/audioChoice.js";

test("extractFolderId accepts valid Drive URLs and IDs, rejects unsafe inputs", () => {
  assert.equal(
    extractFolderId("1vcZh49MRN62DWjsUvCsoNU9nj2PalK7y"),
    "1vcZh49MRN62DWjsUvCsoNU9nj2PalK7y",
  );
  assert.equal(
    extractFolderId(
      "https://drive.google.com/drive/folders/1vcZh49MRN62DWjsUvCsoNU9nj2PalK7y?usp=sharing",
    ),
    "1vcZh49MRN62DWjsUvCsoNU9nj2PalK7y",
  );
  assert.equal(
    extractFolderId(
      "https://drive.google.com/drive/u/0/folders/1vcZh49MRN62DWjsUvCsoNU9nj2PalK7y",
    ),
    "1vcZh49MRN62DWjsUvCsoNU9nj2PalK7y",
  );
  assert.equal(
    extractFolderId(
      "https://drive.google.com/open?id=1vcZh49MRN62DWjsUvCsoNU9nj2PalK7y",
    ),
    "1vcZh49MRN62DWjsUvCsoNU9nj2PalK7y",
  );
  assert.equal(extractFolderId("https://evil.com/drive/folders/1234567890"), null);
  assert.equal(extractFolderId("http://drive.google.com/drive/folders/1234567890"), null);
  assert.equal(extractFolderId("abc"), null);
  assert.equal(extractFolderId(""), null);
});

test("cleanAnimeTitle strips release tags and brackets", () => {
  assert.equal(
    cleanAnimeTitle("[1080p] Frieren.e.a.Jornada (Dublado)"),
    "Frieren e a Jornada",
  );
  assert.equal(
    cleanAnimeTitle("Attack_on_Titan_BluRay_DUAL_1080p"),
    "Attack on Titan",
  );
  assert.equal(cleanAnimeTitle("Jujutsu Kaisen [WEB-DL]"), "Jujutsu Kaisen");
  assert.equal(
    cleanAnimeTitle("Bungo Stray Dogs Wan! S01 VOSTFR WEB -Tsundere-Raws (CR)"),
    "Bungo Stray Dogs Wan!",
  );
  assert.equal(
    cleanAnimeTitle("That Time I Got Reincarnated as a Slime S04"),
    "That Time I Got Reincarnated as a Slime",
  );
  assert.equal(
    cleanAnimeTitle("[Trix] Kusuriya no Hitorigoto S01 - (WEB 1080p AV1) [Multi Subs]"),
    "Kusuriya no Hitorigoto",
  );
});

test("detectSeasonNumber detects Portuguese and English season folders", () => {
  assert.equal(detectSeasonNumber("Temporada 2"), 2);
  assert.equal(detectSeasonNumber("Season 03"), 3);
  assert.equal(detectSeasonNumber("S02"), 2);
  assert.equal(detectSeasonNumber("2ª Temporada"), 2);
  assert.equal(detectSeasonNumber("T1"), 1);
  assert.equal(detectSeasonNumber("_Legendas"), null);
});

test("parseEpisodeInfo parses SxxExx, NxNN, Ep, and plain numbers", () => {
  assert.deepEqual(
    parseEpisodeInfo("Frieren.S02E05.O.Fim.da.Jornada.1080p.mkv"),
    {
      season: 2,
      episode: 5,
      title: "Episódio 5 · O Fim da Jornada",
      episodeTitle: "O Fim da Jornada",
    },
  );
  const e2 = parseEpisodeInfo("Naruto 1x12 [720p].mp4");
  assert.equal(e2.season, 1);
  assert.equal(e2.episode, 12);

  const e3 = parseEpisodeInfo("One Piece - Ep 03 (Dublado).mp4");
  assert.equal(e3.episode, 3);

  const e4 = parseEpisodeInfo("Bleach - 07 [2022] [1080p].mkv");
  assert.equal(e4.episode, 7);

  const e5 = parseEpisodeInfo("Episódio 10.mp4");
  assert.equal(e5.episode, 10);
});

test("scanAnimeFolder handles seasons, covers, backdrops, subtitles, and sorting", async () => {
  const tree = {
    FOLDER_ANIME_01: [
      {
        id: "COVER_FILE_ID_01",
        name: "capa.jpg",
        mimeType: "image/jpeg",
        size: "250000",
        capabilities: { canDownload: true },
      },
      {
        id: "BACKDROP_ID_01",
        name: "fundo.jpg",
        mimeType: "image/jpeg",
        size: "500000",
        capabilities: { canDownload: true },
      },
      {
        id: "SUB_FOLDER_S1_01",
        name: "Temporada 1",
        mimeType: "application/vnd.google-apps.folder",
      },
      {
        id: "SUB_FOLDER_S2_01",
        name: "Temporada 2",
        mimeType: "application/vnd.google-apps.folder",
      },
      {
        id: "SUB_FOLDER_LEG_01",
        name: "_Legendas",
        mimeType: "application/vnd.google-apps.folder",
      },
    ],
    SUB_FOLDER_S1_01: [
      {
        id: "EP_S1E02_FILE_ID",
        name: "Meu Anime - Ep 02 [1080p].mkv",
        mimeType: "video/x-matroska",
        size: "400000000",
        createdTime: "2026-12-01T10:00:00Z",
        videoMediaMetadata: { width: 1920, height: 1080, durationMillis: "1440000" },
        capabilities: { canDownload: true },
      },
      {
        id: "EP_S1E01_FILE_ID",
        name: "Meu Anime - Ep 01 [1080p].mp4",
        mimeType: "video/mp4",
        size: "350000000",
        createdTime: "2026-12-01T09:00:00Z",
        videoMediaMetadata: { width: 1920, height: 1080, durationMillis: "1440000" },
        capabilities: { canDownload: true },
      },
    ],
    SUB_FOLDER_S2_01: [
      {
        id: "EP_S2E01_FILE_ID",
        name: "Meu Anime S02E01.mp4",
        mimeType: "video/mp4",
        size: "380000000",
        createdTime: "2026-12-02T09:00:00Z",
        capabilities: { canDownload: true },
      },
    ],
    SUB_FOLDER_LEG_01: [
      {
        id: "SUB_EP1_EN_FILE",
        name: "Meu Anime - Ep 01.en.srt",
        mimeType: "text/plain",
        size: "12000",
        capabilities: { canDownload: true },
      },
      {
        id: "SUB_EP1_PT_FILE",
        name: "Meu Anime - Ep 01.pt-BR.vtt",
        mimeType: "text/vtt",
        size: "12500",
        capabilities: { canDownload: true },
      },
      {
        id: "SUB_EP2_PT_FILE",
        name: "Meu Anime - Ep 02.pt-BR.srt",
        mimeType: "text/plain",
        size: "11000",
        capabilities: { canDownload: true },
      },
    ],
  };

  const result = await scanAnimeFolder(
    {},
    "FOLDER_ANIME_01",
    "Meu Anime [1080p]",
    async (_env, id) => tree[id] || [],
  );

  assert.equal(result.anime.title, "Meu Anime");
  assert.equal(result.anime.poster, "/api/anime-cover/COVER_FILE_ID_01");
  assert.equal(result.anime.backdrop, "/api/anime-cover/BACKDROP_ID_01");
  assert.deepEqual(result.anime.seasons, [1, 2]);
  assert.equal(result.anime.episodeCount, 3);
  assert.equal(result.anime.subtitleCount, 3);

  // Ordenação natural por temporada e episódio
  assert.equal(result.anime.episodes[0].season, 1);
  assert.equal(result.anime.episodes[0].episode, 1);
  assert.equal(result.anime.episodes[1].season, 1);
  assert.equal(result.anime.episodes[1].episode, 2);
  assert.equal(result.anime.episodes[2].season, 2);
  assert.equal(result.anime.episodes[2].episode, 1);

  // IDs de 12 chars hex (compatíveis com /api/play e /api/room)
  for (const ep of result.anime.episodes) {
    assert.match(ep.id, /^[a-f0-9]{12}$/);
    assert.equal(ep.roomDirect, true);
  }

  // Legendas em Português vêm primeiro
  assert.equal(result.anime.episodes[0].subtitles.length, 2);
  assert.equal(
    result.anime.episodes[0].subtitles[0].label,
    "Português (VTT)",
  );
  assert.equal(result.anime.episodes[0].subtitles[1].label, "Inglês (SRT)");
  assert.equal(
    result.anime.episodes[1].subtitles[0].label,
    "Português (SRT)",
  );

  // Stream plan e legenda funcionam com o mesmo stream() de filmes
  const ep1Row = result.rows[0];
  const planRes = await stream({}, ep1Row, "plan", null, null, async () => {
    throw Error("não deveria acessar rede no plan");
  });
  const plan = await planRes.json();
  assert.equal(plan.subtitles.length, 2);
  assert.equal(plan.subtitles[0].id, "SUB_EP1_PT_FILE");

  const subRes = await stream(
    {},
    ep1Row,
    "subtitle/SUB_EP1_PT_FILE",
    null,
    null,
    async () => new Response("WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nOlá!", { status: 200 }),
  );
  assert.equal(subRes.status, 200);
  const subText = await subRes.text();
  assert.match(subText, /WEBVTT/);
});

test("scanAnimes discovers Cine pompeia/Animes and prioritizes imported folders", async () => {
  const tree = {
    ROOT_FOLDER_01: [
      {
        id: "ANIMES_ROOT_01",
        name: "Animes",
        mimeType: "application/vnd.google-apps.folder",
      },
    ],
    ANIMES_ROOT_01: [
      {
        id: "AUTO_ANIME_01",
        name: "Dungeon Meshi",
        mimeType: "application/vnd.google-apps.folder",
      },
    ],
    AUTO_ANIME_01: [
      {
        id: "AUTO_EP_01_FILE",
        name: "Dungeon Meshi - 01.mp4",
        mimeType: "video/mp4",
        size: "250000000",
        capabilities: { canDownload: true },
      },
    ],
    IMPORTED_ANIME_01: [
      {
        id: "IMP_EP_01_FILE",
        name: "Solo Leveling - 01.mp4",
        mimeType: "video/mp4",
        size: "300000000",
        capabilities: { canDownload: true },
      },
    ],
  };

  const env = { CINECORP_READER: JSON.stringify({ folder: "ROOT_FOLDER_01" }) };
  const res = await scanAnimes(
    env,
    [{ folderId: "IMPORTED_ANIME_01", title: "Solo Leveling" }],
    async (_e, id) => tree[id] || [],
  );

  assert.equal(res.animes.length, 2);
  assert.deepEqual(
    res.animes.map((a) => a.title),
    ["Dungeon Meshi", "Solo Leveling"],
  );
  assert.equal(Object.keys(res.episodesById).length, 2);
});

test("Watch Together room admission, host transfer, and departure work cleanly", () => {
  const host = { id: "host", state: null, sent: [], send(m) { this.sent.push(JSON.parse(m)); } };
  const guest = { id: "guest", state: null, sent: [], send(m) { this.sent.push(JSON.parse(m)); } };
  const get = (p) => p.state;
  const set = (p, film) => { p.state = film; };

  const hostProtocol = "film." + crypto.randomUUID();
  const guestProtocol = "film." + crypto.randomUUID();
  const hSeat = filmAdmission([], get, set, hostProtocol);
  assert.equal(hSeat.index, 0);
  assert.equal(hSeat.state.ticket, hostProtocol);
  set(host, hSeat.state);

  const gSeat = filmAdmission([host], get, set, guestProtocol);
  assert.equal(gSeat.index, 1);
  assert.equal(gSeat.state.ticket, guestProtocol);
  set(guest, gSeat.state);

  // Anfitrião tranca a sala; terceiro participante é bloqueado
  const social = filmSession([host, guest], get, set, () => {});
  assert.equal(social.update(host, { kind: "lock", value: true }), true);
  assert.equal(host.state.locked, true);
  assert.equal(filmAdmission([host, guest], get, set, "film." + crypto.randomUUID()), null);

  // Queda abrupta do anfitrião reserva o retorno sem perder o relógio
  const afterDrop = filmDeparture(host.state, guest.state, 1006);
  assert.ok(afterDrop.returnHost);
  assert.equal(afterDrop.returnHost.ticket, hostProtocol);
});

test("Directory handles anime lookup and cover allowlist safely", async () => {
  const store = new Map();
  const storage = {
    kv: {
      get: (k) => store.get(k),
      put: (k, v) => store.set(k, v),
      delete: (k) => store.delete(k),
    },
    transactionSync: (fn) => fn(),
  };
  const dir = new Directory(storage, {});
  const epId = "abcdef123456";
  dir.saveAnimes({
    checked: Date.now(),
    animes: [{ id: "111111222222", folderId: "FOLDER_X_1234", title: "Teste", episodes: [{ id: epId }] }],
    episodesById: {
      [epId]: {
        movie: { id: epId, title: "Teste · Episódio 1", isAnime: true },
        file: "FILE_DRIVE_123",
        format: "video/mp4",
        subtitles: [],
      },
    },
    covers: { COVER_ALLOWED_1: true },
    issues: [],
  });

  // Lookup pelo ID do episódio encontra o anime
  const epRes = await (await dir.respond(epId)).json();
  assert.equal(epRes.file, "FILE_DRIVE_123");

  // Allowlist de capa permite apenas capas indexadas
  const okCover = await (await dir.respond("animeCover:COVER_ALLOWED_1")).json();
  assert.equal(okCover.allowed, true);
  const badCover = await (await dir.respond("animeCover:RANDOM_EVIL_ID")).json();
  assert.equal(badCover.allowed, false);

  // Remoção limpa o anime e seus episódios
  const removed = await (
    await dir.respond("removeAnime", { folderId: "FOLDER_X_1234" })
  ).json();
  assert.equal(removed.animes.length, 0);
  const missingEp = await (await dir.respond(epId)).json();
  assert.equal(missingEp, null);
});

test("Host can advance all viewers to next anime episode inside the same room", () => {
  const host = { id: "h", state: null, sent: [], send(m) { this.sent.push(JSON.parse(m)); } };
  const guest = { id: "g", state: null, sent: [], send(m) { this.sent.push(JSON.parse(m)); } };
  const get = (p) => p.state;
  const set = (p, film) => { p.state = film; };
  set(host, filmAdmission([], get, set, "film." + crypto.randomUUID()).state);
  set(guest, filmAdmission([host], get, set, "film." + crypto.randomUUID()).state);

  const nextEpId = "635a076a864e";
  const social = filmSession([host, guest], get, set, () => {});
  assert.equal(social.update(host, { kind: "episode", value: nextEpId }), true);

  const hMsg = host.sent.at(-1);
  const gMsg = guest.sent.at(-1);
  assert.equal(hMsg.next, nextEpId);
  assert.equal(gMsg.next, nextEpId);
  assert.ok(hMsg.nextRoom);
  assert.equal(hMsg.nextRoom, gMsg.nextRoom);
  assert.equal(hMsg.host, true);
  assert.equal(gMsg.host, false);

  // Convidado não pode forçar troca de episódio
  assert.equal(social.update(guest, { kind: "episode", value: "584f150beea4" }), false);
});

test("Audio choice detects Portuguese dub and JP/ZH/KO original anime tracks", () => {
  const jpTracks = [
    { language: "por", label: "Portuguese (Brazil)", main: true },
    { language: "jpn", label: "Japanese" },
    { language: "eng", label: "English" },
  ];
  assert.equal(trackDisplayName(jpTracks[0], 0), "Português (Dublado)");
  assert.equal(trackDisplayName(jpTracks[1], 1), "Japonês (Original)");
  assert.equal(originalAnimeTrack(jpTracks).language, "jpn");
  assert.equal(chooseAudioTrack(jpTracks, "pt").language, "por");
  assert.equal(chooseAudioTrack(jpTracks, "original").language, "jpn");
  assert.equal(chooseAudioTrack(jpTracks, 2).language, "eng");

  const zhTracks = [
    { language: "pt-BR", label: "Dublado" },
    { language: "zh", label: "Mandarin" },
  ];
  assert.equal(trackDisplayName(zhTracks[1], 1), "Chinês (Original)");
  assert.equal(originalAnimeTrack(zhTracks).language, "zh");

  const koTracks = [
    { language: "pt-BR", label: "Dublado" },
    { language: "kor", label: "Korean" },
  ];
  assert.equal(trackDisplayName(koTracks[1], 1), "Coreano (Original)");
  assert.equal(originalAnimeTrack(koTracks).language, "kor");
});

test("scanAnimes detects Legendados and Dublados subfolders and orders them side by side", async () => {
  const tree = {
    ROOT_01: [
      { id: "ANIMES_DIR_01", name: "Animes", mimeType: "application/vnd.google-apps.folder" },
    ],
    ANIMES_DIR_01: [
      { id: "LEG_DIR_01", name: "Legendados", mimeType: "application/vnd.google-apps.folder" },
      { id: "DUB_DIR_01", name: "Dublados", mimeType: "application/vnd.google-apps.folder" },
    ],
    LEG_DIR_01: [
      { id: "FRIEREN_LEG_1", name: "Frieren", mimeType: "application/vnd.google-apps.folder" },
    ],
    DUB_DIR_01: [
      { id: "FRIEREN_DUB_1", name: "Frieren", mimeType: "application/vnd.google-apps.folder" },
    ],
    FRIEREN_LEG_1: [
      { id: "FILE_LEG_0001", name: "Frieren - 01.mp4", mimeType: "video/mp4", size: "1000", capabilities: { canDownload: true } },
    ],
    FRIEREN_DUB_1: [
      { id: "FILE_DUB_0001", name: "Frieren - 01.mp4", mimeType: "video/mp4", size: "1000", capabilities: { canDownload: true } },
    ],
  };
  const env = { CINECORP_READER: JSON.stringify({ folder: "ROOT_01" }) };
  const res = await scanAnimes(env, [], async (_e, id) => tree[id] || []);
  assert.equal(res.animes.length, 2);
  assert.equal(res.animes[0].title, "Frieren");
  assert.equal(res.animes[0].language, "Dublado");
  assert.equal(res.animes[1].title, "Frieren");
  assert.equal(res.animes[1].language, "Legendado");
});
