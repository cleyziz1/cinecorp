import { activity, observe } from "./src/activity.js";
const id = /^[a-f0-9]{12}$/;
const dayNumber = (t) => Math.floor((t - 10800000) / 86400000);
const dayKey = (t) => String(dayNumber(t));
const causes = ["audio", "video", "trava", "legenda", "falha"];
// One bounded record per day in the existing monitor. No accounts, IPs, room
// codes or precise viewing timestamps are written to the aggregate.
export function traffic(store, now = Date.now()) {
  const day = dayKey(now);
  const read = () => store.get("window") || {};
  const recent = () =>
    Object.fromEntries(
      Object.entries(read()).filter(([d]) => +d <= +day && +d > +day - 7),
    );
  function metrics() {
    const totals = new Map();
    for (const [date, rows] of Object.entries(recent())) {
      for (const [movie, row] of Object.entries(rows)) {
        const entry = totals.get(movie) || {
          movie,
          plays: 0,
          today: 0,
          starts: 0,
          ms: 0,
          problems: {},
        };
        entry.plays += row[0];
        if (date === day) entry.today = row[0];
        entry.starts += row[1];
        entry.ms += row[2];
        causes.forEach((c, i) => {
          if (row[3 + i])
            entry.problems[c] = (entry.problems[c] || 0) + row[3 + i];
        });
        totals.set(movie, entry);
      }
    }
    return [...totals.values()].sort(
      (a, b) =>
        b.plays - a.plays ||
        b.today - a.today ||
        a.movie.localeCompare(b.movie),
    );
  }
  function popular() {
    return metrics()
      .filter((m) => m.plays >= 2)
      .slice(0, 10)
      .map((m) => m.movie);
  }
  function record(movie, type, ms) {
    const data = recent();
    const rows = (data[day] ??= {});
    if (!rows[movie] && Object.keys(rows).length >= 160) return false;
    const row = (rows[movie] ??= [0, 0, 0, 0, 0, 0, 0, 0]);
    if (type === "play") {
      ++row[0];
      if (Number.isInteger(ms) && ms > 0 && ms <= 120000) {
        row[1]++;
        row[2] += ms;
      }
    } else row[3 + causes.indexOf(type)]++;
    store.put("window", data);
    return true;
  }
  function receive(previous, raw) {
    if (typeof raw !== "string" || raw.length > 256) return null;
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return null;
    }
    if (!msg || typeof msg !== "object") return null;
    if (!msg.event) {
      const current = observe(raw);
      if (!current) return null;
      const next = {
        ...previous,
        ...current,
        monitor: true,
        since: current.watch ? (previous.watch ? previous.since : now) : 0,
      };
      if (
        current.issue &&
        previous.watch &&
        current.watch &&
        (!previous.reported || now - previous.reported > 60000) &&
        (current.issue.movie !== previous.issue?.movie ||
          current.issue.type !== previous.issue?.type)
      ) {
        record(current.issue.movie, current.issue.type);
        next.reported = now;
      }
      return { next };
    }
    if (!previous.watch || typeof msg.movie !== "string" || !id.test(msg.movie))
      return { next: previous };
    if (msg.event === "failure") {
      if (!previous.failed || now - previous.failed > 60000) {
        record(msg.movie, "falha");
        return { next: { ...previous, failed: now } };
      }
      return { next: previous };
    }
    if (
      msg.event !== "qualified" ||
      !previous.since ||
      now - previous.since < 29000
    )
      return { next: previous };
    const counted = previous.day === day ? previous.counted || [] : [];
    if (counted.includes(msg.movie) || counted.length >= 24)
      return { next: previous };
    if (!record(msg.movie, "play", msg.ms)) return { next: previous };
    return {
      next: { ...previous, day, counted: [...counted, msg.movie], since: now },
      ack: msg.movie,
    };
  }
  return {
    receive,
    popular,
    summary: (rows) => ({ ...activity(rows), metrics: metrics() }),
    hello: () => JSON.stringify({ popular: popular(), day }),
  };
}
export function memoryStore() {
  const data = new Map();
  return {
    get: (key) => data.get(key),
    put: (key, value) => data.set(key, value),
  };
}
