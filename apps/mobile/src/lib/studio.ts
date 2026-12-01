import type { StudioJob, StudioJobStatus, StudioLevel, StudioTopic } from "@/lib/api/services/studio.service";

/** Display order of the catalogue: the levels EduIgnite serves, secondary first. */
export const LEVEL_ORDER: StudioLevel[] = ["secondary", "primary", "nursery", "higher"];

export const ACTIVE_STATUSES: StudioJobStatus[] = ["queued", "studying", "recording", "editing"];

export const isActive = (s: StudioJobStatus) => ACTIVE_STATUSES.includes(s);

/** Group topics by level (empty levels are left out) in LEVEL_ORDER, keeping each topic's catalogue order. */
export function groupByLevel(topics: StudioTopic[]): Array<{ level: StudioLevel; topics: StudioTopic[] }> {
  return LEVEL_ORDER.map((level) => ({
    level,
    topics: topics.filter((t) => t.level === level).sort((a, b) => a.order - b.order),
  })).filter((g) => g.topics.length > 0);
}

/** "1 h 05 min", "12 min 30 s". */
export function formatDuration(seconds: number | null | undefined): string {
  if (!seconds || seconds < 0) return "";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (h > 0) return `${h} h ${String(m).padStart(2, "0")} min`;
  return m > 0 ? `${m} min ${String(s).padStart(2, "0")} s` : `${s} s`;
}

export function formatSize(bytes: number | null | undefined): string {
  if (!bytes) return "";
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** "Deletes in 3 days" / "Supprime dans 3 jours", or today when under a day is left. */
export function deletesIn(daysLeft: number | null | undefined, fr: boolean): string {
  if (daysLeft === null || daysLeft === undefined) return "";
  if (daysLeft <= 0) return fr ? "Supprime aujourd'hui" : "Deletes today";
  if (fr) return `Supprime dans ${daysLeft} jour${daysLeft > 1 ? "s" : ""}`;
  return `Deletes in ${daysLeft} day${daysLeft > 1 ? "s" : ""}`;
}

export function statusLabel(status: StudioJobStatus, fr: boolean): string {
  const labels: Record<StudioJobStatus, [string, string]> = {
    queued: ["Waiting for tonight", "En attente de cette nuit"],
    // The three working phases all show as "Generating"; the detail line under the title still says which step it is on.
    studying: ["Generating", "Génération en cours"],
    recording: ["Generating", "Génération en cours"],
    editing: ["Generating", "Génération en cours"],
    ready: ["Ready", "Pret"],
    failed: ["Failed", "Echec"],
    cancelled: ["Cancelled", "Annule"],
  };
  return labels[status][fr ? 1 : 0];
}

export function jobTitle(job: Pick<StudioJob, "title_en" | "title_fr" | "language">): string {
  return job.language === "fr" ? job.title_fr : job.title_en;
}

/** The night window in Cameroon time (UTC+1), e.g. "23:00 to 05:00". */
export function windowLabel(startUtc: number, endUtc: number): string {
  const f = (h: number) => `${String((h + 1) % 24).padStart(2, "0")}:00`;
  return `${f(startUtc)} - ${f(endUtc)}`;
}
