export function episodeAction(value) {
  return { kind: "episode", value };
}

export function preparePacket(time) {
  return { prepare: true, time };
}

export function nextCopy(versions, source, tried) {
  return versions.find(
    (v) => v.automatic && v.key !== source && !tried.has(v.key),
  );
}
