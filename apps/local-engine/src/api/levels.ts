import { insertRow, nowStamp } from '../db/rows';
import { badRequest, forbidden, notFound } from '../http/drf';
import type { Ctx, Router } from '../http/server';
import { json, str, uuidIn, uuidOut, type Row, bool } from '../serializers/common';
import { serializeClass } from '../serializers/school';
import { parseBasicClassName, cleanStream } from '../domain/levels';

/**
 * Class levels for nursery and primary schools, offline. Port of apps/schools/class_levels.py and the level views in hierarchy_setup_views.py.
 * A level ("Class 1", "CP") decides where a pupil is and what comes next; a class ("Class 1 A") is one stream of a level.
 */
const LADDER: Record<string, string[]> = {
  en: ['Nursery 1', 'Nursery 2', 'Nursery 3', 'Class 1', 'Class 2', 'Class 3', 'Class 4', 'Class 5', 'Class 6'],
  fr: ['Petite section', 'Moyenne section', 'Grande section', 'SIL', 'CP', 'CE1', 'CE2', 'CM1', 'CM2'],
};
const NURSERY_STAGES = 3;
const one = (db: Ctx['db'], sql: string, ...a: unknown[]) => db.prepare(sql).get(...a) as Row | undefined;
const all = (db: Ctx['db'], sql: string, ...a: unknown[]) => db.prepare(sql).all(...a) as Row[];
const school = (ctx: Ctx) => String(ctx.user?.school_id ?? '');
const head = (ctx: Ctx) => ctx.user?.role === 'SCHOOL_ADMIN';

export function schoolKind(db: Ctx['db'], schoolId: string): 'nursery' | 'primary' | 'basic' | null {
  const s = one(db, 'SELECT education_category FROM schools WHERE id = ?', schoolId);
  if (s?.education_category !== 'basic') return null;
  const settings = one(db, 'SELECT sections FROM school_settings WHERE school_id = ?', schoolId);
  const kinds = new Set(json<string[]>(settings?.sections, []).filter((x) => x === 'nursery' || x === 'primary'));
  if (kinds.size === 1) return kinds.has('nursery') ? 'nursery' : 'primary';
  return 'basic';
}

/** 'en' or 'fr' for a section, read from its name, else from the school's main language. */
function sectionLanguage(db: Ctx['db'], schoolId: string, name: string): 'en' | 'fr' {
  if (/engl|anglo/i.test(name)) return 'en';
  if (/fran[cç]|franco|french/i.test(name)) return 'fr';
  return one(db, 'SELECT subsystem FROM schools WHERE id = ?', schoolId)?.subsystem === 'francophone' ? 'fr' : 'en';
}

function languages(db: Ctx['db'], schoolId: string): ('en' | 'fr')[] {
  const langs = [...new Set(all(db, 'SELECT name FROM sub_schools WHERE school_id = ? ORDER BY name', schoolId).map((s) => sectionLanguage(db, schoolId, str(s.name))))];
  if (langs.length) return langs;
  const sub = one(db, 'SELECT subsystem FROM schools WHERE id = ?', schoolId)?.subsystem;
  return sub === 'francophone' ? ['fr'] : sub === 'bilingual' ? ['en', 'fr'] : ['en'];
}

/** Add the standard levels that are missing. Idempotent; never edits or removes. */
export function ensureDefaultLevels(db: Ctx['db'], schoolId: string, langs: ('en' | 'fr')[], nursery: boolean, primary: boolean): { created: Row[]; existing: number } {
  const have = new Map(all(db, 'SELECT * FROM school_class_levels WHERE school_id = ?', schoolId).map((l) => [str(l.name).toLowerCase(), l]));
  const created: Row[] = []; let existing = 0;
  for (const lang of [...new Set(langs)]) {
    LADDER[lang].forEach((name, stage) => {
      const isNursery = stage < NURSERY_STAGES;
      if ((isNursery && !nursery) || (!isNursery && !primary)) return;
      if (have.has(name.toLowerCase())) { existing += 1; return; }
      const row = insertRow(db, 'school_class_levels', { school_id: schoolId, name, order: stage + 1, cycle: isNursery ? 'nursery' : 'primary', language: lang, is_final: stage === 8 });
      have.set(name.toLowerCase(), row);
      created.push(row);
    });
  }
  return { created, existing };
}

/** Lazy and idempotent: a basic school always has the ladder of each of its sections' languages. */
export function ensureLevelsForSchool(db: Ctx['db'], schoolId: string): void {
  const kind = schoolKind(db, schoolId);
  if (!kind) return;
  for (const lang of languages(db, schoolId)) {
    if (one(db, "SELECT id FROM school_class_levels WHERE school_id = ? AND language IN ('', ?) LIMIT 1", schoolId, lang)) continue;
    ensureDefaultLevels(db, schoolId, [lang], kind !== 'primary', kind !== 'nursery');
  }
}

