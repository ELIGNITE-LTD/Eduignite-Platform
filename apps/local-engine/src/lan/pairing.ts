import crypto from 'node:crypto';
import os from 'node:os';
import type { Db } from '../db/connection';
import { nowStamp } from '../db/rows';

/**
 * School server mode. One computer runs the engine and listens on the school network; other computers and phones use it from their
 * browsers. A request from another machine is served only if it carries the token of a paired device. A person with the school
 * administrator's login makes a one-time pairing code (10 minutes) and types it on the other computer once; the engine hands that
 * computer a token (kept as a hash here) and the administrator can revoke it at any time. Requests from this computer itself are never gated.
 */
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_MINUTES = 10;
const MAX_ATTEMPTS = 5;
const attempts = new Map<string, { n: number; since: number }>();

const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex');

function tables(db: Db): void {
  db.exec('CREATE TABLE IF NOT EXISTS engine_pairing_codes (code_hash TEXT PRIMARY KEY, expires_at TEXT NOT NULL, created_by TEXT)');
  db.exec('CREATE TABLE IF NOT EXISTS engine_paired_devices (id TEXT PRIMARY KEY, name TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE, paired_at TEXT NOT NULL, last_seen TEXT, revoked INTEGER NOT NULL DEFAULT 0)');
}

export function isLoopback(address: string | undefined): boolean {
  if (!address) return true; // in-process calls (tests) have no socket address
  return address === '::1' || address === '127.0.0.1' || address.startsWith('::ffff:127.') || address.startsWith('127.');
}

export function newPairingCode(db: Db, adminId: string): { code: string; expires_at: string } {
  tables(db);
  db.prepare('DELETE FROM engine_pairing_codes WHERE expires_at < ?').run(nowStamp());
  const bytes = crypto.randomBytes(8);
  const code = Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
  const expires = new Date(Date.now() + CODE_MINUTES * 60_000);
  db.prepare('INSERT INTO engine_pairing_codes (code_hash, expires_at, created_by) VALUES (?, ?, ?)').run(sha(code), nowStamp(expires), adminId);
  return { code: `${code.slice(0, 4)}-${code.slice(4)}`, expires_at: expires.toISOString() };
}

export type PairResult = { ok: true; device_id: string; token: string } | { ok: false; status: number; detail: string };

export function redeemPairingCode(db: Db, rawCode: string, deviceName: string, from: string): PairResult {
  tables(db);
  const slot = attempts.get(from);
  const now = Date.now();
  if (slot && now - slot.since < 10 * 60_000 && slot.n >= MAX_ATTEMPTS) return { ok: false, status: 429, detail: 'Too many wrong codes. Wait ten minutes and ask for a new code.' };
  const code = rawCode.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const row = db.prepare('SELECT code_hash FROM engine_pairing_codes WHERE code_hash = ? AND expires_at >= ?').get(sha(code), nowStamp()) as { code_hash: string } | undefined;
  if (!row) {
    attempts.set(from, slot && now - slot.since < 10 * 60_000 ? { n: slot.n + 1, since: slot.since } : { n: 1, since: now });
    return { ok: false, status: 400, detail: 'That code is wrong or has expired. Ask the school administrator for a new one.' };
  }
  db.prepare('DELETE FROM engine_pairing_codes WHERE code_hash = ?').run(row.code_hash); // one use only
  attempts.delete(from);
  const token = crypto.randomBytes(32).toString('hex');
  const id = crypto.randomUUID().split('-').join('');
  db.prepare('INSERT INTO engine_paired_devices (id, name, token_hash, paired_at) VALUES (?, ?, ?, ?)').run(id, deviceName.trim().slice(0, 80) || 'Computer', sha(token), nowStamp());
  return { ok: true, device_id: id, token };
}

/** null when the request may go on; otherwise the refusal to send. */
export function deviceGate(db: Db, remoteAddress: string | undefined, path: string, token: string | undefined): { status: number; body: unknown } | null {
  if (isLoopback(remoteAddress)) return null;
  if (path.startsWith('/offline/pair/') || path.startsWith('/offline/server/info/')) return null;
  tables(db);
  const row = token ? (db.prepare('SELECT id FROM engine_paired_devices WHERE token_hash = ? AND revoked = 0').get(sha(token)) as { id: string } | undefined) : undefined;
  if (!row) return { status: 403, body: { detail: 'This computer is not paired with the school server. Ask the school administrator for a pairing code.', code: 'device_not_paired' } };
  db.prepare('UPDATE engine_paired_devices SET last_seen = ? WHERE id = ?').run(nowStamp(), row.id);
  return null;
}

export function listDevices(db: Db) {
  tables(db);
  return (db.prepare('SELECT id, name, paired_at, last_seen, revoked FROM engine_paired_devices ORDER BY paired_at DESC').all() as Record<string, unknown>[])
    .map((d) => ({ ...d, revoked: d.revoked === 1 }));
}

export function revokeDevice(db: Db, id: string): boolean {
  tables(db);
  return db.prepare('UPDATE engine_paired_devices SET revoked = 1 WHERE id = ? AND revoked = 0').run(id).changes > 0;
}

/** The addresses other computers on the school network can use to reach this one. */
export function lanAddresses(): string[] {
  return Object.values(os.networkInterfaces()).flat().filter((i): i is os.NetworkInterfaceInfo => !!i && i.family === 'IPv4' && !i.internal).map((i) => i.address);
}
