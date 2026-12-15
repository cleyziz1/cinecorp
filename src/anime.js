import { vimeoLink } from "./otherAnime.js";
import { videoId } from "./live.js";
export const provider = "https://animesonlinecc.to/";
export function animeSource(input) {
  const text = input.trim();
  if (!text || text.length > 1500) return null;
  const vimeo = vimeoLink(text);
  if (vimeo) return vimeo;
  const id = videoId(text);
  if (id)
    return {
      title: "YouTube",
      url: "https://www.youtube.com/watch?v=" + id,
      embed:
        "https://www.youtube-nocookie.com/embed/" +
        id +
        "?autoplay=1&playsinline=1",
      video: true,
    };
  let url;
  try {
    if (/^(?:www\.)?animesonlinecc\.to(?:\/|$)/i.test(text))
      url = new URL("https://" + text);
    else if (/^https:\/\//i.test(text)) url = new URL(text);
    else {
      if (
        /^(?:[a-z][\w+.-]*:\/|javascript:|data:|file:|vbscript:|\/\/)|^[^\s]+\.[a-z]{2,}(?:\/|$)/i.test(
          text,
        ) ||
        text.length > 120
      )
        return null;
      url = new URL(provider);
      url.searchParams.set("s", text);
    }
    if (
      url.protocol !== "https:" ||
      url.port ||
      url.username ||
      url.password ||
      !["animesonlinecc.to", "www.animesonlinecc.to"].includes(url.hostname)
    )
      return null;
    url.hostname = "animesonlinecc.to";
    return {
      title: "Animes Online",
      url: url.href,
      embed: null,
      video: false,
    };
  } catch {
    return null;
  }
}
