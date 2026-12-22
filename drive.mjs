import { createRemoteJWKSet, jwtVerify } from "jose";
const issuer = "https://token.actions.githubusercontent.com";
const keys = createRemoteJWKSet(new URL(issuer + "/.well-known/jwks"));
const api = "https://www.googleapis.com/drive/v3/files";
let auth;
async function google(env, url, options = {}) {
  if (!auth || auth.until < Date.now()) {
    const { client_id, client_secret, refresh_token } = JSON.parse(
      env.CINECORP_DRIVE,
    );
    const r = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      body: new URLSearchParams({
        client_id,
        client_secret,
        refresh_token,
        grant_type: "refresh_token",
      }),
    });
    if (!r.ok) throw Error("Google OAuth");
    const data = await r.json();
    auth = { token: data.access_token, until: Date.now() + 3000000 };
  }
  const response = await fetch(url, {
    ...options,
    headers: { ...options.headers, Authorization: "Bearer " + auth.token },
  });
  if (response.status === 401) auth = null;
  if (!response.ok && response.status !== 416)
    throw Error("Drive " + response.status);
  return response;
}
const folder = (env) => JSON.parse(env.CINECORP_DRIVE).folder;
const key = (m) => m.id + "-" + m.addedAt;
async function find(env, m) {
  const params = new URLSearchParams({
    q:
      "'" +
      folder(env) +
      "' in parents and trashed=false and mimeType='video/mp4' and appProperties has { key='cinecorp' and value='" +
      key(m) +
      "' }",
    fields: "files(id,size,appProperties)",
  });
  const data = await (await google(env, api + "?" + params)).json();
  return data.files.find((f) => f.size && f.size === f.appProperties?.bytes);
}
export async function converted(env, m, asset, range) {
  const file = env.CINECORP_DRIVE && (await find(env, m));
  if (asset === "plan")
    return Response.json(
      {
        compat: !!file,
        converting: !file,
        drivePending: !env.CINECORP_DRIVE,
        status: file?.appProperties?.pt === "yes" ? "native" : "unknown",
      },
      { headers: { "cache-control": "no-store" } },
    );
  if (!file || !/^[\w-]{1,128}$/.test(file.id))
    return new Response(null, { status: 409 });
  if (range && !/^bytes=(?:\d+-\d*|-\d+)$/.test(range))
    return new Response(null, { status: 416 });
  const r = await google(env, api + "/" + file.id + "?alt=media", {
    headers: range ? { range } : {},
  });
  const h = new Headers({
    "content-type": "video/mp4",
    "cache-control": "private, no-store",
    "accept-ranges": "bytes",
  });
  for (const k of ["content-range", "content-length"])
    if (r.headers.has(k)) h.set(k, r.headers.get(k));
  return new Response(r.body, { status: r.status, headers: h });
}
export async function upload(request, env, catalog, id) {
  if (!env.CINECORP_DRIVE) return new Response(null, { status: 503 });
  const token = request.headers
    .get("authorization")
    ?.match(/^Bearer ([\w.-]+)$/)?.[1];
  const verified =
    token &&
    (await jwtVerify(token, keys, {
      issuer,
      audience: "cinecorp-avi",
      algorithms: ["RS256"],
    }).catch(() => null));
  const p = verified?.payload;
  if (
    !p ||
    p.repository_id !== "1496568965" ||
    p.repository_owner_id !== "109186690" ||
    p.ref !== "refs/heads/main" ||
    p.workflow_ref !==
      "cleyziz1/cinecorp/.github/workflows/avi.yml@refs/heads/main" ||
    !["schedule", "workflow_dispatch"].includes(p.event_name)
  )
    return new Response(null, { status: 403 });
  const data = await request.json();
  if (data?.sound)
    return catalog.sound(id, data.addedAt, data.sound, data.asset);
  if (typeof data?.convert === "boolean") {
    return catalog.classify(id, data.addedAt, data.convert);
  }
  const film = (await catalog.list()).find((m) => m.id === id && m.avi);
  const { bytes, pt, addedAt } = data;
  if (
    !film ||
    film.addedAt !== addedAt ||
    !Number.isSafeInteger(bytes) ||
    bytes <= 0 ||
    bytes > 40 * 1024 ** 3
  )
    return new Response(null, { status: 400 });
  if (await find(env, film)) return new Response(null, { status: 409 });
  const r = await google(
    env,
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable",
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-upload-content-type": "video/mp4",
        "x-upload-content-length": String(bytes),
      },
      body: JSON.stringify({
        name: film.title + " (" + film.id + ").mp4",
        mimeType: "video/mp4",
        parents: [folder(env)],
        appProperties: {
          cinecorp: key(film),
          bytes: String(bytes),
          pt: pt === true ? "yes" : "unknown",
        },
      }),
    },
  );
  return Response.json(
    { url: r.headers.get("location") },
    { headers: { "cache-control": "no-store" } },
  );
}
