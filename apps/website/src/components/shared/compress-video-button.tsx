"use client";

/**
 * Founders only (CEO/CTO): a small "Compress" button over an uploaded MP4. The server makes the video much lighter at the same
 * address, in the background, one at a time, and only keeps the result when it is a real saving and the full length. YouTube/Vimeo
 * links and videos that are not EduIgnite uploads show nothing.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Shrink } from "lucide-react";

import { apiClient } from "@/lib/api/client";
import { useAuth } from "@/lib/auth-context";
import { formatSize } from "@/lib/studio";
import { useToast } from "@/hooks/use-toast";

type State = { state: string; size?: number; before?: number; after?: number; note?: string };

const isUploadedMp4 = (url: string) => /\/media\/.+\.(mp4|m4v)(\?.*)?$/i.test(url || "");

export function CompressVideoButton({ url, className = "absolute right-2 top-2 z-10" }: { url?: string | null; className?: string }) {
  const { user } = useAuth() as { user?: { role?: string } | null };
  const { toast } = useToast();
  const [info, setInfo] = useState<State | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const founder = user?.role === "CEO" || user?.role === "CTO";
  const eligible = founder && isUploadedMp4(url || "");

  const read = useCallback(async () => {
    try {
      const { data } = await apiClient.get("/platform/media/compress/", { params: { url } });
      setInfo(data);
      return data as State;
    } catch {
      return null;
    }
  }, [url]);

  useEffect(() => {
    if (!eligible) return;
    void read();
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [eligible, read]);

  useEffect(() => {
    if (!eligible || !info || !["waiting", "running"].includes(info.state)) return;
    timer.current = setTimeout(() => { void read(); }, 5000);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [eligible, info, read]);

  if (!eligible || !info || info.state === "unsupported") return null;

  const start = async () => {
    try {
      const { data } = await apiClient.post("/platform/media/compress/", { url });
      setInfo({ ...info, ...data });
      toast({ title: "Making the video lighter", description: "It keeps the same address. This can take a few minutes." });
    } catch (e: any) {
      toast({ variant: "destructive", title: "Could not compress", description: e?.response?.data?.detail || "Please try again." });
    }
  };

  const working = info.state === "waiting" || info.state === "running";
  const pill = "inline-flex items-center gap-1.5 rounded-full bg-black/70 px-3 py-1.5 text-[11px] font-bold text-white shadow backdrop-blur";
  return (
    <div className={className}>
      {working ? (
        <span className={pill}><Loader2 className="h-3.5 w-3.5 animate-spin" /> Making it lighter...</span>
      ) : info.state === "done" && info.before && info.after ? (
        <span className={pill}>Lighter: {formatSize(info.before)} to {formatSize(info.after)}</span>
      ) : info.state === "skipped" ? (
        <span className={pill}>Already light</span>
      ) : (
        <button type="button" onClick={start} className={`${pill} hover:bg-black/85`} title={info.state === "failed" ? info.note : "Make this video much lighter"}>
          <Shrink className="h-3.5 w-3.5" />
          {info.state === "failed" ? "Try compressing again" : `Compress${info.size ? ` (${formatSize(info.size)})` : ""}`}
        </button>
      )}
    </div>
  );
}
