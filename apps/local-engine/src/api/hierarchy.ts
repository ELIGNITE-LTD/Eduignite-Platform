import type { Db } from '../db/connection';
import { insertRow, nowStamp } from '../db/rows';
import { badRequest, forbidden } from '../http/drf';
import type { Ctx, Router } from '../http/server';
import { uuidIn, uuidOut, type Row } from '../serializers/common';
import { serializeClass } from '../serializers/school';

/**
 * Guided setup of a secondary school, offline: the standard class ladders, subjects typed by the school, and one teacher for a subject
 * across many classes. Port of backend/apps/schools/secondary_setup.py. Everything is idempotent; nothing is created by default.
 */
const LADDERS: Record<'en' | 'fr', Array<[string, 'first' | 'second']>> = {
  en: [['Form 1', 'first'], ['Form 2', 'first'], ['Form 3', 'first'], ['Form 4', 'first'], ['Form 5', 'first'], ['Lower Sixth', 'second'], ['Upper Sixth', 'second']],
  fr: [['6ème', 'first'], ['5ème', 'first'], ['4ème', 'first'], ['3ème', 'first'], ['Seconde', 'second'], ['Première', 'second'], ['Terminale', 'second']],
};
const MAX_BULK = 80;
const TEACHING = ['TEACHER', 'SUB_ADMIN', 'SCHOOL_ADMIN'];
const one = <T>(db: Db, sql: string, ...args: unknown[]) => db.prepare(sql).get(...args) as T | undefined;
const all = (db: Db, sql: string, ...args: unknown[]) => db.prepare(sql).all(...args) as Row[];

function guard(ctx: Ctx) {
  const { user, db } = ctx;
  if (user?.role !== 'SCHOOL_ADMIN' && user?.role !== 'SUB_ADMIN') return { error: forbidden('Only the principal manages the class setup.') };
  const school = one<Row>(db, 'SELECT * FROM schools WHERE id = ?', user.school_id);
  if (!school) return { error: forbidden() };
  if (school.education_category === 'higher') return { error: { status: 403, body: { detail: 'The class ladder does not apply to higher education institutions: use programmes instead.' } } };
  if (school.education_category === 'basic') return { error: badRequest({ detail: 'This overview is only for secondary schools.' }) };
  return { school };
}

function pickClasses(db: Db, schoolId: string, data: any): Row[] | null {
  if (data?.all) return all(db, 'SELECT * FROM school_classes WHERE school_id = ? ORDER BY name', schoolId);
  const ids: unknown[] = Array.isArray(data?.classes) ? data.classes : [];
  if (!ids.length) return null;
  const set = new Set(ids.map((i) => uuidIn(i)));
  return all(db, 'SELECT * FROM school_classes WHERE school_id = ? ORDER BY name', schoolId).filter((c) => set.has(String(c.id)));
}

function buildCode(name: string): string {
  const parts = name.replace(/[^A-Za-z0-9]+/g, ' ').split(' ').filter(Boolean);
  return parts.slice(0, 4).map((p) => p[0].toUpperCase()).join('') || name.slice(0, 4).toUpperCase() || 'SUBJ';
}

/** Find a subject by name, then code, or create it. */
function resolveSubject(db: Db, schoolId: string, item: { name: string; code?: string; coefficient?: unknown }, level: string): Row {
  const name = item.name.split(/\s+/).filter(Boolean).join(' ');
  const code = String(item.code ?? '').trim().toUpperCase().replace(/[^A-Z0-9_-]+/g, '');
  let subject = one<Row>(db, 'SELECT * FROM grades_subject WHERE school_id = ? AND lower(name) = lower(?)', schoolId, name)
    ?? (code ? one<Row>(db, 'SELECT * FROM grades_subject WHERE school_id = ? AND upper(code) = ?', schoolId, code) : undefined);
  if (subject) return subject;
  const seed = code || buildCode(name);
  let candidate = seed;
  for (let n = 1; one(db, 'SELECT 1 FROM grades_subject WHERE school_id = ? AND code = ?', schoolId, candidate); ) candidate = `${seed}${++n}`;
  const raw = Number(item.coefficient ?? 1);
  const created = insertRow(db, 'grades_subject', { school_id: schoolId, name, code: candidate, level: level || 'Multiple Classes', coefficient: raw > 0 ? raw : 1, is_active: true });
  return one<Row>(db, 'SELECT * FROM grades_subject WHERE id = ?', created.id) as Row;
}

