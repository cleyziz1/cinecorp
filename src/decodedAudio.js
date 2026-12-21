import { Input, UrlSource, ALL_FORMATS, AudioBufferSink } from "mediabunny";
import {
  portugueseTrack,
  chooseAudioTrack,
  trackDisplayName,
} from "./audioChoice.js";
let decoder;
const dolby = (c) => c === "ac3" || c === "eac3";

export function loadDolby() {
  decoder ??= import("@mediabunny/ac3")
    .then((m) => m.registerAc3Decoder())
    .catch((error) => {
      decoder = undefined;
      throw error;
    });
  return decoder;
}

// A fila curta absorve ajustes de velocidade da sala sem reiniciar o decoder.
// Relê o relógio DEPOIS de baixar cada bloco, inclusive o primeiro após seek.
export async function scheduleDecoded(
  video,
  context,
  gain,
  nodes,
  frames,
  position,
  active,
  onFrame,
) {
  let anchor,
    mediaTime,
    speed,
    tail = 0;
  for await (const { buffer, timestamp } of frames) {
    if (!active()) return;
    while (timestamp > position() + 0.55) {
      await new Promise((resolve) => setTimeout(resolve, 70));
      if (!active()) return;
    }
    const pos = position();
    if (timestamp + buffer.duration <= pos) continue;
    const now = context.currentTime;
    const rate = video.playbackRate || 1;
    if (
      speed !== rate ||
      Math.abs((now - anchor) * speed + mediaTime - pos) > 0.08
    ) {
      speed = rate;
      anchor = now + 0.025;
      mediaTime = pos;
    }
    const when = anchor + (timestamp - mediaTime) / speed;
    const start = Math.max(now, when, tail);
    const offset = Math.max(0, (start - when) * speed);
    if (offset >= buffer.duration) continue;
    const node = context.createBufferSource();
    node.buffer = buffer;
    node.playbackRate.value = speed;
    node.connect(gain);
    nodes.add(node);
    node.onended = () => {
      nodes.delete(node);
      node.disconnect();
    };
    node.start(start, offset);
    tail = start + (buffer.duration - offset) / speed;
    onFrame();
  }
}

