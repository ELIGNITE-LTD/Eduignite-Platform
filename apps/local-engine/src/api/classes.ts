import { insertRow, nowStamp } from '../db/rows';
import { badRequest, forbidden, notFound } from '../http/drf';
import type { Ctx, Router } from '../http/server';
import { uuidIn, type Row } from '../serializers/common';
import { serializeClass } from '../serializers/school';
import { cleanStream } from '../domain/levels';
import { composeClassName, ensureLevelsForSchool, findLevelForClassName, schoolKind } from './levels';

/**
 * Classes, offline. Port of SchoolClassViewSet for secondary schools: the principal and sub-admins add, rename, move and remove classes.
 * In nursery and primary schools a class sits in a level ("Class 1 A" is stream A of level "Class 1").
 */
const ADMINS = ['SCHOOL_ADMIN', 'SUB_ADMIN'];
const CYCLES = ['first', 'second', 'primary', 'nursery'];
const one = (db: Ctx['db'], sql: string, ...a: unknown[]) => db.prepare(sql).get(...a) as Row | undefined;
const all = (db: Ctx['db'], sql: string, ...a: unknown[]) => db.prepare(sql).all(...a) as Row[];
const school = (ctx: Ctx) => String(ctx.user?.school_id ?? '');

function fields(ctx: Ctx, existing?: Row): { error?: ReturnType<typeof badRequest>; values?: Record<string, unknown> } {
  const { db, body } = ctx;
  const b = body ?? {};
  const has = (k: string) => k in b;
  const basic = schoolKind(db, school(ctx)) !== null;
  let levelId = has('level') ? (b.level ? uuidIn(b.level) : null) : ((existing?.level_id as string | null | undefined) ?? null);
  let level: Row | undefined;
  if (levelId) {
    if (!basic) return { error: badRequest({ level: ['Class levels are only for nursery and primary schools.'] }) };
    level = one(db, 'SELECT * FROM school_class_levels WHERE id = ? AND school_id = ?', levelId, school(ctx));
    if (!level) return { error: badRequest({ level: ['Level must belong to this school.'] }) };
  }
  let name = (has('name') ? String(b.name ?? '') : String(existing?.name ?? '')).trim();
  let stream = String(has('stream') ? b.stream ?? '' : existing?.stream ?? '').trim();
  if (!level && basic && !existing && name) {
    // "Class 3 A" typed by hand: place it in its level, keeping the name as typed.
    ensureLevelsForSchool(db, school(ctx));
    const found = findLevelForClassName(db, school(ctx), name);
    if (found && !one(db, 'SELECT id FROM school_classes WHERE school_id = ? AND level_id = ? AND lower(stream) = lower(?)', school(ctx), found.level.id, found.stream)) {
      level = found.level; levelId = String(found.level.id); stream = found.stream;
    }
  }
  if (level) {
    stream = cleanStream(stream);
    if (has('level') || has('stream') || !name) name = composeClassName(String(level.name), stream);
  }
  if (!name) return { error: badRequest({ name: ['Give the class a name or pick a level.'] }) };
  const clash = one(db, 'SELECT id FROM school_classes WHERE school_id = ? AND lower(name) = lower(?)' + (existing ? ' AND id <> ?' : ''), ...[school(ctx), name, ...(existing ? [existing.id] : [])]);
  if (clash) return { error: badRequest({ name: [`${name} already exists in this school.`] }) };

  let sub = has('sub_school') ? (b.sub_school ? uuidIn(b.sub_school) : null) : ((existing?.sub_school_id as string | null | undefined) ?? null);
  if (sub && !one(db, 'SELECT id FROM sub_schools WHERE id = ? AND school_id = ?', sub, school(ctx))) return { error: badRequest({ sub_school: ['Sub school must belong to this school.'] }) };
  const sections = all(db, 'SELECT id FROM sub_schools WHERE school_id = ? LIMIT 2', school(ctx));
  if (!sub && basic && sections.length === 1) sub = String(sections[0].id);
  if (!sub && sections.length) {
    return { error: badRequest({ sub_school: ['Select one of the auto-generated sub-schools for this class.'] }) };
  }
  let master = has('class_master') ? (b.class_master ? uuidIn(b.class_master) : null) : ((existing?.class_master_id as string | null | undefined) ?? null);
  if (master) {
    const m = one(db, 'SELECT id, role FROM users WHERE id = ? AND school_id = ?', master, school(ctx));
    if (!m) return { error: badRequest({ class_master: ['Class master must belong to this school.'] }) };
    if (!['TEACHER', 'SUB_ADMIN', 'SCHOOL_ADMIN'].includes(String(m.role))) return { error: badRequest({ class_master: ['Class master must be selected from school staff.'] }) };
  }
  const cycle = level ? String(level.cycle) : String(has('cycle') ? b.cycle : existing?.cycle ?? '').trim() || 'first';
  if (!CYCLES.includes(cycle)) return { error: badRequest({ cycle: [`"${cycle}" is not a valid choice.`] }) };
  return { values: { name, sub_school_id: sub, class_master_id: master, cycle, stream, level_id: levelId } };
}

