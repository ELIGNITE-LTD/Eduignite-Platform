import { apiClient, BASE_URL } from "../client";

/**
 * Studio API (backend: /api/v1/studio/). Founders (and executives granted the
 * "studio" module) request tutorial videos, which are produced overnight.
 * The server enforces access; the UI only mirrors it.
 */

const BASE = "/studio/";

export type StudioLevel = "nursery" | "primary" | "secondary" | "higher";
export type StudioLanguage = "en" | "fr";
export type StudioFormat = "laptop" | "phone";
export type StudioJobStatus = "queued" | "studying" | "recording" | "editing" | "ready" | "failed" | "cancelled";
export type StudioFileKind = "laptop" | "phone" | "thumbnail" | "captions" | "study_notes";

export interface StudioTopic {
  id: number;
  slug: string;
  level: StudioLevel;
  title_en: string;
  title_fr: string;
  outline: string;
  status: "planned" | "ready";
  order: number;
}

export interface StudioJob {
  id: string;
  kind: "tutorial" | "commercial";
  topic: number;
  topic_slug: string;
  title_en: string;
  title_fr: string;
  level: StudioLevel;
  language: StudioLanguage;
  formats: StudioFormat[];
  status: StudioJobStatus;
  progress: number;
  stage: string;
  source: "auto" | "requested";
  run_now: boolean;
  requested_by_name: string;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  expires_at: string | null;
  days_left: number | null;
  error: string;
  files: StudioFileKind[];
  sizes: Partial<Record<StudioFileKind, number>>;
  duration_seconds: number | null;
  /** Per video: waiting, running, done, skipped (already light) or failed; with sizes in bytes. */
  brief?: { prompt?: string; target_seconds?: number | null; estimate_seconds?: number };
  compression?: Partial<Record<"laptop" | "phone", { state: "waiting" | "running" | "done" | "skipped" | "failed"; before?: number; after?: number; note?: string }>>;
}

export interface StudioBriefChapter { id: string; title: string; summary: string; seconds: number }

export interface StudioBriefPlan {
  prompt: string;
  kind: "tutorial" | "commercial";
  languages: StudioLanguage[];
  formats: StudioFormat[];
  target_seconds: number | null;
  estimate_seconds: number;
  estimate_label: string;
  chapters: StudioBriefChapter[];
  prerequisites?: string[];
  understood: string[];
  warnings: string[];
  uncovered: string[];
  tips: string[];
  can_run: boolean;
  jobs: number;
  run_time_note: string;
}

export interface StudioBriefRequest {
  prompt: string;
  language?: StudioLanguage | "both" | "auto";
  formats?: StudioFormat[];
  duration_minutes?: number | null;
  ui_language?: StudioLanguage;
  run_now?: boolean;
}

export interface StudioBriefSamples {
  samples: Record<StudioLanguage, { title: string; prompt: string }[]>;
  tips: Record<StudioLanguage, string[]>;
}

export interface StudioJobList {
  results: StudioJob[];
  night_window: { start_hour_utc: number; end_hour_utc: number };
  in_window: boolean;
}

export interface StudioSettings {
  default_language: StudioLanguage;
  daily_enabled: boolean;
  night_start_hour: number;
  night_end_hour: number;
}

export interface StudioRequest {
  topic: string;
  language?: StudioLanguage;
  formats?: StudioFormat[];
  /** CEO and CTO only: start immediately instead of waiting for the night window. */
  run_now?: boolean;
}

export const studioService = {
  async topics(): Promise<StudioTopic[]> {
    const { data } = await apiClient.get(`${BASE}topics/`);
    return data;
  },
  async jobs(): Promise<StudioJobList> {
    const { data } = await apiClient.get(`${BASE}jobs/`);
    return data;
  },
  async request(body: StudioRequest): Promise<StudioJob> {
    const { data } = await apiClient.post(`${BASE}jobs/`, body);
    return data;
  },
  async briefSamples(): Promise<StudioBriefSamples> {
    const { data } = await apiClient.get(`${BASE}brief/sample/`);
    return data;
  },
  async briefPreview(body: StudioBriefRequest): Promise<StudioBriefPlan> {
    const { data } = await apiClient.post(`${BASE}brief/preview/`, body);
    return data;
  },
  async briefCreate(body: StudioBriefRequest): Promise<{ plan: StudioBriefPlan; jobs: StudioJob[] }> {
    const { data } = await apiClient.post(`${BASE}brief/`, body);
    return data;
  },
  async cancel(id: string): Promise<StudioJob> {
    const { data } = await apiClient.post(`${BASE}jobs/${id}/cancel/`);
    return data;
  },
  async compress(id: string, kinds?: StudioFormat[]): Promise<StudioJob> {
    const { data } = await apiClient.post(`${BASE}jobs/${id}/compress/`, kinds ? { kinds } : {});
    return data;
  },
  async remove(id: string): Promise<void> {
    await apiClient.delete(`${BASE}jobs/${id}/`);
  },
  async settings(): Promise<StudioSettings> {
    const { data } = await apiClient.get(`${BASE}settings/`);
    return data;
  },
  async saveSettings(patch: Partial<StudioSettings>): Promise<StudioSettings> {
    const { data } = await apiClient.patch(`${BASE}settings/`, patch);
    return data;
  },
  /** A short-lived token so a <video> element (which cannot send headers) can stream a private file. */
  async mediaToken(id: string): Promise<string> {
    const { data } = await apiClient.post(`${BASE}jobs/${id}/token/`);
    return data.token;
  },
  streamUrl(id: string, kind: StudioFileKind, token: string): string {
    return `${BASE_URL}${BASE}jobs/${id}/stream/${kind}/?t=${encodeURIComponent(token)}`;
  },
  downloadUrl(id: string, kind: StudioFileKind, token: string): string {
    return `${BASE_URL}${BASE}jobs/${id}/download/${kind}/?t=${encodeURIComponent(token)}`;
  },
};
