/** Helpers that turn stored rows into the exact JSON values the cloud API produces (Django REST framework conventions). */

export type Row = Record<string, unknown>;

/** 32 stored hex characters -> the dashed UUID the API shows. */
export function uuidOut(hex: unknown): string | null {
  if (hex === null || hex === undefined || hex === '') return null;
  const h = String(hex).split('-').join('');
  if (h.length !== 32) return String(hex);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** A dashed UUID from a URL or a body -> the 32 hex characters the database stores. */
export function uuidIn(value: unknown): string {
  return String(value ?? '').split('-').join('').toLowerCase();
}

/** "2026-12-01 20:00:00.123000" -> "2026-12-01T20:00:00.123000Z". */
export function iso(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  const s = String(value);
  if (s.includes('T')) return s.endsWith('Z') ? s : `${s}Z`;
  return `${s.replace(' ', 'T')}Z`;
}

/** Decimal columns are strings in the API ("12.50"). */
export function dec(value: unknown, places = 2): string | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n.toFixed(places) : String(value);
}

export function bool(value: unknown): boolean {
  return value === 1 || value === true || value === '1';
}

export function json<T>(value: unknown, fallback: T): T {
  if (value === null || value === undefined || value === '') return fallback;
  if (typeof value !== 'string') return value as T;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export function str(value: unknown): string {
  return value === null || value === undefined ? '' : String(value);
}

export function strOrNull(value: unknown): string | null {
  return value === null || value === undefined ? null : String(value);
}
