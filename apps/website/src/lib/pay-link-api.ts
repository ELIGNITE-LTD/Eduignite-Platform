/**
 * Network calls for the public pay page. Same base-URL fallbacks as the QR
 * verification pages (a link opened from WhatsApp lands on whatever domain it
 * was shared with, so a build-time API URL cannot be trusted).
 */
import { candidateBases } from "@/lib/public-verify";

export interface PayLinkInfo {
  school_name: string;
  school_logo: string | null;
  student_name: string;
  class_name: string;
  items: { label: string; due: number }[];
  amount_due: number;
  currency: string;
  expires_at: string;
  language_hint: "en" | "fr";
  min_amount: number;
}

export interface PayStatus {
  status: "pending" | "success" | "failed";
  transaction: string;
  amount: number;
  reason?: string;
  reason_code?: string;
  receipt?: { receipt_number: string; verify_url: string; amount: number };
  receipts?: { receipt_number: string; verify_url: string; amount: number }[];
}

export type ApiResult<T> =
  | { kind: "ok"; status: number; data: T }
  | { kind: "error"; status: number; code: string; detail: string; data: any }
  | { kind: "network" };

async function call<T>(path: string, init?: RequestInit): Promise<ApiResult<T>> {
  for (const base of candidateBases()) {
    try {
      const res = await fetch(`${base}${path}`, { cache: "no-store", ...init });
      if (!(res.headers.get("content-type") || "").includes("application/json")) continue;
      const data = await res.json();
      if (res.ok) return { kind: "ok", status: res.status, data: data as T };
      const code = String(data?.code || data?.state || (res.status === 429 ? "throttled" : "error"));
      return { kind: "error", status: res.status, code, detail: String(data?.detail || ""), data };
    } catch {
      /* try the next base */
    }
  }
  return { kind: "network" };
}

const enc = encodeURIComponent;

export const payLinkApi = {
  get: (token: string) => call<PayLinkInfo>(`/fees/pay-links/${enc(token)}/`),
  pay: (token: string, body: { phone: string; amount: number; payer_name?: string; operator?: string }) =>
    call<{ transaction: string; status: string; amount: number; poll_after_seconds: number }>(
      `/fees/pay-links/${enc(token)}/pay/`,
      { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) },
    ),
  status: (token: string, transaction: string) =>
    call<PayStatus>(`/fees/pay-links/${enc(token)}/status/${enc(transaction)}/`),
};