const mine = (ctx: Ctx) => one(ctx.db, 'SELECT * FROM school_classes WHERE id = ? AND school_id = ?', uuidIn(ctx.params.id), school(ctx));

function create(ctx: Ctx) {
  if (!ADMINS.includes(String(ctx.user?.role))) return forbidden('Only school administrators can manage the school hierarchy.');
  const r = fields(ctx);
  if (r.error) return r.error;
  const row = insertRow(ctx.db, 'school_classes', { school_id: school(ctx), ...r.values });
  return { status: 201, body: serializeClass(ctx.db, one(ctx.db, 'SELECT * FROM school_classes WHERE id = ?', row.id) as Row) };
}

function detail(ctx: Ctx) {
  const c = mine(ctx);
  return c ? { status: 200, body: serializeClass(ctx.db, c) } : notFound();
}

function patch(ctx: Ctx) {
  if (!ADMINS.includes(String(ctx.user?.role))) return forbidden('Only school administrators can manage the school hierarchy.');
  const c = mine(ctx);
  if (!c) return notFound();
  const r = fields(ctx, c);
  if (r.error) return r.error;
  const keys = Object.keys(r.values!);
  ctx.db.transaction(() => {
    ctx.db.prepare(`UPDATE school_classes SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ?`).run(...keys.map((k) => (r.values as any)[k]), nowStamp(), c.id);
    // Pupils carry the class name too; keep it in step when a class is renamed.
    if (r.values!.name !== c.name) ctx.db.prepare('UPDATE students_student SET student_class = ?, class_level = ? WHERE school_class_id = ?').run(r.values!.name, r.values!.name, c.id);
  })();
  return { status: 200, body: serializeClass(ctx.db, mine(ctx) as Row) };
}

function remove(ctx: Ctx) {
  if (!ADMINS.includes(String(ctx.user?.role))) return forbidden('Only school administrators can manage the school hierarchy.');
  const c = mine(ctx);
  if (!c) return notFound();
  const pupils = Number((one(ctx.db, 'SELECT COUNT(*) AS n FROM students_student WHERE school_class_id = ?', c.id) as Row).n);
  if (pupils) return badRequest({ detail: `${c.name} still has ${pupils} pupil(s). Move them to another class first, then delete it.` });
  const marks = Number((one(ctx.db, 'SELECT COUNT(*) AS n FROM grades_grade WHERE school_class_id = ?', c.id) as Row).n);
  if (marks) return badRequest({ detail: `${c.name} already has marks recorded, so it cannot be deleted.` });
  ctx.db.transaction(() => {
    ctx.db.prepare('DELETE FROM grades_classsubject WHERE school_class_id = ?').run(c.id);
    ctx.db.prepare('UPDATE fees_feestructure SET school_class_id = NULL WHERE school_class_id = ?').run(c.id);
    ctx.db.prepare('DELETE FROM school_classes WHERE id = ?').run(c.id);
  })();
  return { status: 204, body: null };
}

export function registerClasses(router: Router): void {
  router.post('/schools/hierarchy/classes/', create);
  router.get('/schools/hierarchy/classes/{id}/', detail);
  router.patch('/schools/hierarchy/classes/{id}/', patch);
  router.put('/schools/hierarchy/classes/{id}/', patch);
  router.delete('/schools/hierarchy/classes/{id}/', remove);
}