export function findLevelForClassName(db: Ctx['db'], schoolId: string, name: string): { level: Row; stream: string } | null {
  const p = parseBasicClassName(name);
  if (!p) return null;
  const levels = all(db, 'SELECT * FROM school_class_levels WHERE school_id = ?', schoolId);
  const wanted = LADDER[p.language][p.stage].toLowerCase();
  const byName = levels.find((l) => str(l.name).toLowerCase() === wanted);
  if (byName) return { level: byName, stream: p.stream };
  const same = levels.filter((l) => Number(l.order) === p.stage + 1 && ['', p.language].includes(str(l.language)));
  return same.length === 1 ? { level: same[0], stream: p.stream } : null;
}

export const composeClassName = (levelName: string, stream: string) => `${levelName} ${cleanStream(stream)}`.trim();

function serializeLevel(l: Row) {
  return { cycle: str(l.cycle), id: uuidOut(l.id), is_final: bool(l.is_final), language: str(l.language), name: str(l.name), order: Number(l.order) };
}

function listLevels(ctx: Ctx) {
  const { db } = ctx;
  ensureLevelsForSchool(db, school(ctx));
  const sections = all(db, 'SELECT id, name FROM sub_schools WHERE school_id = ?', school(ctx));
  const body = all(db, 'SELECT * FROM school_class_levels WHERE school_id = ? ORDER BY "order", name', school(ctx)).map((l) => ({
    ...serializeLevel(l),
    classes: Number((one(db, 'SELECT COUNT(*) AS n FROM school_classes WHERE level_id = ?', l.id) as Row).n),
    pupils: Number((one(db, 'SELECT COUNT(*) AS n FROM students_student WHERE school_class_id IN (SELECT id FROM school_classes WHERE level_id = ?)', l.id) as Row).n),
    sections: sections.filter((s) => !l.language || sectionLanguage(db, school(ctx), str(s.name)) === l.language).map((s) => String(uuidOut(s.id))),
  }));
  return { status: 200, body };
}

function levelName(ctx: Ctx, existing?: Row): { error?: ReturnType<typeof badRequest>; name?: string } {
  const raw = ctx.body && 'name' in ctx.body ? str(ctx.body.name) : str(existing?.name);
  const name = raw.split(/\s+/).filter(Boolean).join(' ');
  if (!name) return { error: badRequest({ name: ['Give the level a name.'] }) };
  const clash = one(ctx.db, 'SELECT id FROM school_class_levels WHERE school_id = ? AND lower(name) = lower(?)' + (existing ? ' AND id <> ?' : ''), ...[school(ctx), name, ...(existing ? [existing.id] : [])]);
  return clash ? { error: badRequest({ name: ['This school already has a level with that name.'] }) } : { name };
}

function createLevel(ctx: Ctx) {
  if (!head(ctx)) return forbidden('Only the head of the school can manage levels.');
  const n = levelName(ctx);
  if (n.error) return n.error;
  const b = ctx.body ?? {};
  const top = Number((one(ctx.db, 'SELECT MAX("order") AS m FROM school_class_levels WHERE school_id = ?', school(ctx)) as Row).m ?? 0);
  const cycle = str(b.cycle) || 'primary';
  if (!['nursery', 'primary'].includes(cycle)) return badRequest({ cycle: [`"${cycle}" is not a valid choice.`] });
  const row = insertRow(ctx.db, 'school_class_levels', { school_id: school(ctx), name: n.name, order: b.order ?? top + 1, cycle, language: str(b.language), is_final: b.is_final === true });
  return { status: 201, body: serializeLevel(row) };
}

const mine = (ctx: Ctx) => one(ctx.db, 'SELECT * FROM school_class_levels WHERE id = ? AND school_id = ?', uuidIn(ctx.params.id), school(ctx));

function patchLevel(ctx: Ctx) {
  if (!head(ctx)) return forbidden('Only the head of the school can manage levels.');
  const l = mine(ctx);
  if (!l) return notFound();
  const n = levelName(ctx, l);
  if (n.error) return n.error;
  const b = ctx.body ?? {};
  const sets: Record<string, unknown> = { name: n.name };
  if ('order' in b) sets.order = Number(b.order);
  if ('cycle' in b) sets.cycle = str(b.cycle);
  if ('language' in b) sets.language = str(b.language);
  if ('is_final' in b) sets.is_final = b.is_final ? 1 : 0;
  let renamed = 0;
  ctx.db.transaction(() => {
    const keys = Object.keys(sets);
    ctx.db.prepare(`UPDATE school_class_levels SET ${keys.map((k) => `"${k}" = ?`).join(', ')}, updated_at = ? WHERE id = ?`).run(...keys.map((k) => sets[k] as never), nowStamp(), l.id);
    if (n.name !== l.name) {
      for (const c of all(ctx.db, 'SELECT * FROM school_classes WHERE level_id = ?', l.id)) {
        const next = composeClassName(n.name as string, str(c.stream));
        if (next === c.name || one(ctx.db, 'SELECT id FROM school_classes WHERE school_id = ? AND name = ? AND id <> ?', school(ctx), next, c.id)) continue;
        ctx.db.prepare('UPDATE school_classes SET name = ?, updated_at = ? WHERE id = ?').run(next, nowStamp(), c.id);
        ctx.db.prepare('UPDATE students_student SET student_class = ?, class_level = ? WHERE school_class_id = ?').run(next, next, c.id);
        renamed += 1;
      }
    }
  })();
  return { status: 200, body: { ...serializeLevel(mine(ctx) as Row), classes_renamed: renamed } };
}

