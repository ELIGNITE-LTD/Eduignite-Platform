/**
 * Reading video links pasted by staff: YouTube (every link shape people copy:
 * watch, youtu.be, shorts, live, embed, mobile and music sub-domains, with or
 * without a start time), Vimeo (public and unlisted), and video files.
 *
 * Shared by the one video player the site uses (`components/public/video-embed`),
 * so a link that plays in one place plays everywhere.
 */

export type VideoLink =
  | { kind: "youtube"; id: string; start: number; url: string }
  | { kind: "vimeo"; id: string; hash: string | null; start: number; url: string }
  | { kind: "file"; url: string }
  | { kind: "other"; url: string };

const YOUTUBE_ID = /^[\w-]{6,20}$/;

/** "90", "90s", "1m30s", "1h2m3s" -> seconds. Anything else -> 0. */
function toSeconds(raw: string | null): number {
  if (!raw) return 0;
  const value = raw.trim();
  if (/^\d+$/.test(value)) return Number(value);
  const match = value.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
  if (!match || !match[0]) return 0;
  return Number(match[1] || 0) * 3600 + Number(match[2] || 0) * 60 + Number(match[3] || 0);
}

export function isVideoFile(url: string): boolean {
  return /\.(mp4|m4v|webm|ogg|ogv|mov)(\?.*)?(#.*)?$/i.test(url) || url.startsWith("data:video/") || url.startsWith("blob:");
}

export function parseVideoLink(raw: string | null | undefined): VideoLink | null {
  const url = (raw || "").trim();
  if (!url) return null;
  if (isVideoFile(url)) return { kind: "file", url };

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    // A relative path to an uploaded file without an extension we know.
    return url.startsWith("/") ? { kind: "file", url } : null;
  }

  const host = parsed.hostname.toLowerCase().replace(/^(www|m|music)\./, "");
  const parts = parsed.pathname.split("/").filter(Boolean);
  const hashTime = parsed.hash.startsWith("#t=") ? parsed.hash.slice(3) : null;
  const start = toSeconds(parsed.searchParams.get("t") || parsed.searchParams.get("start") || hashTime);

  if (host === "youtu.be") {
    const id = parts[0];
    return id && YOUTUBE_ID.test(id) ? { kind: "youtube", id, start, url } : { kind: "other", url };
  }
  if (host === "youtube.com" || host === "youtube-nocookie.com") {
    const fromQuery = parsed.searchParams.get("v");
    if (fromQuery && YOUTUBE_ID.test(fromQuery)) return { kind: "youtube", id: fromQuery, start, url };
    const [kind, id] = parts;
    if ((kind === "embed" || kind === "shorts" || kind === "live" || kind === "v") && id && YOUTUBE_ID.test(id)) {
      return { kind: "youtube", id, start, url };
    }
    return { kind: "other", url };
  }
  if (host === "vimeo.com" || host === "player.vimeo.com") {
    const index = parts.findIndex((part) => /^\d+$/.test(part));
    if (index >= 0) {
      const next = parts[index + 1];
      const hash = parsed.searchParams.get("h") || (next && /^[a-f0-9]{6,}$/i.test(next) ? next : null);
      return { kind: "vimeo", id: parts[index], hash, start, url };
    }
    return { kind: "other", url };
  }
  return { kind: "other", url };
}

/** True when the link is something the player can show (not just a link out). */
export function isPlayableVideo(raw: string | null | undefined): boolean {
  const link = parseVideoLink(raw);
  return Boolean(link && link.kind !== "other");
}

/** A still image for the link, shown before the player loads. */
export function videoThumbnail(link: VideoLink | null): string | null {
  if (link?.kind === "youtube") return `https://i.ytimg.com/vi/${link.id}/hqdefault.jpg`;
  return null;
}

/**
 * The address the player frame loads. YouTube's privacy-enhanced domain and
 * Vimeo's do-not-track mode. `enablejsapi` / `api` let the page pause and
 * resume the video as it scrolls out of and back into view.
 */
export function embedSrc(link: VideoLink, opts: { autoplay: boolean; muted: boolean; origin?: string }): string | null {
  if (link.kind === "youtube") {
    const params = new URLSearchParams({
      enablejsapi: "1",
      playsinline: "1",
      rel: "0",
      modestbranding: "1",
      autoplay: opts.autoplay ? "1" : "0",
      mute: opts.muted ? "1" : "0",
    });
    if (link.start) params.set("start", String(link.start));
    if (opts.origin) params.set("origin", opts.origin);
    return `https://www.youtube-nocookie.com/embed/${link.id}?${params.toString()}`;
  }
  if (link.kind === "vimeo") {
    const params = new URLSearchParams({
      dnt: "1",
      api: "1",
      playsinline: "1",
      autoplay: opts.autoplay ? "1" : "0",
      muted: opts.muted ? "1" : "0",
    });
    if (link.hash) params.set("h", link.hash);
    const time = link.start ? `#t=${link.start}s` : "";
    return `https://player.vimeo.com/video/${link.id}?${params.toString()}${time}`;
  }
  return null;
}