const kind = (v: unknown) => (v === 'optional' || v === 'mandatory' ? String(v) : 'mandatory');
const serialize = (db: Db, rows: Row[]) => rows.map((c) => serializeClass(db, one<Row>(db, 'SELECT * FROM school_classes WHERE id = ?', c.id) as Row));

function quickSetup(ctx: Ctx) {
  const g = guard(ctx);
  if (g.error) return g.error;
  const { db, body, user } = ctx;
  const school = g.school as Row;
  const sections = all(db, 'SELECT * FROM sub_schools WHERE school_id = ?', school.id);
  let section: Row | undefined;
  if (body?.sub_school) {
    section = sections.find((s) => String(s.id) === uuidIn(body.sub_school));
    if (!section) return badRequest({ detail: 'Pick one of your sections.' });
  } else if (sections.length > 1) return badRequest({ detail: 'Say which section these classes belong to.' });
  else section = sections[0];
  const nameHint = String(section?.name ?? '').toLowerCase();
  const lang: 'en' | 'fr' = body?.language === 'fr' || body?.language === 'en' ? body.language
    : /franc|french/.test(nameHint) ? 'fr' : /angl|english/.test(nameHint) ? 'en' : school.subsystem === 'francophone' ? 'fr' : 'en';
  const cycles: string[] = (Array.isArray(body?.cycles) ? body.cycles : []).filter((c: string) => c === 'first' || c === 'second');
  const wanted = new Set(cycles.length ? cycles : ['first', 'second']);
  const created: Row[] = [];
  const existing: Row[] = [];
  db.transaction(() => {
    const byName = new Map(all(db, 'SELECT * FROM school_classes WHERE school_id = ?', user?.school_id).map((c) => [String(c.name).trim().toLowerCase(), c]));
    for (const [name, cycle] of LADDERS[lang]) {
      if (!wanted.has(cycle)) continue;
      const found = byName.get(name.toLowerCase());
      if (found) { existing.push(found); continue; }
      const row = insertRow(db, 'school_classes', { school_id: school.id, sub_school_id: section?.id ?? null, name, cycle, stream: '' });
      created.push(one<Row>(db, 'SELECT * FROM school_classes WHERE id = ?', row.id) as Row);
    }
  })();
  return { status: created.length ? 201 : 200, body: { created: serialize(db, created), existing: serialize(db, existing) } };
}

const totals = (summary: Row[]) => ({ classes: summary, created: summary.reduce((n, r) => n + Number(r.created), 0), existing: summary.reduce((n, r) => n + Number(r.existing), 0) });

