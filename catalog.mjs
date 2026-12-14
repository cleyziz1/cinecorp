import fs from "node:fs";
const origin = "https://cine-pomp.cz-santosf.workers.dev";
const { movies } = JSON.parse(
  await (await fetch(origin + "/drive_catalog.json")).text(),
);
const snapshot = JSON.parse(fs.readFileSync("src/films.json", "utf8"));
const films = [],
  streams = {};
fs.mkdirSync("public/art", { recursive: true });

const tasks = [];
for (const [i, m] of movies.entries()) {
  const { year, genres, overview, streamUrl, rating, runtimeMinutes } = m;
  if (!/^\/api\/(videos|gdrive)\//.test(streamUrl)) continue;
  const id = (await import("node:crypto"))
    .createHash("sha256")
    .update(streamUrl)
    .digest("hex")
    .slice(0, 12);
  streams[id] = streamUrl;
  const film = snapshot.find((x) => x.id === id) || {
    id,
    title: m.title,
    year,
    genres: genres || [],
    overview,
    rating,
    minutes: runtimeMinutes,
  };
  films.push(film);
  for (const key of ["poster", "backdrop"]) {
    if (film[key] && fs.existsSync("public" + film[key])) continue;
    let url = m[key];
    if (!url) continue;
    const file = "/art/" + id + key + ".jpg";
    film[key] = file;
    tasks.push(async () => {
      if (fs.existsSync("public" + file)) return;
      try {
        if (url.startsWith("data:image/jpeg"))
          return fs.writeFileSync(
            "public" + file,
            Buffer.from(url.split(",")[1], "base64"),
          );
        const u = new URL(url, origin);
        if (![origin, "https://image.tmdb.org"].includes(u.origin))
          throw Error();
        if (key === "backdrop")
          u.pathname = u.pathname
            .replace("/original/", i === 7 ? "/original/" : "/w1280/")
            .replace("/w1280/", i === 7 ? "/original/" : "/w1280/");
        const r = await fetch(u, { signal: AbortSignal.timeout(15000) });
        if (!r.ok || !r.headers.get("content-type")?.startsWith("image/"))
          throw Error(r.status);
        fs.writeFileSync("public" + file, Buffer.from(await r.arrayBuffer()));
      } catch (e) {
        console.log(i, key, e.message);
        film[key] = null;
      }
    });
  }
}
await Promise.all(
  Array.from({ length: 6 }, async () => {
    while (tasks.length) await tasks.shift()();
  }),
);
const missing = snapshot.filter((f) => !streams[f.id]);
if (missing.length)
  throw Error(
    "Revisar alterações de mídia antes de substituir o catálogo: " +
      missing.map((m) => m.title).join(", "),
  );
const order = new Map(snapshot.map((m, i) => [m.id, i]));
films.sort(
  (a, b) => (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity),
);
fs.writeFileSync("streams.json", JSON.stringify(streams));
fs.writeFileSync("src/films.json", JSON.stringify(films, null, 2));
