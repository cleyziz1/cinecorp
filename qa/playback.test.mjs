import test from "node:test";
import assert from "node:assert/strict";
import { filmSession } from "../film-session.js";
import { filmCorrection, prepared } from "../src/filmSync.js";
import {
  episodeAction,
  nextCopy,
  preparePacket,
} from "../src/playbackCommands.js";

function makeRoom() {
  const peers = Array.from({ length: 10 }, (_, index) => ({
    state: { memberId: String(index) },
    send(raw) {
      this.last = JSON.parse(raw);
    },
  }));
  const room = filmSession(
    peers,
    (p) => p.state,
    (p, state) => (p.state = state),
  );
  return { peers, room, host: peers[0], guest: peers[9] };
}

test("A sala aceita o avatar 21 e rejeita índices fora do catálogo", () => {
  const { room, guest } = makeRoom();
  const profile = (avatar) => ({
    kind: "profile",
    value: { name: "Lia", avatar },
  });
  assert.equal(room.update(guest, profile(21), 1000), true);
  assert.equal(room.update(guest, profile(22), 2000), false);
  assert.equal(room.update(guest, profile(-1), 3000), false);
  assert.equal(room.snapshot().members[9].avatar, 21);
});

test("Só o anfitrião encaminha todos ao mesmo episódio e sala", () => {
  const { peers, room, host, guest } = makeRoom();
  const target = "abcdef012345";
  const packet = JSON.parse(JSON.stringify({ action: episodeAction(target) }));
  assert.equal(room.update(guest, packet.action), false);
  assert.equal(room.update(host, packet.action), true);
  assert.ok(host.last.nextRoom);
  for (const peer of peers) {
    assert.equal(peer.last.next, target);
    assert.equal(peer.last.nextRoom, host.last.nextRoom);
    assert.equal(peer.last.host, peer === host);
  }
});

test("Dez participantes aguardam a confirmação da mesma cena", () => {
  const { peers, room, host, guest } = makeRoom();
  room.playback(guest, preparePacket(15), 1000);
  assert.equal(host.state.gate, undefined);
  room.playback(host, preparePacket(15), 2000);
  const first = host.last.prepare;
  assert.ok(first);
  room.playback(host, { cancelStart: true }, 2100);
  room.playback(host, preparePacket(20), 2200);
  const ack = { bufferedFor: host.last.prepare, ready: true };
  assert.notEqual(ack.bufferedFor, first);
  for (const peer of peers.slice(0, 9)) room.playback(peer, ack, 2300);
  room.playback(guest, { ...ack, bufferedFor: first }, 2400);
  assert.equal(host.last.ready, 9);
  room.playback(host, { ...ack, ready: false }, 2500);
  room.playback(guest, ack, 2600);
  assert.equal(guest.last.lead, 0);
  assert.equal(guest.last.ready, 9);
  room.playback(host, ack, 2700);
  assert.equal(host.last.lead, 500);
  assert.equal(host.last.time, 20);
  assert.equal(host.last.ready, 10);
  for (const peer of peers) assert.deepEqual(peer.last, host.last);
});

test("Após o prazo, a sala libera prontos e realinha o atrasado", () => {
  const { room, host, guest } = makeRoom();
  const sample = { filmPing: 20, sample: true };
  room.playback(host, preparePacket(30), 1000);
  const ack = { bufferedFor: host.last.prepare, ready: true };
  room.playback(host, ack, 1100);
  room.ping(guest, sample, 12999);
  assert.equal(host.last.lead, 0);
  room.ping(guest, sample, 13000);
  assert.equal(host.last.lead, 500);
  room.ping(guest, sample, 15500);
  assert.equal(guest.last.paused, false);
  assert.equal(guest.last.time, 32);
});

test("Vídeo com buffer ainda espera o áudio decodificado ou separado", () => {
  const video = {
    readyState: 4,
    currentTime: 30,
    duration: 120,
    buffered: { length: 1, start: () => 30, end: () => 33 },
    cineAudioPending: true,
  };
  assert.equal(prepared(video, 30), false);
  video.cineAudioPending = false;
  assert.equal(prepared(video, 30), true);
  video.cineAudio = { readyState: 2 };
  assert.equal(prepared(video, 30), false);
  video.cineAudio.readyState = 3;
  video.cineAudio.seeking = true;
  assert.equal(prepared(video, 30), false);
  video.cineAudio.seeking = false;
  assert.equal(prepared(video, 30), true);
});

test("Desvio grande respeita a proteção após uma busca", () => {
  const video = { readyState: 4, currentTime: 10, duration: 90 };
  const packet = { time: 11.6, paused: false };
  assert.equal(filmCorrection(video, packet, 0, 3999).seek, undefined);
  assert.equal(filmCorrection(video, packet, 0, 4000).seek, 11.6);
  video.seeking = true;
  assert.equal(filmCorrection(video, packet, 0, 9000).seek, undefined);
});

test("Se o Full HD falha, tenta a cópia principal uma única vez", () => {
  const copies = [
    { key: "1080", automatic: true },
    { key: "manual", automatic: false },
    { key: "720", automatic: true },
  ];
  const tried = new Set(["1080"]);
  assert.equal(nextCopy(copies, "1080", new Set()), copies[2]);
  assert.equal(nextCopy(copies, "1080", tried), copies[2]);
  tried.add("720");
  assert.equal(nextCopy(copies, "720", tried), undefined);
});

test("A preparação sem nenhum participante pronto expira em 30 segundos", () => {
  const { room, host, guest } = makeRoom();
  room.playback(host, preparePacket(20), 1000);
  room.ping(guest, { filmPing: 1, sample: true }, 31000);
  assert.equal(host.state.gate, null);
  assert.equal(guest.last.timedOut, true);
  assert.equal(guest.last.paused, true);
  room.playback(host, preparePacket(20), 32000);
  assert.ok(guest.last.prepare);
});
