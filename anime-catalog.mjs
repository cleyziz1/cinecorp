import { parseDocument, DomUtils } from "htmlparser2";
import { provider } from "./src/anime.js";

const pathPattern = /^\/(?:anime|episodio)\/[a-z0-9_-]{1,300}\/?$/i;

function pageURL(path) {
  if (typeof path !== "string" || path.length > 1500) return null;
  if (path === "/") return provider;
  if (pathPattern.test(path))
    return provider + path.slice(1) + (path.endsWith("/") ? "" : "/");
  if (!path.startsWith("/?s=")) return null;
  const query = new URLSearchParams(path.slice(2)).get("s")?.trim();
  if (!query || query.length > 120 || query === "." || query === "..")
    return null;
  return (
    provider + "search/" + new URLSearchParams({ s: query }).toString().slice(2)
  );
}

export function parseAnime(html, url) {
  const doc = parseDocument(html);
  const tags = (name) => DomUtils.getElementsByTagName(name, doc, true);
  const text = (node) =>
    node
      ? DomUtils.textContent(node).replace(/\s+/g, " ").trim().slice(0, 240)
      : "";
  const title =
    text(tags("title")[0])
      .replace(/(?: Todos os Episodios)?(?: Online)? - Animes Online$/i, "")
      .replace(/Episodio /g, "Episódio ") || "Animes Online";
  const episode = url.startsWith(provider + "episodio/");
  const series = url.startsWith(provider + "anime/");
  const search = url.startsWith(provider + "search/");
  const links = new Map();
  const seasons = new Map();
  for (const node of tags("a")) {
    const href = node.attribs.href;
    if (
      !href?.startsWith(provider) ||
      !pathPattern.test(href.slice(provider.length - 1))
    )
      continue;
    let label = text(node);
    if (!label || href === url) continue;
    const isSeries = href.startsWith(provider + "anime/");
    if (episode) {
      if (
        !/^(?:epis[oó]dio anterior|todos os epis[oó]dios|pr[oó]ximo epis[oó]dio)$/i.test(
          label,
        )
      )
        continue;
    } else if ((series && isSeries) || (search && !isSeries)) continue;
    if (series) {
      let parent = node.parent;
      while (parent && parent.attribs?.class !== "se-c") parent = parent.parent;
      if (parent) {
        if (!seasons.has(parent)) {
          const heading = DomUtils.getElementsByTagName(
            "span",
            parent,
            true,
          ).find((el) => el.attribs.class === "title");
          seasons.set(parent, text(heading));
        }
        if (seasons.get(parent)) label = seasons.get(parent) + " · " + label;
      }
    }
    if (!links.has(href))
      links.set(href, {
        url: href,
        title: label
          .replace(/episodio/gi, (m) => m[0] + "pisódio")
          .replace(/^Proximo /i, "Próximo "),
      });
  }
  // Retorna apenas o player público. Nenhum HTML ou arquivo de vídeo passa ao cliente.
  let embed = null;
  if (episode) {
    for (const frame of tags("iframe")) {
      const src = frame.attribs.src;
      if (
        /^https:\/\/www\.blogger\.com\/video\.g\?token=[\w-]{1,2048}={0,2}$/.test(
          src,
        )
      ) {
        embed = src;
        break;
      }
    }
  }
  return { title, embed, episode, items: [...links.values()] };
}

export async function lookupAnime(path, request = fetch) {
  const url = pageURL(path);
  if (!url)
    return { status: 400, body: { error: "Endereço de anime inválido." } };
  let reason = "network";
  try {
    const r = await request(url, {
      redirect: "error",
      signal: AbortSignal.timeout(9000),
    });
    reason = r.ok ? "format" : "http-" + r.status;
    if (!r.ok || !r.headers.get("content-type")?.includes("text/html"))
      throw Error();
    reason = "body";
    const chunks = [];
    let size = 0;
    for await (const chunk of r.body) {
      size += chunk.length;
      if (size > 3000000) throw Error();
      chunks.push(chunk);
    }
    reason = "parse";
    return {
      status: 200,
      body: parseAnime(Buffer.concat(chunks).toString("utf8"), url),
    };
  } catch {
    return {
      status: 502,
      reason,
      body: {
        error:
          "O Animes Online não respondeu. Tente novamente ou abra no site.",
      },
    };
  }
}
