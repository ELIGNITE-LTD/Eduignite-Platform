import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3-multiple-ciphers';
import { getOrCreateDatabaseKeyHex, toSqlCipherKeyLiteral } from './encryption';

export type Db = Database.Database;

export interface OpenOptions {
  /** The encrypted SQLite file. */
  dbPath: string;
  /** Where the encryption key lives (see encryption.ts). */
  keyFilePath: string;
  /** Schema files: cloud_shaped.sql then numbered additive migrations. Defaults to the ones shipped with the engine. */
  schemaDir?: string;
}

export const DEFAULT_SCHEMA_DIR = path.join(__dirname, 'schema');

/**
 * Opens (creating if needed) the encrypted database, in the same way every time: key first, WAL, full sync, foreign keys on,
 * then the cloud-shaped schema applied once. Further changes are additive migrations named NNNN_name.sql in the schema folder.
 */
export function openDatabase(options: OpenOptions): Db {
  fs.mkdirSync(path.dirname(options.dbPath), { recursive: true });
  const keyHex = getOrCreateDatabaseKeyHex(options.keyFilePath);
  const db = new Database(options.dbPath);
  db.pragma(`key = ${toSqlCipherKeyLiteral(keyHex)}`);
  db.pragma('journal_mode = WAL');
  db.pragma('synchronous = FULL');
  db.pragma('foreign_keys = ON');
  try {
    db.pragma('user_version');
  } catch (err) {
    db.close();
    throw new Error(`Could not open the local database at ${options.dbPath}: the key file may be missing or wrong. ${(err as Error).message}`);
  }
  applySchema(db, options.schemaDir ?? DEFAULT_SCHEMA_DIR);
  return db;
}

function applySchema(db: Db, dir: string): void {
  db.exec('CREATE TABLE IF NOT EXISTS engine_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)');
  const done = new Set((db.prepare('SELECT name FROM engine_migrations').all() as { name: string }[]).map((r) => r.name));
  const files = ['cloud_shaped.sql', ...fs.readdirSync(dir).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort()];
  for (const file of files) {
    if (done.has(file)) continue;
    const sql = fs.readFileSync(path.join(dir, file), 'utf-8');
    db.transaction(() => {
      db.exec(sql);
      db.prepare('INSERT INTO engine_migrations (name, applied_at) VALUES (?, ?)').run(file, new Date().toISOString());
    })();
  }
}
