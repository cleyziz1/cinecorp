import { lookupAnime } from "../anime-catalog.mjs";
export default async function handler(req, res) {
  if (req.method !== "GET") return res.status(405).end();
  const { status, body } = await lookupAnime(req.query.path);
  if (status === 200)
    res.setHeader("Cache-Control", "public, max-age=60, s-maxage=300");
  return res.status(status).json(body);
}
