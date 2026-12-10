"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { Play, Volume2 } from "lucide-react";
import { CompressVideoButton } from "@/components/shared/compress-video-button";
import { embedSrc, parseVideoLink, videoThumbnail, type VideoLink } from "@/lib/video-links";

/**
 * The one video player of the site: YouTube, Vimeo and uploaded video files.
 *
 * The real YouTube or Vimeo player loads as the video comes near the screen
 * (never a separate "click to load" button), and once at least 60% of it is on
 * screen it starts playing by itself - muted, because browsers only let a page
 * start a video on its own when it has no sound. "Tap for sound" turns the
 * sound on. Scrolled away, it pauses; back on screen, it carries on. Only one
 * video plays at a time: the one most on screen. A video the visitor paused
 * stays paused.
 *
 * With data saver on, the player still shows but waits for the visitor to
 * press play.
 *
 * YouTube plays from its privacy-enhanced domain and Vimeo in do-not-track
 * mode. Links to any other website are never framed: they open as a link.
 *
 * The player fills its parent: give the parent a size (usually `aspect-video`).
 */
export function VideoEmbed({
  url,
  title,
  className = "",
  fit = "contain",
  poster,
  file = false,
}: {
  url: string;
  title: string;
  className?: string;
  /** How an uploaded video file fills the frame. */
  fit?: "contain" | "cover";
  /** A picture to show before an uploaded video file plays. */
  poster?: string | null;
  /** The link is known to be a video file, whatever its address looks like. */
  file?: boolean;
}) {
  const link = useMemo<VideoLink | null>(
    () => (file && url?.trim() ? { kind: "file", url: url.trim() } : parseVideoLink(url)),
    [url, file],
  );
  const label = title || "video";

  if (!link) return null;

  if (link.kind === "other") {
    return (
      <div className={`flex h-full w-full items-center justify-center bg-slate-900 p-6 text-center ${className}`}>
        <a
          href={link.url}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-xl bg-white px-5 py-3 text-sm font-bold text-[#12314d]"
        >
          Watch “{label}” on its website
        </a>
      </div>
    );
  }

  if (link.kind === "file") {
    return <FilePlayer key={link.url} url={link.url} title={label} className={className} fit={fit} poster={poster} />;
  }

  return <FramePlayer key={link.url} link={link} title={label} className={className} />;
}

/* ------------------------------------------------------------ coordination */

type Registered = {
  /** How much of the player is on screen, 0..1 (of the part that can fit on screen). */
  visible: number;
  /** Distance from the top of the screen, to prefer the upper one of two. */
  top: number;
  /** Whether this player may start on its own now. */
  canStart: () => boolean;
  /** Paused by the visitor (or finished): keep the turn but do not resume. */
  held: () => boolean;
  play: () => void;
  pause: () => void;
};

const PLAY_AT = 0.6;
const players = new Map<string, Registered>();
let current: string | null = null;

/** Give the turn to the player most on screen; pause the one that had it. */
function elect() {
  const had = current ? players.get(current) : undefined;
  let next: Registered | undefined;
  let nextId: string | null = null;
  // Keep the turn with the playing video while it is still well on screen, so
  // two videos side by side do not keep swapping.
  if (had && had.canStart() && had.visible >= PLAY_AT) {
    next = had;
    nextId = current;
  } else {
    players.forEach((p, id) => {
      if (!p.canStart() || p.visible < PLAY_AT) return;
      if (
        !next ||
        p.visible > next.visible + 0.05 ||
        (Math.abs(p.visible - next.visible) <= 0.05 && p.top < next.top)
      ) {
        next = p;
        nextId = id;
      }
    });
  }
  if (had && had !== next) had.pause();
  current = nextId;
  if (next && next !== had && !next.held()) next.play();
}

/** The visitor started this player: it gets the turn. */
function claim(id: string) {
  if (current === id) return;
  const had = current ? players.get(current) : undefined;
  current = id;
  had?.pause();
}

function autoplayAllowed(): boolean {
  if (typeof window === "undefined") return false;
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return !connection?.saveData;
}

/**
 * Registers a player with the coordinator and keeps its on-screen share up to
 * date. Returns the element ref to put on the player's box.
 */
function useTurn(id: string, handlers: Omit<Registered, "visible" | "top">) {
  const box = useRef<HTMLDivElement | null>(null);
  const latest = useRef(handlers);
  latest.current = handlers;

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const entry: Registered = {
      visible: 0,
      top: 0,
      canStart: () => latest.current.canStart(),
      held: () => latest.current.held(),
      play: () => latest.current.play(),
      pause: () => latest.current.pause(),
    };
    players.set(id, entry);
    if (typeof IntersectionObserver === "undefined") return () => void players.delete(id);
    const observer = new IntersectionObserver(
      (records) => {
        for (const record of records) {
          const screen = record.rootBounds?.height || window.innerHeight;
          const fits = Math.min(record.boundingClientRect.height, screen) || 1;
          entry.visible = record.isIntersecting ? Math.min(1, record.intersectionRect.height / fits) : 0;
          entry.top = record.boundingClientRect.top;
        }
        elect();
      },
      { threshold: [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1] },
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      players.delete(id);
      if (current === id) {
        current = null;
        elect();
      }
    };
  }, [id]);

  return box;
}

