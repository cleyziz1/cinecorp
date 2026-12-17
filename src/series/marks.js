// Uma marcação vale para o mesmo arquivo, reconhecido pela duração medida.
export const TOLERANCE = 2;
const INTRO = [5, 300];
const number = (n) => Number.isFinite(n) && n >= 0;
export const sameEdition = (a, b) =>
  number(a) && number(b) && a > 0 && Math.abs(a - b) <= TOLERANCE;

const validIntro = (start, end, duration) =>
  number(start) &&
  number(end) &&
  end - start >= INTRO[0] &&
  end - start <= INTRO[1] &&
  end < duration;
const validCredits = (start, duration) =>
  number(start) && start >= duration / 2 && start <= duration - 3;

const problems = {
  order: "Marque primeiro o início da abertura.",
  intro: "A abertura precisa durar de 5 segundos a 5 minutos.",
  credits: "Os créditos precisam começar na segunda metade do episódio.",
  time: "Dê play no episódio antes de marcar.",
};
// Retorna uma mensagem quando o ponto não é aceito. Nada é gravado nesse caso.
export function setMark(store, id, field, position, duration) {
  if (!number(position) || !number(duration) || !duration) return problems.time;
  const saved = store.get().marks[id];
  const mark = {
    ...(saved && sameEdition(saved.duration, duration) ? saved : {}),
    duration,
  };
  const at = Math.round(position * 10) / 10;
  if (field === "introStart") {
    mark.introStart = at;
    if (!validIntro(at, mark.introEnd, duration)) delete mark.introEnd;
  } else if (field === "introEnd") {
    if (!number(mark.introStart)) return problems.order;
    if (!validIntro(mark.introStart, at, duration)) return problems.intro;
    mark.introEnd = at;
  } else {
    if (!validCredits(at, duration)) return problems.credits;
    mark.credits = at;
  }
  store.update((d) => {
    d.marks[id] = mark;
  });
  return "";
}
export const clearMarks = (store, id) =>
  store.update((d) => {
    delete d.marks[id];
  });

// A marcação manual sempre prevalece, campo a campo.
export function resolveMarks(manual, automatic, duration) {
  const result = { intro: null, credits: null };
  if (!number(duration) || !duration) return result;
  if (manual && sameEdition(manual.duration, duration)) {
    if (validIntro(manual.introStart, manual.introEnd, duration))
      result.intro = {
        start: manual.introStart,
        end: manual.introEnd,
        source: "manual",
      };
    if (validCredits(manual.credits, duration))
      result.credits = {
        start: manual.credits,
        end: duration,
        source: "manual",
      };
  }
  if (automatic && sameEdition(automatic.duration, duration)) {
    const { intro, credits, source } = automatic;
    if (
      !result.intro &&
      intro &&
      intro.start <= duration / 2 &&
      validIntro(intro.start, intro.end, duration)
    )
      result.intro = { start: intro.start, end: intro.end, source };
    if (
      !result.credits &&
      credits &&
      validCredits(credits.start, duration) &&
      credits.end > credits.start &&
      credits.end <= duration + TOLERANCE
    )
      result.credits = {
        start: credits.start,
        end: Math.min(credits.end, duration),
        source,
      };
  }
  return result;
}
// O último segundo do trecho não oferece o atalho.
export function activeMark(marks, position) {
  for (const type of ["intro", "credits"]) {
    const m = marks[type];
    if (m && position >= m.start && position < m.end - 1) return { type, ...m };
  }
  return null;
}
