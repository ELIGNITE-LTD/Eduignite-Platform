"use client";

import type { VideoProvider } from "../../../../start/_lib/api";
import { VideoEmbed } from "@/components/shared/video-embed";

/**
 * A lesson's video, through the site's one video player: YouTube, Vimeo and
 * self-hosted files all play the same way (and start by themselves, muted,
 * once on screen). A self-hosted lesson plays as a video file whatever its
 * address looks like.
 */
export function LessonVideo({
  provider,
  url,
  title,
}: {
  provider: VideoProvider;
  url: string;
  title: string;
}) {
  if (!url) {
    return (
      <div className="flex aspect-video w-full items-center justify-center rounded-3xl bg-slate-900/90 text-sm font-semibold text-white/50">
        No video attached to this lesson yet
      </div>
    );
  }

  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-3xl bg-black shadow-xl">
      <VideoEmbed key={url} url={url} title={title} file={provider === "self_hosted"} />
    </div>
  );
}