/* ---------------------------------------------------- YouTube and Vimeo */

const ORIGINS = { youtube: "https://www.youtube-nocookie.com", vimeo: "https://player.vimeo.com" } as const;

function FramePlayer({
  link,
  title,
  className,
}: {
  link: Extract<VideoLink, { kind: "youtube" | "vimeo" }>;
  title: string;
  className: string;
}) {
  const id = useId();
  const frame = useRef<HTMLIFrameElement | null>(null);
  // null until the video comes near the screen; the video's picture shows until the player has loaded.
  const [src, setSrc] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [muted, setMuted] = useState(true);
  const [playing, setPlaying] = useState(false);
  const started = useRef(false); // the visitor pressed play at least once
  const held = useRef(false); // the visitor paused it, or it finished
  const want = useRef<"play" | "pause">("pause");
  const wantSound = useRef(false); // the visitor pressed our play button: start with sound
  const ready = useRef(false);
  const thumbnail = videoThumbnail(link);
  const provider = link.kind === "youtube" ? "YouTube" : "Vimeo";

  const send = useCallback(
    (message: Record<string, unknown>) => {
      frame.current?.contentWindow?.postMessage(JSON.stringify(message), ORIGINS[link.kind]);
    },
    [link.kind],
  );

  const command = useCallback(
    (what: "play" | "pause") => {
      want.current = what;
      if (!ready.current) return; // applied once the player says it is ready
      if (link.kind === "youtube") send({ event: "command", func: what === "play" ? "playVideo" : "pauseVideo", args: [] });
      else send({ method: what });
    },
    [link.kind, send],
  );

  /** Puts the real player in the page (once). Later calls keep the first address. */
  const mount = useCallback(
    (autoplay: boolean, withSound: boolean) => {
      setSrc((prev) => prev ?? embedSrc(link, { autoplay, muted: !withSound, origin: window.location.origin }));
    },
    [link],
  );

  const box = useTurn(id, {
    canStart: () => started.current || autoplayAllowed(),
    held: () => held.current,
    play: () => {
      if (src === null) {
        want.current = "play";
        mount(true, false);
      } else command("play");
    },
    pause: () => command("pause"),
  });

  // Load the real player before the video reaches the screen, so visitors see
  // the player itself rather than a button to load it.
  useEffect(() => {
    const el = box.current;
    if (!el || src) return;
    if (typeof IntersectionObserver === "undefined") {
      mount(false, false);
      return;
    }
    const observer = new IntersectionObserver(
      (records) => {
        if (records.some((record) => record.isIntersecting)) {
          observer.disconnect();
          mount(false, false);
        }
      },
      { rootMargin: "600px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [box, src, mount]);

  // Listen to the player, to know when it is ready and when the visitor
  // plays, pauses or turns the sound on inside it.
  useEffect(() => {
    if (!src) return;
    const onMessage = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow) return;
      let data: any = event.data;
      if (typeof data === "string") {
        try {
          data = JSON.parse(data);
        } catch {
          return;
        }
      }
      if (!data || typeof data !== "object") return;

      if (!ready.current) {
        const isReady = link.kind === "youtube" ? true : data.event === "ready";
        if (isReady) {
          ready.current = true;
          if (link.kind === "vimeo") {
            for (const name of ["play", "pause", "ended", "volumechange"]) send({ method: "addEventListener", value: name });
          }
          // Catch up with what was asked while it loaded.
          command(want.current);
          if (want.current === "play" && wantSound.current) soundOnRef.current();
        }
      }

      let state: "playing" | "paused" | "ended" | null = null;
      if (link.kind === "youtube") {
        const code = data.event === "onStateChange" ? data.info : data.event === "infoDelivery" ? data.info?.playerState : undefined;
        if (code === 1) state = "playing";
        else if (code === 2) state = "paused";
        else if (code === 0) state = "ended";
        if (data.event === "infoDelivery" && typeof data.info?.muted === "boolean") setMuted(data.info.muted);
      } else {
        if (data.event === "play") state = "playing";
        else if (data.event === "pause") state = "paused";
        else if (data.event === "ended") state = "ended";
        else if (data.event === "volumechange" && typeof data.data?.volume === "number") setMuted(data.data.volume === 0);
      }
      if (!state) return;

      setPlaying(state === "playing");
      if (state === "playing") {
        held.current = false;
        if (want.current !== "play") {
          // Started from the player's own controls.
          want.current = "play";
          started.current = true;
          claim(id);
        }
      } else if (state === "paused" && want.current === "play") {
        held.current = true; // paused from the player's own controls
        want.current = "pause";
      } else if (state === "ended") {
        held.current = true;
        want.current = "pause";
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [src, id, link.kind, send, command]);

  // YouTube only talks to a page that says it is listening; say it until it answers.
  useEffect(() => {
    if (!src || !loaded || link.kind !== "youtube") return;
    let tries = 0;
    const timer = window.setInterval(() => {
      if (ready.current || tries++ > 40) return window.clearInterval(timer);
      send({ event: "listening", id, channel: "widget" });
    }, 250);
    send({ event: "listening", id, channel: "widget" });
    return () => window.clearInterval(timer);
  }, [src, loaded, link.kind, id, send]);

  const soundOn = () => {
    setMuted(false);
    if (link.kind === "youtube") {
      send({ event: "command", func: "unMute", args: [] });
      send({ event: "command", func: "setVolume", args: [100] });
    } else {
      send({ method: "setVolume", value: 1 });
    }
  };
  const soundOnRef = useRef(soundOn);
  soundOnRef.current = soundOn;

  // Our play button only shows while the player is still loading.
  const start = () => {
    started.current = true;
    held.current = false;
    wantSound.current = true;
    claim(id);
    want.current = "play";
    if (src === null) mount(true, true);
    else command("play");
  };

  return (
    <div ref={box} className={`relative h-full w-full overflow-hidden bg-black ${className}`}>
      {src ? (
        <iframe
          ref={frame}
          src={src}
          title={title}
          onLoad={() => setLoaded(true)}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          className="absolute inset-0 h-full w-full border-0"
        />
      ) : null}

      {/* The video's own picture until the player has loaded. */}
      {!loaded ? (
        <button
          type="button"
          onClick={start}
          aria-label={`Play video: ${title}`}
          className="group absolute inset-0 flex h-full w-full items-center justify-center overflow-hidden bg-gradient-to-br from-[#12314d] to-[#264D73] text-white"
        >
          {thumbnail ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={thumbnail} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]" />
          ) : null}
          <span className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-black/20" aria-hidden />
          <span
            className={`relative flex h-16 w-16 items-center justify-center rounded-full bg-white/95 text-[#12314d] shadow-2xl ring-8 ring-white/20 transition-transform duration-300 group-hover:scale-110 sm:h-20 sm:w-20 ${src ? "animate-pulse" : ""}`}
            aria-hidden
          >
            <Play className="ml-1 h-7 w-7 fill-current sm:h-8 sm:w-8" />
          </span>
          <span className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 p-4 text-left">
            <span className="line-clamp-2 text-sm font-bold leading-snug drop-shadow sm:text-base">{title}</span>
            <span className="shrink-0 rounded-full bg-black/55 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider">{provider}</span>
          </span>
        </button>
      ) : null}

      {loaded && muted && playing ? (
        <button
          type="button"
          onClick={soundOn}
          className="absolute left-2 top-2 z-10 inline-flex items-center gap-1.5 rounded-full bg-black/70 px-3 py-1.5 text-[11px] font-bold text-white shadow-lg transition-colors hover:bg-black/85 sm:bottom-14 sm:left-3 sm:top-auto sm:gap-2 sm:px-3.5 sm:py-2 sm:text-xs"
        >
          <Volume2 className="h-4 w-4" aria-hidden />
          Tap for sound
        </button>
      ) : null}
    </div>
  );
}

/* ---------------------------------------------------------- video files */

function FilePlayer({
  url,
  title,
  className,
  fit,
  poster,
}: {
  url: string;
  title: string;
  className: string;
  fit: "contain" | "cover";
  poster?: string | null;
}) {
  const id = useId();
  const video = useRef<HTMLVideoElement | null>(null);
  const started = useRef(false);
  const held = useRef(false);
  const ours = useRef<"play" | "pause" | null>(null); // the change we asked for

  const box = useTurn(id, {
    canStart: () => started.current || autoplayAllowed(),
    held: () => held.current,
    play: () => {
      const el = video.current;
      if (!el) return;
      // Browsers only start silent videos on their own. Muted once: if the
      // visitor turns the sound on, it stays on when the video resumes.
      if (!started.current && !el.dataset.autoMuted) {
        el.muted = true;
        el.dataset.autoMuted = "1";
      }
      ours.current = "play";
      el.play().catch(() => {
        ours.current = null;
      });
    },
    pause: () => {
      const el = video.current;
      if (!el || el.paused) return;
      ours.current = "pause";
      el.pause();
    },
  });

  return (
    <div ref={box} className={`relative h-full w-full bg-black ${className}`}>
      <video
        ref={video}
        src={url}
        title={title}
        aria-label={title}
        controls
        playsInline
        preload="metadata"
        poster={poster || undefined}
        className={`h-full w-full ${fit === "cover" ? "object-cover" : "object-contain"}`}
        onPlay={() => {
          held.current = false;
          if (ours.current === "play") {
            ours.current = null;
            return;
          }
          started.current = true; // the visitor pressed play
          claim(id);
        }}
        onPause={() => {
          if (ours.current === "pause") {
            ours.current = null;
            return;
          }
          held.current = true; // the visitor pressed pause
        }}
        onEnded={() => {
          held.current = true;
        }}
      />
      <CompressVideoButton url={url} />
    </div>
  );
}
