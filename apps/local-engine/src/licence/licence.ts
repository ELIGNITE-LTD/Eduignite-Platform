import crypto from 'node:crypto';
import type { Db } from '../db/connection';
import { LICENCE_PUBLIC_KEY_PEM } from './public-key';

/**
 * The licence gate for the offline edition. Port of apps/offline-desktop/src/licensing (gate.ts, crypto.ts) so the engine itself
 * enforces it, whichever shell runs it. In order, on every call:
 *  1. clock check: the largest time ever seen is remembered; a clock wound back more than 5 minutes means read-only;
 *  2. a signed certificate, if installed, must verify (ECDSA P-256 / SHA-256 over canonical JSON) and match this school and device;
 *  3. otherwise the first-year-free term, stamped once, applies;
 *  4. before expiry: active; for 7 days after: grace (writable, warned); after that: read-only. Data is never deleted or altered.
 */
export type LicenceStatus = 'active' | 'grace' | 'expired';
export interface LicenceGate { status: LicenceStatus; readOnly: boolean; message: string; plan: string | null; expiresAt: string | null; daysRemaining: number | null }
export interface LicenceCertificate { payload: { certVersion: number; schoolId: string; deviceId: string; plan: string; issuedAt: string; expiresAt: string }; signature: string }

const TOLERANCE_MS = 5 * 60 * 1000;
const GRACE_DAYS = 7;
const DAY = 24 * 60 * 60 * 1000;
let publicKey = LICENCE_PUBLIC_KEY_PEM;
/** Tests sign with their own key pair; production always uses the embedded key. */
export function setLicencePublicKey(pem: string | null): void { publicKey = pem ?? LICENCE_PUBLIC_KEY_PEM; }

function table(db: Db): void { db.exec('CREATE TABLE IF NOT EXISTS engine_licence (key TEXT PRIMARY KEY, value TEXT NOT NULL)'); }
function get(db: Db, key: string): string | null { table(db); return ((db.prepare('SELECT value FROM engine_licence WHERE key = ?').get(key) as { value: string } | undefined)?.value) ?? null; }
function set(db: Db, key: string, value: string): void { table(db); db.prepare('INSERT INTO engine_licence (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value); }

export function sortKeysDeep(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortKeysDeep);
  if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, sortKeysDeep((v as Record<string, unknown>)[k])]));
  return v;
}
export const canonical = (v: unknown) => JSON.stringify(sortKeysDeep(v));

export function verifyCertificate(cert: LicenceCertificate): boolean {
  try {
    if (!cert?.payload || typeof cert.signature !== 'string') return false;
    const v = crypto.createVerify('SHA256');
    v.update(Buffer.from(canonical(cert.payload), 'utf-8'));
    v.end();
    return v.verify(publicKey, Buffer.from(cert.signature, 'base64'));
  } catch { return false; }
}

/** This installation's device id: set by the shell (hardware based) when it knows one, else derived from a random id kept in the database. */
export function deviceId(db: Db): string {
  const fromShell = process.env.EDUIGNITE_DEVICE_ID;
  if (fromShell) return fromShell;
  let uuid = get(db, 'install_uuid');
  if (!uuid) { uuid = crypto.randomUUID(); set(db, 'install_uuid', uuid); }
  const h = crypto.createHash('sha256').update(uuid).digest('hex').toUpperCase();
  return `HW-${h.slice(0, 4)}-${h.slice(4, 8)}`;
}

function schoolId(db: Db): string | null { return ((db.prepare('SELECT id FROM schools LIMIT 1').get() as { id: string } | undefined)?.id) ?? null; }

function safeNow(db: Db): { nowMs: number; tampered: boolean } {
  const seen = Date.parse(get(db, 'max_seen') ?? '');
  const real = Date.now();
  const tampered = Number.isFinite(seen) && real < seen - TOLERANCE_MS;
  const now = Number.isFinite(seen) ? Math.max(real, seen) : real;
  set(db, 'max_seen', new Date(now).toISOString());
  return { nowMs: now, tampered };
}

const blocked = (message: string, plan: string | null = null, expiresAt: string | null = null): LicenceGate => ({ status: 'expired', readOnly: true, message, plan, expiresAt, daysRemaining: null });

export function checkLicence(db: Db): LicenceGate {
  const { nowMs, tampered } = safeNow(db);
  if (tampered) return blocked('The system clock appears to have moved backward. The application is read-only: your data is safe. Correct the clock and restart.', get(db, 'plan'), get(db, 'expires_at'));
  let plan: string; let expiresAt: string;
  const stored = get(db, 'certificate');
  if (stored) {
    let cert: LicenceCertificate;
    try { cert = JSON.parse(stored); } catch { return blocked('The installed licence certificate is corrupted. The application is read-only: reactivate the licence.'); }
    if (!verifyCertificate(cert)) return blocked('The installed licence certificate has an invalid signature. The application is read-only: reactivate the licence.');
    const sid = schoolId(db);
    if (sid && cert.payload.schoolId !== sid) return blocked('The installed licence certificate does not match this school. The application is read-only.');
    if (cert.payload.deviceId !== deviceId(db)) return blocked('The installed licence certificate does not match this device. The application is read-only.');
    plan = cert.payload.plan; expiresAt = cert.payload.expiresAt;
  } else {
    if (!get(db, 'install_date')) { const now = new Date(nowMs).toISOString(); set(db, 'install_date', now); set(db, 'plan', 'first_year_free'); set(db, 'expires_at', new Date(nowMs + 365 * DAY).toISOString()); }
    plan = get(db, 'plan') as string; expiresAt = get(db, 'expires_at') as string;
  }
  const exp = Date.parse(expiresAt);
  if (nowMs < exp) return { status: 'active', readOnly: false, message: `Licence active (${plan}). Expires ${expiresAt}.`, plan, expiresAt, daysRemaining: Math.ceil((exp - nowMs) / DAY) };
  const graceEnd = exp + GRACE_DAYS * DAY;
  if (nowMs < graceEnd) return { status: 'grace', readOnly: false, message: `Your licence expired on ${expiresAt}. ${Math.ceil((graceEnd - nowMs) / DAY)} day(s) of grace remain before the application becomes read-only. Renew it soon.`, plan, expiresAt, daysRemaining: 0 };
  return blocked('Your licence has expired and the grace period has ended. The application is read-only: your data is safe and readable, but new entries and edits are blocked until you renew.', plan, expiresAt);
}

/** Verify a certificate and keep it. Nothing is stored when any check fails. */
export function installCertificate(db: Db, cert: LicenceCertificate): { ok: true; gate: LicenceGate } | { ok: false; error: string } {
  if (!verifyCertificate(cert)) return { ok: false, error: 'Certificate signature verification failed.' };
  const sid = schoolId(db);
  if (sid && cert.payload.schoolId !== sid) return { ok: false, error: `Certificate school (${cert.payload.schoolId}) does not match this installation's school (${sid}).` };
  if (cert.payload.deviceId !== deviceId(db)) return { ok: false, error: `Certificate device (${cert.payload.deviceId}) does not match this machine (${deviceId(db)}).` };
  set(db, 'certificate', JSON.stringify(cert));
  return { ok: true, gate: checkLicence(db) };
}
