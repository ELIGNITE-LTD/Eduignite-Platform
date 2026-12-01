import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Db } from './connection';

interface ColumnMeta {
  field: string;
  type: string;
  null: boolean;
  pk: boolean;
  default: { kind: 'none' | 'literal' | 'uuid' | 'now' | 'generator'; value?: unknown; name?: string };
  choices: string[] | null;
}
type Meta = Record<string, { model: string; columns: Record<string, ColumnMeta> }>;

let cached: Meta | null = null;
export function meta(): Meta {
  if (!cached) cached = JSON.parse(fs.readFileSync(path.join(__dirname, 'schema', 'cloud_shaped.meta.json'), 'utf-8')) as Meta;
  return cached;
}

/** A timestamp the way Django stores it in SQLite. */
export function nowStamp(d: Date = new Date()): string {
  return d.toISOString().replace('T', ' ').replace('Z', '000');
}

/** A UUID the way Django stores it in SQLite: 32 hex characters, no dashes. */
export function newId(): string {
  return crypto.randomUUID().split('-').join('');
}

function toSql(value: unknown, type: string): unknown {
  if (value === undefined || value === null) return null;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (type === 'JSONField' && typeof value !== 'string') return JSON.stringify(value);
  if (value instanceof Date) return nowStamp(value);
  if (typeof value === 'object') return JSON.stringify(value);
  return value;
}

/**
 * Insert a row, filling every column that was not given the way Django would: the model's default, a new id for UUID keys, the
 * current time for created_at and updated_at. A required column with nothing to fill it is a programming error, reported by name.
 */
export function insertRow(db: Db, table: string, values: Record<string, unknown>): Record<string, unknown> {
  const m = meta()[table];
  if (!m) throw new Error(`The local engine does not hold a table called ${table}.`);
  const row: Record<string, unknown> = {};
  for (const [col, c] of Object.entries(m.columns)) {
    let v = values[col];
    if (v === undefined && c.pk && /AutoField/.test(c.type)) continue;      // the database numbers these itself
    if (v === undefined) {
      if (c.default.kind === 'uuid' || (c.pk && c.type === 'UUIDField')) v = newId();
      else if (c.default.kind === 'now' || (c.type === 'DateTimeField' && (col === 'created_at' || col === 'updated_at') && !c.null)) v = nowStamp();
      else if (c.default.kind === 'literal') v = c.default.value;
      else if (c.null) v = null;
      else if (c.default.kind === 'none' && (c.type === 'CharField' || c.type === 'TextField')) v = '';
      else throw new Error(`${table}.${col} is required and was not given.`);
    }
    row[col] = toSql(v, c.type);
  }
  const cols = Object.keys(row);
  const info = db.prepare(`INSERT INTO "${table}" (${cols.map((c) => `"${c}"`).join(',')}) VALUES (${cols.map(() => '?').join(',')})`).run(...Object.values(row));
  const auto = Object.entries(m.columns).find(([, c]) => c.pk && /AutoField/.test(c.type));
  if (auto && row[auto[0]] === undefined) row[auto[0]] = Number(info.lastInsertRowid);
  return row;
}

export function getBy(db: Db, table: string, column: string, value: unknown): Record<string, unknown> | undefined {
  return db.prepare(`SELECT * FROM "${table}" WHERE "${column}" = ?`).get(value) as Record<string, unknown> | undefined;
}