function bulkSubjects(ctx: Ctx) {
  const g = guard(ctx);
  if (g.error) return g.error;
  const { db, body } = ctx;
  const school = g.school as Row;
  const targets = pickClasses(db, String(school.id), body);
  if (targets === null) return badRequest({ detail: 'Pick the classes (or choose all classes).' });
  if (!targets.length) return { status: 404, body: { detail: 'No matching class in your school.' } };
  if (body?.mode === 'custom') {
    const items: Array<{ name: string; code: string; coefficient: unknown; type: unknown }> = [];
    for (const i of Array.isArray(body.subjects) ? body.subjects : []) {
      if (!i || typeof i !== 'object' || !String(i.name ?? '').trim()) continue;
      if (i.coefficient !== null && i.coefficient !== undefined && i.coefficient !== '') {
        const n = Number(i.coefficient);
        if (Number.isNaN(n)) return badRequest({ detail: 'A coefficient must be a number.' });
        if (n <= 0) return badRequest({ detail: 'A coefficient must be greater than zero.' });
      }
      items.push({ name: String(i.name).trim(), code: String(i.code ?? ''), coefficient: i.coefficient, type: i.type });
    }
    if (!items.length) return badRequest({ detail: 'Give at least one subject name.' });
    if (items.length > MAX_BULK) return badRequest({ detail: `At most ${MAX_BULK} subjects at a time.` });
    const summary: Row[] = [];
    db.transaction(() => {
      for (const k of targets) {
        let created = 0; let existing = 0;
        for (const item of items) {
          const subject = resolveSubject(db, String(school.id), item, String(k.name));
          if (one(db, 'SELECT 1 FROM grades_classsubject WHERE school_class_id = ? AND subject_id = ?', k.id, subject.id)) existing += 1;
          else { insertRow(db, 'grades_classsubject', { school_class_id: k.id, subject_id: subject.id, type: kind(item.type) }); created += 1; }
        }
        summary.push({ id: uuidOut(k.id), name: String(k.name), created, existing });
      }
    })();
    return { status: 200, body: totals(summary) };
  }
  if (body?.mode === 'copy') {
    const source = one<Row>(db, 'SELECT * FROM school_classes WHERE id = ? AND school_id = ?', uuidIn(body.from_class), school.id);
    if (!source) return badRequest({ detail: 'Pick the class to copy from.' });
    const links = all(db, 'SELECT * FROM grades_classsubject WHERE school_class_id = ?', source.id);
    const summary: Row[] = [];
    db.transaction(() => {
      for (const k of targets) {
        if (k.id === source.id) continue;
        let created = 0; let existing = 0;
        for (const l of links) {
          if (one(db, 'SELECT 1 FROM grades_classsubject WHERE school_class_id = ? AND subject_id = ?', k.id, l.subject_id)) existing += 1;
          else { insertRow(db, 'grades_classsubject', { school_class_id: k.id, subject_id: l.subject_id, type: l.type, teacher_id: body.with_teachers ? l.teacher_id : null }); created += 1; }
        }
        summary.push({ id: uuidOut(k.id), name: String(k.name), created, existing });
      }
    })();
    return { status: 200, body: totals(summary) };
  }
  return badRequest({ detail: 'mode must be custom or copy.' });
}

function subjectTeacher(ctx: Ctx) {
  const g = guard(ctx);
  if (g.error) return g.error;
  const { db, body } = ctx;
  const school = g.school as Row;
  const subject = one<Row>(db, 'SELECT * FROM grades_subject WHERE id = ? AND school_id = ?', uuidIn(body?.subject), school.id);
  if (!subject) return badRequest({ detail: 'Pick one of your subjects.' });
  let teacherId: string | null = null;
  if (body?.teacher) {
    const t = one<Row>(db, 'SELECT id, role FROM users WHERE id = ? AND school_id = ?', uuidIn(body.teacher), school.id);
    if (!t || !TEACHING.includes(String(t.role))) return badRequest({ detail: 'The teacher must be an academic staff member of this school.' });
    teacherId = String(t.id);
  }
  const targets = pickClasses(db, String(school.id), body);
  if (targets === null) return badRequest({ detail: 'Pick the classes (or choose all classes).' });
  if (!targets.length) return { status: 404, body: { detail: 'No matching class in your school.' } };
  let updated = 0; let unchanged = 0;
  const skipped: Row[] = [];
  db.transaction(() => {
    for (const k of targets) {
      const link = one<Row>(db, 'SELECT * FROM grades_classsubject WHERE school_class_id = ? AND subject_id = ?', k.id, subject.id);
      if (!link) skipped.push({ id: uuidOut(k.id), name: String(k.name) });
      else if ((link.teacher_id ?? null) === teacherId) unchanged += 1;
      else { db.prepare('UPDATE grades_classsubject SET teacher_id = ?, modified = ? WHERE id = ?').run(teacherId, nowStamp(), link.id); updated += 1; }
    }
  })();
  return { status: 200, body: { updated, unchanged, skipped } };
}

export function registerHierarchy(router: Router): void {
  router.post('/schools/hierarchy/secondary/quick-setup/', quickSetup);
  router.post('/schools/hierarchy/secondary/class-subjects/bulk/', bulkSubjects);
  router.post('/schools/hierarchy/secondary/subject-teacher/', subjectTeacher);
}
