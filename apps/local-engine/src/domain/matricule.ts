import type { Db } from '../db/connection';
import { getBy, newId } from '../db/rows';
import type { Row } from '../serializers/common';

/**
 * Account numbers (matricules) the way the cloud issues them, so a school moved to the cloud keeps every number
 * (port of backend/apps/users/matricules.py, school user part): {SCHOOL MATRICULE}{ROLE CODE}{running number}.
 * The principal's own matricule is the school's.
 */
const ROLE_CODES: Record<string, string> = { SUB_ADMIN: 'SA', BURSAR: 'BU', LIBRARIAN: 'LB', TEACHER: 'TE', STUDENT: 'ST', PARENT: 'PA' };
const HIGH_VOLUME = new Set(['STUDENT', 'PARENT']);

export function normalizeCodeText(value: string): string {
  return (value || '').normalize('NFKD').replace(/[^\x00-\x7F]/g, '').replace(/[^A-Za-z0-9]+/g, '').toUpperCase();
}

export function roleCode(role: string): string {
  return ROLE_CODES[role] ?? (normalizeCodeText(role).slice(0, 2) || 'US');
}

/** The highest number already used after `prefix` among these matricules. */
export function maxSuffix(values: Iterable<unknown>, prefix: string): number {
  const re = new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\d+)$`);
  let max = 0;
  for (const v of values) {
    const m = re.exec(String(v ?? ''));
    if (m) max = Math.max(max, Number(m[1]));
  }
  return max;
}

export function generateSchoolUserMatricule(db: Db, schoolId: string, role: string): string {
  const school = getBy(db, 'schools', 'id', schoolId) as Row | undefined;
  if (!school?.matricule) throw new Error('This school has no matricule yet.');
  const base = String(school.matricule);
  if (role === 'SCHOOL_ADMIN') return base;
  const prefix = `${base}${roleCode(role)}`;
  const like = `${prefix}%`;
  const used: unknown[] = [
    ...(db.prepare('SELECT matricule FROM users WHERE matricule LIKE ?').all(like) as Row[]).map((r) => r.matricule),
    // Learners without a login keep their matricule on their own record.
    ...(role === 'STUDENT' ? (db.prepare('SELECT matricule FROM students_student WHERE matricule LIKE ?').all(like) as Row[]).map((r) => r.matricule) : []),
  ];
  const width = HIGH_VOLUME.has(role) ? 4 : 3;
  let counter = maxSuffix(used, prefix) + 1;
  for (;;) {
    const candidate = `${prefix}${String(counter).padStart(width, '0')}`;
    const taken = getBy(db, 'users', 'matricule', candidate) || (role === 'STUDENT' && getBy(db, 'students_student', 'matricule', candidate));
    if (!taken) return candidate;
    counter += 1;
  }
}

export { newId };