// When the browser cannot switch tracks, decode only the selected audio locally.
// Keep a short scheduling window and cancel queued sound on seek, pause or teardown.
export function localAudio(
  video,
  url,
  report,
  known,
  { preferred = "pt", onTracks } = {},
) {
  const controller = new AbortController(),
    signal = controller.signal;
  const on = (event, fn) => video.addEventListener(event, fn, { signal });
  const input = new Input({
    formats: ALL_FORMATS,
    source: new UrlSource(url, {
      parallelism: 1,
      maxCacheSize: 8 * 1024 ** 2,
      getRetryDelay: () => null,
    }),
  });
  let context,
    gain,
    sink,
    epoch = 0,
    delay = 0,
    playing = false,
    selectedLabel = "",
    owned = false,
    userMuted = video.muted,
    timer,
    prepared;
  video.cineAudioPending = true;
  const startup = setTimeout(fail, 18000);
  const nodes = new Set();
  function clear() {
    epoch++;
    prepared?.iterator.return().catch(() => {});
    prepared = undefined;
    clearTimeout(timer);
    for (const node of nodes) {
      node.onended = null;
      node.stop();
      node.disconnect();
    }
    nodes.clear();
  }
  function stop() {
    if (signal.aborted) return;
    controller.abort();
    clearTimeout(startup);
    clear();
    input.dispose();
    context?.close().catch(() => {});
    if (owned) video.muted = userMuted;
    delete video.cineAudioPending;
    delete video.cineDecoded;
    delete video.cineGain;
    video.dispatchEvent(new Event("cine-audio-routing"));
  }
  function fail() {
    if (signal.aborted) return;
    const wasActive = owned;
    stop();
    if (wasActive || known)
      report(
        "Não foi possível ativar a faixa preferida. Usando o áudio do vídeo.",
      );
  }
  function volume() {
    if (!owned) userMuted = video.muted;
    if (gain) gain.gain.value = userMuted ? 0 : video.volume;
  }
  // A primeira amostra é buscada em paralelo ao vídeo e só toca após playing.
  function prime() {
    playing = false;
    clear();
    if (!sink || video.paused || signal.aborted) return;
    const at = video.currentTime - delay;
    const iterator = sink.buffers(Math.max(0, at));
    const first = iterator.next();
    first.catch(() => {});
    prepared = { iterator, first, at };
  }
  function start() {
    if (!sink) return;
    if (video.paused || video.seeking || !playing || signal.aborted) return;
    const ready =
      prepared && Math.abs(prepared.at - (video.currentTime - delay)) < 0.3
        ? prepared
        : null;
    if (ready) prepared = undefined;
    clear();
    const seq = epoch;
    timer = setTimeout(() => {
      if (seq === epoch) fail();
    }, 16000);
    pump(seq, ready).catch(() => {
      if (seq === epoch) fail();
    });
  }
  async function* audioFrames(ready, position) {
    if (!ready) {
      yield* sink.buffers(Math.max(0, position));
      return;
    }
    try {
      const first = await ready.first;
      if (!first.done) yield first.value;
      yield* ready.iterator;
    } finally {
      await ready.iterator.return();
    }
  }
  async function pump(seq, ready) {
    if (context.state !== "running") await context.resume();
    if (seq !== epoch) {
      await ready?.iterator.return();
      return;
    }
    let started = false;
    const position = () => video.currentTime - delay;
    await scheduleDecoded(
      video,
      context,
      gain,
      nodes,
      audioFrames(ready, position()),
      position,
      () => seq === epoch,
      () => {
        if (!started) {
          started = true;
          owned = true;
          video.muted = true;
          video.cineDecoded = true;
          report(selectedLabel);
        }
        clearTimeout(timer);
        timer = setTimeout(() => {
          if (seq === epoch && !video.ended) fail();
        }, 9500);
      },
    );
    if (
      seq === epoch &&
      !started &&
      !video.ended &&
      video.currentTime < video.duration - 1
    )
      fail();
  }
  on("playing", () => {
    playing = true;
    start();
  });
  on("seeking", prime);
  for (const event of ["pause", "waiting", "ended"])
    on(event, () => {
      if (event === "waiting" && prepared) return;
      playing = false;
      clear();
    });
  on("volumechange", volume);
  on("cine-delay", (e) => {
    if (Number.isFinite(e.detail)) {
      delay = Math.max(-3, Math.min(3, e.detail));
      start();
    }
  });
  async function setup() {
    const tracks = await input.getAudioTracks();
    const options = await Promise.all(
      tracks.map(async (track) => {
        const disposition = await track.getDisposition();
        return {
          track,
          language: await track.getLanguageCode(),
          label: await track.getName(),
          codec: await track.getCodec(),
          main: disposition.default,
          commentary: disposition.commentary,
          description: disposition.visuallyImpaired,
        };
      }),
    );
    if (signal.aborted) return;
    const isExplicit =
      typeof preferred === "number" || preferred === "original";
    const target = isExplicit
      ? chooseAudioTrack(options, preferred)
      : portugueseTrack(options);
    const choice = target || options[0];
    const selectedIndex = Math.max(0, options.indexOf(choice));
    selectedLabel = choice ? trackDisplayName(choice, selectedIndex) : "";
    onTracks?.(
      options.map((t, i) => ({
        index: i,
        name: trackDisplayName(t, i),
        language: t.language || "",
        codec: t.codec || "",
      })),
      selectedIndex,
    );
    if (
      !choice ||
      (!isExplicit &&
        !dolby(choice.codec) &&
        (!target ||
          options.length === 1 ||
          (choice === options[0] && choice.main)))
    ) {
      if (choice) report(trackDisplayName(choice, selectedIndex));
      stop();
      return;
    }
    if (
      isExplicit &&
      !dolby(choice.codec) &&
      (options.length === 1 || (choice === options[0] && choice.main))
    ) {
      report(trackDisplayName(choice, selectedIndex));
      stop();
      return;
    }

    if (dolby(choice.codec)) await loadDolby();
    if (signal.aborted) return;
    clearTimeout(startup);
    sink = new AudioBufferSink(choice.track);
    context = new AudioContext();
    gain = context.createGain();
    gain.connect(context.destination);
    volume();
    delete video.cineAudioPending;
    video.cineGain = gain;
    video.dispatchEvent(new Event("cine-audio-routing"));
    playing = !video.paused && !video.seeking && video.readyState >= 3;
    start();
  }
  setup().catch(fail);
  return stop;
}
