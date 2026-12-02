import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3-multiple-ciphers';
import type { Db } from '../db/connection';
import { getOrCreateDatabaseKeyHex, toSqlCipherKeyLiteral } from '../db/encryption';

/**
 * Backups of the school database, offline. A backup is a consistent copy made with VACUUM INTO while the engine runs. It is
 * encrypted with the same key as the live file, so it is only useful together with `school.key`: keep the two on different media.
 * Restoring is staged and finished at the next start, before the database is opened, so a live file is never swapped under a running engine.
 */
export const BACKUP_NAME = /^school-\d{8}-\d{6}(?:-[a-z0-9]+)?\.sqlite$/;
export const KEEP_BACKUPS = 30;
export const PENDING_RESTORE = 'restore-pending.sqlite';

export interface BackupInfo { name: string; bytes: number; sha256: string; created_at: string; label: string }

const manifestPath = (dir: string, name: string) => path.join(dir, `${name}.json`);
const stamp = (d = new Date()) => d.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);

export function backupsDir(dataDir: string): string { return path.join(dataDir, 'backups'); }

function sha256(file: string): string {
  const h = crypto.createHash('sha256');
  const fd = fs.openSync(file, 'r');
  const buf = Buffer.alloc(1 << 20);
  try { for (let n = fs.readSync(fd, buf, 0, buf.length, null); n > 0; n = fs.readSync(fd, buf, 0, buf.length, null)) h.update(buf.subarray(0, n)); } finally { fs.closeSync(fd); }
  return h.digest('hex');
}

export function listBackups(dataDir: string): BackupInfo[] {
  const dir = backupsDir(dataDir);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => BACKUP_NAME.test(f)).map((name) => {
    try { return JSON.parse(fs.readFileSync(manifestPath(dir, name), 'utf-8')) as BackupInfo; }
    catch { const st = fs.statSync(path.join(dir, name)); return { name, bytes: st.size, sha256: '', created_at: st.mtime.toISOString(), label: '' }; }
  }).sort((a, b) => b.name.localeCompare(a.name));
}

export async function createBackup(db: Db, dataDir: string, label = ''): Promise<BackupInfo> {
  const dir = backupsDir(dataDir);
  fs.mkdirSync(dir, { recursive: true });
  const safeLabel = label.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20);
  let name = `school-${stamp()}${safeLabel ? `-${safeLabel}` : ''}.sqlite`;
  for (let n = 2; fs.existsSync(path.join(dir, name)); n += 1) name = `school-${stamp()}-${safeLabel || 'b'}${n}.sqlite`;
  const target = path.join(dir, name);
  // VACUUM INTO writes a consistent, compacted copy and keeps the encryption of the source.
  db.exec(`VACUUM INTO '${target.split("'").join("''")}'`);
  const info: BackupInfo = { name, bytes: fs.statSync(target).size, sha256: sha256(target), created_at: new Date().toISOString(), label: safeLabel };
  fs.writeFileSync(manifestPath(dir, name), JSON.stringify(info));
  for (const old of listBackups(dataDir).slice(KEEP_BACKUPS)) removeBackup(dataDir, old.name);
  return info;
}

export function removeBackup(dataDir: string, name: string): boolean {
  if (!BACKUP_NAME.test(name)) return false;
  const dir = backupsDir(dataDir);
  const file = path.join(dir, name);
  if (!fs.existsSync(file)) return false;
  fs.rmSync(file, { force: true });
  fs.rmSync(manifestPath(dir, name), { force: true });
  return true;
}

export interface VerifyResult { ok: boolean; checksum_ok: boolean; integrity: string; counts: Record<string, number>; error?: string }

/** Open the copy with the school's key and check it: the checksum, SQLite's own integrity check, and the main row counts. */
export function verifyBackup(dataDir: string, name: string, keyFile: string): VerifyResult {
  const file = path.join(backupsDir(dataDir), name);
  const info = listBackups(dataDir).find((b) => b.name === name);
  const checksumOk = !info?.sha256 || sha256(file) === info.sha256;
  let db: Database.Database | undefined;
  try {
    const conn = new Database(file, { readonly: true });
    db = conn;
    conn.pragma(`key = ${toSqlCipherKeyLiteral(getOrCreateDatabaseKeyHex(keyFile))}`);
    const integrity = String((conn.prepare('PRAGMA integrity_check').get() as Record<string, unknown>).integrity_check);
    const count = (t: string) => Number((conn.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n);
    const counts = { students: count('students_student'), users: count('users'), classes: count('school_classes'), payments: count('fees_payment'), grades: count('grades_grade') };
    return { ok: checksumOk && integrity === 'ok', checksum_ok: checksumOk, integrity, counts };
  } catch (err) {
    return { ok: false, checksum_ok: checksumOk, integrity: 'unreadable', counts: {}, error: (err as Error).message };
  } finally { db?.close(); }
}

/** Stage a restore: the next start swaps the files before the database is opened and keeps the old one as school.before-restore. */
export function stageRestore(dataDir: string, name: string): void {
  fs.copyFileSync(path.join(backupsDir(dataDir), name), path.join(dataDir, PENDING_RESTORE));
}

/** Called once at startup, before opening the database. Returns true when a restore was applied. */
export function applyPendingRestore(dataDir: string): boolean {
  const pending = path.join(dataDir, PENDING_RESTORE);
  if (!fs.existsSync(pending)) return false;
  const live = path.join(dataDir, 'school.sqlite');
  for (const ext of ['', '-wal', '-shm']) {
    if (fs.existsSync(live + ext)) fs.renameSync(live + ext, path.join(dataDir, `school.before-restore.sqlite${ext}`));
  }
  fs.renameSync(pending, live);
  return true;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Daily automatic backup. A first check shortly after start and then every few hours: when the newest backup is more than a day old
 * (or there is none), one is made with the label "auto". It never throws: a failed backup is logged and retried at the next check.
 * Returns a function that stops the timer.
 */
export function startAutoBackup(db: Db, dataDir: string, opts: { firstCheckMs?: number; everyMs?: number; log?: (m: string) => void } = {}): () => void {
  const log = opts.log ?? (() => undefined);
  const check = async () => {
    try {
      const newest = listBackups(dataDir)[0];
      if (newest && Date.now() - Date.parse(newest.created_at) < DAY_MS) return;
      const made = await createBackup(db, dataDir, 'auto');
      log(`automatic backup ${made.name}`);
    } catch (err) { log(`automatic backup failed: ${(err as Error).message}`); }
  };
  const first = setTimeout(check, opts.firstCheckMs ?? 60_000);
  const every = setInterval(check, opts.everyMs ?? 6 * 60 * 60 * 1000);
  first.unref(); every.unref();
  return () => { clearTimeout(first); clearInterval(every); };
}
