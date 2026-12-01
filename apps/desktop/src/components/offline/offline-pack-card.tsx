/**
 * Settings card for the offline pack: what this device holds for the day the connection goes, and how it may be kept fresh.
 * Plain words, three choices, one honest line about what is saved.
 */
"use client";

import { CloudDownload, HardDrive } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { apiClient } from "@/lib/api/client";
import { getPackMode, keepDataOnDevice, packStatus, refreshOfflinePack, setPackMode, type PackMode, type PackStatus } from "@/lib/offline-pack";
import { cn } from "@/lib/utils";

const CHOICES: Array<{ mode: PackMode; label: string; hint: string }> = [
  { mode: "wifi", label: "Wi-Fi only", hint: "Keeps your work up to date in the background, never on mobile data." },
  { mode: "always", label: "Always", hint: "Also uses mobile data. Best if you often lose signal and data is not a concern." },
  { mode: "off", label: "Off", hint: "Only what you open is saved. It is not refreshed in the background." },
];

function ago(ms: number | null): string {
  if (!ms) return "not yet";
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
}

export function OfflinePackCard() {
  const [mode, setMode] = useState<PackMode>("wifi");
  const [status, setStatus] = useState<PackStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [kept, setKept] = useState<boolean | null>(null);

  const load = useCallback(async () => setStatus(await packStatus()), []);
  useEffect(() => {
    setMode(getPackMode());
    void load();
    void keepDataOnDevice().then(setKept);
  }, [load]);

  const choose = (m: PackMode) => { setPackMode(m); setMode(m); void load(); };
  const refresh = async () => { setBusy(true); try { await refreshOfflinePack(apiClient, true); } finally { setBusy(false); void load(); } };

  return (
    <section className="rounded-2xl border bg-white p-5 shadow-sm" aria-labelledby="offline-pack-title">
      <h2 id="offline-pack-title" className="flex items-center gap-2 text-sm font-black text-primary">
        <HardDrive className="h-4 w-4" /> Working without a connection
      </h2>
      <p className="mt-1 text-xs text-muted-foreground">
        EduIgnite keeps a copy of the screens you use on this device, so you can keep working when the signal drops. What you record
        offline is saved here and sent automatically when you are back online.
      </p>
      <div className="mt-4 grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Keep my work up to date">
        {CHOICES.map((c) => (
          <button
            key={c.mode}
            type="button"
            role="radio"
            aria-checked={mode === c.mode}
            onClick={() => choose(c.mode)}
            className={cn("rounded-xl border p-3 text-left text-xs transition", mode === c.mode ? "border-primary bg-primary/5" : "hover:bg-muted/50")}
          >
            <span className="block font-black">{c.label}</span>
            <span className="mt-1 block text-muted-foreground">{c.hint}</span>
          </button>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3 text-xs">
        <span className="text-muted-foreground">
          {status ? `${status.entries} screens kept ready. Last refreshed ${ago(status.lastRefreshAt)}.` : "Checking…"}
        </span>
        <button
          type="button"
          onClick={() => void refresh()}
          disabled={busy}
          className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 font-black uppercase tracking-wide text-white disabled:opacity-60"
        >
          <CloudDownload className="h-3.5 w-3.5" /> {busy ? "Refreshing…" : "Refresh now"}
        </button>
      </div>
      {kept === false && (
        <p className="mt-3 text-[11px] text-amber-700">
          This browser may clear saved data when the device is low on space. Installing the EduIgnite app keeps it safe.
        </p>
      )}
    </section>
  );
}
