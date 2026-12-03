/**
 * Pure helpers for the public pay page (/pay/<token>) and the "share a pay link"
 * buttons. No network, no React: unit tested in pay-link.test.ts.
 */

export type PayLang = "en" | "fr";

/** "32 000 XAF" (French) / "32,000 XAF" (English). Whole francs only. */
export function formatXaf(amount: number | string | null | undefined, lang: PayLang = "en", currency = "XAF"): string {
  const n = Math.round(Number(amount) || 0);
  const digits = String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, lang === "fr" ? " " : ",");
  return `${n < 0 ? "-" : ""}${digits} ${currency}`;
}

/** Browser language -> page language. French for fr*, English otherwise. */
export function pickLanguage(browserLang: string | null | undefined, hint?: string | null): PayLang {
  const b = String(browserLang || "").toLowerCase();
  if (b.startsWith("fr")) return "fr";
  if (b.startsWith("en")) return "en";
  return hint === "en" ? "en" : "fr";
}

/** A Cameroon mobile number as the 9 national digits (6XXXXXXXX), or null. */
export function normalizeCameroonPhone(raw: string | null | undefined): string | null {
  let digits = String(raw || "").replace(/[\s().-]/g, "");
  if (/[^\d+]/.test(digits)) return null;
  if (digits.startsWith("+")) digits = digits.slice(1);
  else if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.startsWith("237") && digits.length === 12) digits = digits.slice(3);
  return /^6\d{8}$/.test(digits) ? digits : null;
}

export type Operator = "mtn" | "orange" | null;

/** Best-effort network hint from the number prefix (MTN 650-654, 67x, 68x; Orange 655-659, 69x). */
export function detectOperator(raw: string | null | undefined): Operator {
  const n = normalizeCameroonPhone(raw);
  if (!n) return null;
  if (/^6(7|8)/.test(n) || /^65[0-4]/.test(n)) return "mtn";
  if (/^69/.test(n) || /^65[5-9]/.test(n)) return "orange";
  return null;
}

// A flat shape (not a union) so it narrows the same with or without strict mode.
export interface AmountCheck {
  ok: boolean;
  amount?: number;
  reason?: "empty" | "invalid" | "too_small" | "too_large";
  limit?: number;
}

/** Whole francs between the minimum (or the whole balance when smaller) and the amount due. */
export function checkAmount(raw: string | number | null | undefined, due: number, min = 500): AmountCheck {
  const text = String(raw ?? "").replace(/[\s, ]/g, "");
  if (!text) return { ok: false, reason: "empty" };
  if (!/^\d+$/.test(text)) return { ok: false, reason: "invalid" };
  const amount = Number(text);
  if (!Number.isSafeInteger(amount) || amount <= 0) return { ok: false, reason: "invalid" };
  const floor = Math.min(min, due);
  if (amount < floor) return { ok: false, reason: "too_small", limit: floor };
  if (amount > due) return { ok: false, reason: "too_large", limit: due };
  return { ok: true, amount };
}

/** Short bilingual message that carries the link. */
export function shareMessage(studentName: string, url: string): string {
  return (
    `Pay school fees for ${studentName} securely with mobile money: ${url}\n` +
    `Payez les frais scolaires de ${studentName} par mobile money : ${url}`
  );
}

/** https://wa.me click-to-chat (no phone: the user picks the contact). */
export function whatsappShareUrl(studentName: string, url: string): string {
  return `https://wa.me/?text=${encodeURIComponent(shareMessage(studentName, url))}`;
}

/** The token from /pay/<token>, tolerant of a trailing slash or query. */
export function tokenFromUrl(url: string): string {
  const m = /\/pay\/([A-Za-z0-9_-]+)/.exec(url);
  return m ? m[1] : "";
}
