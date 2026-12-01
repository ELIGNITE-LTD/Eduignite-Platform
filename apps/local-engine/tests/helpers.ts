import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { createEngine, type Engine } from '../src/engine';
import { hashPassword } from '../src/auth/password';
import { insertRow, newId } from '../src/db/rows';

export interface Running {
  engine: Engine;
  base: string;
  dir: string;
  ids: { school: string; klass: string; admin: string; teacher: string; students: string[] };
  stop(): Promise<void>;
}

/** A small school: one section, one class, a principal, a teacher and five pupils. Fast password hashes so tests stay quick. */
export function seed(engine: Engine): Running['ids'] {
  const { db } = engine;
  const school = 'LBM';
  insertRow(db, 'schools', {
    id: school, name: 'Lycée Bilingue de Mvog-Ada', short_name: 'LBM', principal: 'Ngono Beatrice', location: 'Yaoundé', city_village: 'Yaoundé',
    region: 'Centre', division: 'Mfoundi', sub_division: 'Yaoundé 1er', address: 'Rue Mvog-Ada', email: 'contact@lbm.test', phone: '+237670000000',
    school_type: 'general', subsystem: 'bilingual', education_category: 'secondary', status: 'Active', motto: 'Travail', description: 'Test school',
    matricule: 'LBM-TEST-26', student_count: 5, teacher_count: 1,
  });
  insertRow(db, 'school_settings', { school_id: school, academic_year: '2026-2027', term: '1' });
  const sub = String(insertRow(db, 'sub_schools', { school_id: school, name: 'Anglophone General Section' }).id);
  const klass = String(insertRow(db, 'school_classes', { school_id: school, sub_school_id: sub, name: 'Form 1', cycle: 'first', stream: '' }).id);
  const hash = hashPassword('Demo@Studio2026', 1000);
  const user = (matricule: string, name: string, role: string, extra: Record<string, unknown> = {}) =>
    String(insertRow(db, 'users', { matricule, name, email: `${matricule.toLowerCase()}@test.invalid`, role, school_id: school, password: hash, is_active: true, date_joined: undefined, ...extra }).id);
  const admin = user('DEMO-ADMIN', 'Ngono Beatrice Atangana', 'SCHOOL_ADMIN');
  const teacher = user('DEMO-TEACHER', 'Tchamba Joseph Kamga', 'TEACHER');
  const students: string[] = [];
  ['Biyong Aurelien', 'Nguemo Cedric', 'Fonkam Lydia', 'Etoundi Marie', 'Kenfack Brice'].forEach((name, i) => {
    const u = user(`DEMO-S0${i + 1}`, name, 'STUDENT');
    students.push(String(insertRow(db, 'students_student', {
      id: newId(), school_id: school, school_class_id: klass, user_id: u, name, matricule: `DEMO-S0${i + 1}`, admission_number: `LBM/26/00${i + 1}`,
      gender: i % 2 ? 'female' : 'male', class_level: 'Form 1', student_class: 'Form 1', section: 'Anglophone General Section',
      date_of_birth: '2012-03-04', guardian_name: 'Parent', guardian_phone: '+237680000000',
    }).id));
  });
  const subject = String(insertRow(db, 'grades_subject', { school_id: school, code: 'MTH', name: 'Mathematics', coefficient: 4, level: 'all', is_active: true }).id);
  insertRow(db, 'grades_classsubject', { school_class_id: klass, subject_id: subject, teacher_id: teacher, type: 'compulsory' });
  insertRow(db, 'fees_feestructure', { school_id: school, school_class_id: klass, name: 'School fees Form 1', role: 'STUDENT', amount: 50000, currency: 'XAF', academic_year: '2026-2027', due_date: '2026-11-30' });
  insertRow(db, 'announcements_announcement', { school_id: school, sender_id: admin, title: 'Parents meeting', content: 'Saturday 9:00', target: 'ALL', legacy_target: '' });
  const seq = String(insertRow(db, 'grades_sequence', { school_id: school, academic_year: '2026-2027', term: 1, name: 'Sequence 1', start_date: '2026-09-07', end_date: '2026-10-30', is_active: true }).id);
  insertRow(db, 'grades_grade', { school_id: school, school_class_id: klass, student_id: students[0], subject_id: subject, sequence_id: seq, teacher_id: teacher, score: 15.5, class_name_snapshot: 'Form 1' });
  const session = String(insertRow(db, 'attendance_attendancesession', { school_id: school, school_class_id: klass, teacher_id: teacher, student_class: 'Form 1', date: new Date().toISOString().slice(0, 10), period: 'daily', session_type: 'daily' }).id);
  students.forEach((st, i) => insertRow(db, 'attendance_attendancerecord', { session_id: session, student_id: st, status: i === 0 ? 'absent' : 'present' }));
  return { school, klass, admin, teacher, students };
}

export async function start(): Promise<Running> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-'));
  const engine = createEngine({ dataDir: dir });
  const ids = seed(engine);
  await new Promise<void>((resolve) => engine.server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${(engine.server.address() as AddressInfo).port}/api/v1`;
  return { engine, base, dir, ids, stop: async () => { await engine.close(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

export async function login(base: string, matricule = 'DEMO-ADMIN', password = 'Demo@Studio2026') {
  const r = await fetch(`${base}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ matricule, password }) });
  return { status: r.status, body: (await r.json()) as any };
}

export async function api(base: string, token: string, path: string, init: RequestInit = {}) {
  const r = await fetch(`${base}${path}`, { ...init, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) } });
  const text = await r.text();
  return { status: r.status, body: text ? JSON.parse(text) : undefined };
}

type Shape = string | Shape[] | { [k: string]: Shape };

/** Compare an answer with a recorded cloud shape. Returns the differences (empty = the same shape). */
export function diffShape(expected: Shape, actual: unknown, at = '$'): string[] {
  const kind = (v: unknown) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);
  if (typeof expected === 'string') {
    const a = kind(actual);
    if (expected === 'null' || a === 'null') return [];          // a sample value may be null where another is not
    return a === expected ? [] : [`${at}: expected ${expected}, got ${a}`];
  }
  if (Array.isArray(expected)) {
    if (!Array.isArray(actual)) return [`${at}: expected an array, got ${kind(actual)}`];
    if (expected.length === 0 || actual.length === 0) return [];
    return diffShape(expected[0], actual[0], `${at}[0]`);
  }
  if (kind(actual) !== 'object') return [`${at}: expected an object, got ${kind(actual)}`];
  const out: string[] = [];
  const want = Object.keys(expected).sort();
  const got = Object.keys(actual as object).sort();
  for (const k of want) if (!got.includes(k)) out.push(`${at}.${k}: missing`);
  for (const k of got) if (!want.includes(k)) out.push(`${at}.${k}: not in the cloud answer`);
  for (const k of want) if (got.includes(k)) out.push(...diffShape((expected as Record<string, Shape>)[k], (actual as Record<string, unknown>)[k], `${at}.${k}`));
  return out;
}

export function cloudShape(name: string): Shape {
  const file = path.join(__dirname, '..', 'contract', 'shapes.json');
  return (JSON.parse(fs.readFileSync(file, 'utf-8'))[name] as { shape: Shape }).shape;
}
