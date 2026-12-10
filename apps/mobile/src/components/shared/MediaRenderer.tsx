"use client";

import Image from "next/image";
import { VideoEmbed } from "@/components/shared/video-embed";
import { parseVideoLink } from "@/lib/video-links";

interface MediaRendererProps {
  imageUrl?: string | null;
  videoUrl?: string | null;
  alt?: string;
  className?: string;
  aspectClassName?: string;
}

/**
 * A post's media: its video when it has one (YouTube, Vimeo or an uploaded
 * file, through the site's one video player), otherwise its picture.
 */
export function MediaRenderer({
  imageUrl,
  videoUrl,
  alt = "Community media",
  className = "",
  aspectClassName = "aspect-video",
}: MediaRendererProps) {
  const video = (videoUrl || "").trim();
  const image = (imageUrl || "").trim();
  const link = video ? parseVideoLink(video) : null;

  if (link && link.kind !== "other") {
    return (
      <div className={`relative w-full overflow-hidden rounded-xl bg-slate-950 ${aspectClassName} ${className}`}>
        <VideoEmbed url={video} title={alt} poster={image || null} />
      </div>
    );
  }

  if (image) {
    return (
      <div className={`relative w-full overflow-hidden rounded-xl bg-slate-100 ${aspectClassName} ${className}`}>
        <Image src={image} alt={alt} fill sizes="(max-width: 768px) 100vw, 50vw" className="object-cover" unoptimized />
      </div>
    );
  }

  if (link) {
    // A link to some other website: never framed, offered as a link.
    return (
      <div className={`relative w-full overflow-hidden rounded-xl bg-slate-950 ${aspectClassName} ${className}`}>
        <VideoEmbed url={video} title={alt} />
      </div>
    );
  }

  return null;
}