function deleteLevel(ctx: Ctx) {
  if (!head(ctx)) return forbidden('Only the head of the school can manage levels.');
  const l = mine(ctx);
  if (!l) return { status: 404, body: { detail: 'Level not found.' } };
  const used = Number((one(ctx.db, 'SELECT COUNT(*) AS n FROM school_classes WHERE level_id = ?', l.id) as Row).n);
  if (used) return badRequest({ detail: `${l.name} still has ${used} class(es). Move or delete them first.` });
  ctx.db.prepare('DELETE FROM school_class_levels WHERE id = ?').run(l.id);
  return { status: 204, body: null };
}

function seed(ctx: Ctx) {
  if (!head(ctx)) return forbidden('Only the head of the school can manage levels.');
  const kind = schoolKind(ctx.db, school(ctx));
  const b = ctx.body ?? {};
  const asked = (Array.isArray(b.languages) ? b.languages : []).filter((x: unknown) => x === 'en' || x === 'fr');
  const flag = (k: string, d: boolean) => (k in b ? b[k] === true || b[k] === 'true' : d);
  const r = ensureDefaultLevels(ctx.db, school(ctx), asked.length ? asked : languages(ctx.db, school(ctx)), flag('nursery', kind !== 'primary'), flag('primary', kind !== 'nursery'));
  return { status: r.created.length ? 201 : 200, body: { created: r.created.map(serializeLevel), existing: r.existing } };
}

function reorder(ctx: Ctx) {
  if (!head(ctx)) return forbidden('Only the head of the school can manage levels.');
  const ids = ctx.body?.ids;
  if (!Array.isArray(ids) || !ids.length) return badRequest({ detail: 'Give the level ids in the new order.' });
  ctx.db.transaction(() => ids.forEach((id: string, i: number) => ctx.db.prepare('UPDATE school_class_levels SET "order" = ?, updated_at = ? WHERE id = ? AND school_id = ?').run(i + 1, nowStamp(), uuidIn(id), school(ctx))))();
  return { status: 200, body: all(ctx.db, 'SELECT * FROM school_class_levels WHERE school_id = ? ORDER BY "order", name', school(ctx)).map(serializeLevel) };
}

function assignLevel(ctx: Ctx) {
  if (!['SCHOOL_ADMIN', 'SUB_ADMIN'].includes(String(ctx.user?.role))) return forbidden();
  const c = one(ctx.db, 'SELECT * FROM school_classes WHERE id = ? AND school_id = ?', uuidIn(ctx.params.id), school(ctx));
  if (!c) return { status: 404, body: { detail: 'Class not found.' } };
  const level = one(ctx.db, 'SELECT * FROM school_class_levels WHERE id = ? AND school_id = ?', uuidIn(ctx.body?.level), school(ctx));
  if (!level) return badRequest({ detail: 'Pick one of your levels.' });
  const stream = ctx.body && 'stream' in ctx.body ? cleanStream(ctx.body.stream) : parseBasicClassName(str(c.name))?.stream ?? '';
  if (one(ctx.db, 'SELECT id FROM school_classes WHERE school_id = ? AND level_id = ? AND lower(stream) = lower(?) AND id <> ?', school(ctx), level.id, stream, c.id)) {
    return badRequest({ detail: `${composeClassName(str(level.name), stream)} already exists. Pick another letter.` });
  }
  ctx.db.prepare('UPDATE school_classes SET level_id = ?, stream = ?, cycle = ?, updated_at = ? WHERE id = ?').run(level.id, stream, level.cycle, nowStamp(), c.id);
  return { status: 200, body: serializeClass(ctx.db, one(ctx.db, 'SELECT * FROM school_classes WHERE id = ?', c.id) as Row) };
}

export function registerLevels(router: Router): void {
  router.get('/schools/hierarchy/levels/', listLevels);
  router.post('/schools/hierarchy/levels/', createLevel);
  router.post('/schools/hierarchy/levels/seed/', seed);
  router.post('/schools/hierarchy/levels/reorder/', reorder);
  router.patch('/schools/hierarchy/levels/{id}/', patchLevel);
  router.delete('/schools/hierarchy/levels/{id}/', deleteLevel);
  router.post('/schools/hierarchy/classes/{id}/assign-level/', assignLevel);
}
