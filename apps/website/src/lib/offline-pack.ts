/**
 * The offline pack: keeps what a person uses ready for the day the connection goes.
 *
 * The read cache (offline.ts) already holds every screen's data after it is opened once. Left alone it goes stale, and a
 * school that opens a class list on Monday and loses signal on Friday would see Monday's list. The pack remembers which reads
 * a person actually uses and, when it is safe, fetches them again in the background so the device holds a recent copy of
 * exactly what that person works with (a teacher's classes, a bursar's ledger), whatever the screens request.
 *
 * Rules:
 *  - never when offline; one request at a time with a pause, so a weak connection is not swamped;
 *  - never on mobile data unless the person chose "Always" (data costs money here), and not when the browser says data saving is on;
 *  - only the signed-in person's own reads, never another account's;
 *  - it only reads. It never writes, never queues anything, never touches payments, sign-in or AI.
 */
import type { AxiosInstance } from 'axios';

import { PACK_HEADER, cacheOwner, listHot, markRefreshed, type HotEntry } from './offline';

export type PackMode = 'wifi' | 'always' | 'off';

const MODE_KEY = 'eduignite_offline_pack';
/** How old a copy may get before the pack fetches it again. */
export const REFRESH_AFTER_MS = 6 * 60 * 60 * 1000;
/** Reads not opened for this long are left alone: the person no longer uses them. */
export const FORGET_AFTER_MS = 30 * 24 * 60 * 60 * 1000;
export const MAX_PER_RUN = 40;
const PAUSE_MS = 400;

export function getPackMode(): PackMode {
  if (typeof localStorage === 'undefined') return 'wifi';
  try {
    const v = localStorage.getItem(MODE_KEY);
    return v === 'always' || v === 'off' ? v : 'wifi';
  } catch {
    return 'wifi';
  }
}

export function setPackMode(mode: PackMode): void {
  try { localStorage.setItem(MODE_KEY, mode); } catch { /* ignore */ }
}

interface NetworkInfo { type?: string; saveData?: boolean; effectiveType?: string }

/** May the pack use the connection right now? (pure: takes what the browser reports) */
export function mayRefreshNow(mode: PackMode, online: boolean, net: NetworkInfo | undefined): boolean {
  if (mode === 'off' || !online) return false;
  if (mode === 'always') return true;
  if (!net) return true;                         // iOS and some webviews do not say: assume a normal connection
  if (net.saveData) return false;
  if (net.type === 'cellular') return false;
  return true;
}

/** Which reads to fetch again, most used first. (pure) */
export function selectRefreshTargets(hot: HotEntry[], owner: string, now: number, limit = MAX_PER_RUN): HotEntry[] {
  return hot
    .filter((e) => e.owner === owner)
    .filter((e) => now - e.lastUsed <= FORGET_AFTER_MS)
    .filter((e) => !e.refreshedAt || now - e.refreshedAt >= REFRESH_AFTER_MS)
    .filter((e) => now - e.lastUsed >= 0)
    .sort((a, b) => b.uses - a.uses || b.lastUsed - a.lastUsed)
    .slice(0, limit);
}

let running = false;
export interface PackStatus { mode: PackMode; entries: number; lastRefreshAt: number | null; refreshing: boolean }
let lastRefreshAt: number | null = null;

export async function packStatus(): Promise<PackStatus> {
  const hot = await listHot();
  const mine = hot.filter((e) => e.owner === cacheOwner());
  return { mode: getPackMode(), entries: mine.length, lastRefreshAt, refreshing: running };
}

export async function refreshOfflinePack(client: AxiosInstance, force = false): Promise<number> {
  if (running || typeof window === 'undefined') return 0;
  const net = (navigator as Navigator & { connection?: NetworkInfo }).connection;
  const mode = force && getPackMode() === 'off' ? 'always' : getPackMode();
  if (!mayRefreshNow(mode, navigator.onLine !== false, net)) return 0;
  running = true;
  let done = 0;
  try {
    const targets = selectRefreshTargets(await listHot(), cacheOwner(), Date.now());
    for (const t of targets) {
      if (navigator.onLine === false) break;
      try {
        await client.get(t.url, { baseURL: t.baseURL, params: t.params as never, headers: { [PACK_HEADER]: '1' } });
        await markRefreshed(t.key);
        done += 1;
      } catch (error) {
        // A refusal or a missing record is not worth retrying now; a lost connection stops the run.
        const status = (error as { response?: { status?: number } })?.response?.status;
        if (!status) break;
        if (status === 401) break;
      }
      await new Promise((r) => setTimeout(r, PAUSE_MS));
    }
    if (done) lastRefreshAt = Date.now();
  } finally {
    running = false;
  }
  return done;
}

/** Ask the browser not to evict the saved data when the device runs low on space. Safe to call often. */
export async function keepDataOnDevice(): Promise<boolean> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.persist) return false;
    if (await navigator.storage.persisted?.()) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

let started = false;
export function initOfflinePack(client: AxiosInstance): void {
  if (typeof window === 'undefined' || started) return;
  started = true;
  const kick = () => {
    const idle = (window as Window & { requestIdleCallback?: (cb: () => void) => number }).requestIdleCallback;
    const run = () => { void refreshOfflinePack(client); };
    if (idle) idle(run); else setTimeout(run, 1500);
  };
  setTimeout(() => { void keepDataOnDevice(); kick(); }, 12000);
  window.addEventListener('online', () => setTimeout(kick, 4000));
  window.setInterval(() => { if (document.visibilityState === 'visible') kick(); }, 20 * 60 * 1000);
}
