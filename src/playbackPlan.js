import { mediaOrigin } from "./settings.js";

// A prévia, a ficha e o player podem compartilhar a mesma consulta. Nenhum byte
// do vídeo ou do áudio é armazenado aqui. Falhas e conversões ficam fora do cache.
export function planCache(get, now = Date.now) {
  const entries = new Map();
  return function read(id) {
    if (!/^[a-f0-9]{12}$/.test(id))
      return Promise.reject(Error("Filme inválido"));
    const cached = entries.get(id);
    if (cached && cached.until > now()) return cached.promise;
    const entry = { until: now() + 16000 };
    const discard = () => {
      if (entries.get(id) === entry) entries.delete(id);
    };
    entry.promise = Promise.resolve()
      .then(() => get(id))
      .then((plan) => {
        if (!plan || typeof plan !== "object" || Array.isArray(plan))
          throw Error("Plano inválido");
        if (
          plan.audio &&
          !["audio-pt.m4a", "audio_0.m4a", "index.m3u8"].includes(plan.audio)
        )
          throw Error("Faixa inválida");
        if (
          plan.converting ||
          plan.videoPending ||
          plan.drivePending ||
          plan.retry
        )
          discard();
        else if (!["prepared", "native", "absent"].includes(plan.status))
          entry.until = now() + 30000;
        else entry.until = now() + 120000;
        return plan;
      })
      .catch((error) => {
        discard();
        throw error;
      });
    if (entries.size >= 96) entries.delete(entries.keys().next().value);
    entries.set(id, entry);
    return entry.promise;
  };
}
export const getPlan = planCache(async (id) => {
  const path = "/api/play/" + id + "/plan",
    origin = mediaOrigin(location.origin);
  const signal = AbortSignal.timeout(4500);
  let response;
  try {
    response = await fetch(origin + path, { signal });
  } catch (error) {
    if (signal.aborted || origin === location.origin) throw error;
    response = await fetch(path, { signal });
  }
  if (!response.ok) throw Error("Formato indisponível");
  return response.json();
});
export function preparePlan(movie) {
  if (movie.avi || navigator.connection?.saveData || document.hidden) return;
  getPlan(movie.id).catch(() => {});
}
