import type { Db } from '../db/connection';
import { pageParams, paginated } from '../http/drf';
import type { Ctx, Router } from '../http/server';
import { bool, dec, iso, str, strOrNull, uuidOut, type Row } from '../serializers/common';
import { serializeSettings, settingsRow } from '../serializers/school';
import { staticBody } from '../contract';

const mySchool = (ctx: Ctx) => String(ctx.user?.school_id ?? '');

interface ListSpec {
  path: string;
  table: string;
  order: string;
  /** Extra conditions after the school scope, using the query string. */
  filter?: (ctx: Ctx) => { sql: string; args: unknown[] } | null;
  serialize: (db: Db, row: Row, ctx: Ctx) => Row;
  /** How rows are scoped to the school. Default: the table's own school_id column. */
  scope?: (ctx: Ctx) => { sql: string; args: unknown[] };
}

/** A DRF-style paginated list, scoped to the signed-in person's school. */
function list(router: Router, spec: ListSpec): void {
  router.get(spec.path, (ctx) => {
    const { size, offset } = pageParams(ctx);
    const scope = spec.scope ? spec.scope(ctx) : { sql: 'school_id = ?', args: [mySchool(ctx)] };
    const where = [scope.sql];
    const args: unknown[] = [...scope.args];
    const extra = spec.filter?.(ctx);
    if (extra) { where.push(extra.sql); args.push(...extra.args); }
    const clause = where.join(' AND ');
    const total = (ctx.db.prepare(`SELECT COUNT(*) AS n FROM "${spec.table}" WHERE ${clause}`).get(...args) as { n: number }).n;
    const rows = ctx.db.prepare(`SELECT * FROM "${spec.table}" WHERE ${clause} ORDER BY ${spec.order} LIMIT ? OFFSET ?`).all(...args, size, offset) as Row[];
    return { status: 200, body: paginated(ctx, total, rows.map((r) => spec.serialize(ctx.db, r, ctx))) };
  });
}

const one = <T>(db: Db, sql: string, ...args: unknown[]) => db.prepare(sql).get(...args) as T | undefined;
const count = (db: Db, sql: string, ...args: unknown[]) => (db.prepare(sql).get(...args) as { n: number }).n;

export function serializeSubSchool(db: Db, s: Row, withClasses = true): Row {
  const classes = db.prepare('SELECT * FROM school_classes WHERE sub_school_id = ? ORDER BY name').all(s.id) as Row[];
  return {
    classes: withClasses ? classes.map((c) => ({
      class_master: uuidOut(c.class_master_id),
      class_master_name: str(one<Row>(db, 'SELECT name FROM users WHERE id = ?', c.class_master_id)?.name),
      id: uuidOut(c.id), name: str(c.name), total_students: count(db, 'SELECT COUNT(*) AS n FROM students_student WHERE school_class_id = ?', c.id),
    })) : undefined,
    created_at: iso(s.created_at), id: uuidOut(s.id), is_system_managed: bool(s.is_system_managed), name: str(s.name), school: str(s.school_id),
    total_classes: classes.length,
    total_staff: count(db, "SELECT COUNT(*) AS n FROM users WHERE sub_school_id = ? AND role NOT IN ('STUDENT','PARENT')", s.id),
    total_subjects: count(db, 'SELECT COUNT(*) AS n FROM grades_classsubject WHERE school_class_id IN (SELECT id FROM school_classes WHERE sub_school_id = ?)', s.id),
    updated_at: iso(s.updated_at), vice_principal: uuidOut(s.vice_principal_id), vice_principal_user: null,
  };
}

export function serializeUser(db: Db, u: Row): Row {
  const school = one<Row>(db, 'SELECT name FROM schools WHERE id = ?', u.school_id);
  const student = one<Row>(db, 'SELECT student_class FROM students_student WHERE user_id = ?', u.id);
  return {
    avatar: strOrNull(u.avatar), date_joined: iso(u.date_joined), draft_delete_after: iso(u.draft_delete_after), draft_reason: str(u.draft_reason),
    draft_reminder_count: Number(u.draft_reminder_count ?? 0), drafted_at: iso(u.drafted_at), email: str(u.email), employment_type: str(u.employment_type),
    id: uuidOut(u.id), is_active: bool(u.is_active), is_drafted: bool(u.is_drafted), is_license_paid: bool(u.is_license_paid),
    is_platform_executive: false, is_school_admin: u.role === 'SCHOOL_ADMIN', is_suspended: false, matricule: str(u.matricule), name: str(u.name),
    phone: strOrNull(u.phone), role: str(u.role), school_id: str(u.school_id), school_name: str(school?.name), student_class: str(student?.student_class),
    subjects_taught: [], suspended_until: null, suspension_reason: '', whatsapp: strOrNull(u.whatsapp),
  };
}

export function serializeAnnouncement(db: Db, a: Row, ctx: Ctx): Row {
  const sender = one<Row>(db, 'SELECT name, role, avatar FROM users WHERE id = ?', a.sender_id);
  const targets: Record<string, string> = Object.fromEntries((staticBody('announcement_audiences').targets as Array<{ value: string; label: string }>).map((t) => [t.value, t.label]));
  return {
    can_manage: ctx.user?.role === 'SCHOOL_ADMIN' || a.sender_id === ctx.user?.id, content: str(a.content), created_at: iso(a.created_at), id: Number(a.id),
    is_pinned: bool(a.is_pinned), is_read: false, scope: 'school', sender: uuidOut(a.sender_id), sender_avatar: strOrNull(sender?.avatar),
    sender_name: str(sender?.name), sender_role: str(sender?.role), target: str(a.target), target_display: targets[String(a.target)] ?? str(a.target),
    target_school: null, target_school_name: null, title: str(a.title), view_count: Number(a.view_count ?? 0),
  };
}

export function registerLists(router: Router): void {
  // School and settings
  router.get('/schools/settings/{id}/', ({ db, user, params }) => {
    if (params.id !== String(user?.school_id)) return { status: 403, body: { detail: 'You do not have permission to perform this action.' } };
    const s = settingsRow(db, params.id);
    return s ? { status: 200, body: serializeSettings(s) } : { status: 404, body: { detail: 'Not found.' } };
  });
  list(router, { path: '/schools/settings/', table: 'school_settings', order: 'id', serialize: (_db, r) => serializeSettings(r) });
  list(router, {
    path: '/schools/schools/', table: 'schools', order: 'name', scope: (ctx) => ({ sql: 'id = ?', args: [mySchool(ctx)] }),
    serialize: (_db, s) => ({
      division: str(s.division), draft_delete_after: iso(s.draft_delete_after), draft_reason: str(s.draft_reason), draft_reminder_count: Number(s.draft_reminder_count ?? 0),
      drafted_at: iso(s.drafted_at), education_category: str(s.education_category), email: str(s.email), id: str(s.id), is_drafted: bool(s.is_drafted),
      location: str(s.location), logo: strOrNull(s.logo), matricule: str(s.matricule), name: str(s.name), phone: str(s.phone), principal: str(s.principal),
      region: str(s.region), school_kind: null, school_type: str(s.school_type), short_name: str(s.short_name), status: str(s.status),
      student_count: Number(s.student_count ?? 0), subscription: { amount: 0, currency: 'XAF', effective_state: 'active', expires_on: null, free_until: null, status: 'active' },
      subsystem: str(s.subsystem), teacher_count: Number(s.teacher_count ?? 0),
    }),
  });

  // Sections
  router.get('/schools/{id}/sub-schools/', ({ db, user, params }) => {
    if (params.id !== String(user?.school_id)) return { status: 403, body: { detail: 'You do not have permission to perform this action.' } };
    const rows = db.prepare('SELECT * FROM sub_schools WHERE school_id = ? ORDER BY name').all(params.id) as Row[];
    return { status: 200, body: rows.map((s) => serializeSubSchool(db, s)) };
  });
  list(router, { path: '/schools/hierarchy/sub-schools/', table: 'sub_schools', order: 'name', serialize: (db, s) => serializeSubSchool(db, s, true) });

  // Subjects, by class and overall
  list(router, {
    path: '/schools/hierarchy/subjects/', table: 'grades_classsubject', order: 'created',
    scope: (ctx) => ({ sql: 'school_class_id IN (SELECT id FROM school_classes WHERE school_id = ?)', args: [mySchool(ctx)] }),
    serialize: (db, cs) => {
      const subject = one<Row>(db, 'SELECT * FROM grades_subject WHERE id = ?', cs.subject_id) ?? {};
      const klass = one<Row>(db, 'SELECT * FROM school_classes WHERE id = ?', cs.school_class_id) ?? {};
      const sub = klass.sub_school_id ? one<Row>(db, 'SELECT id, name FROM sub_schools WHERE id = ?', klass.sub_school_id) : undefined;
      const teacher = cs.teacher_id ? one<Row>(db, 'SELECT name FROM users WHERE id = ?', cs.teacher_id) : undefined;
      return {
        class_name: str(klass.name), coefficient: dec(subject.coefficient) ?? '1.00', created: iso(cs.created), display_name: str(subject.name), id: uuidOut(cs.id),
        modified: iso(cs.modified), school_class: uuidOut(cs.school_class_id), sub_school: { id: uuidOut(sub?.id) ?? '', name: str(sub?.name) }, subject: uuidOut(cs.subject_id),
        subject_code: str(subject.code), subject_name: str(subject.name), teacher: uuidOut(cs.teacher_id) ?? '', teacher_name: str(teacher?.name), type: str(cs.type),
      };
    },
  });
  list(router, {
    path: '/grades/subjects/', table: 'grades_subject', order: 'name',
    serialize: (_db, s) => ({ code: str(s.code), coefficient: dec(s.coefficient) ?? '1.00', id: uuidOut(s.id), is_active: bool(s.is_active), level: str(s.level), name: str(s.name), school: str(s.school_id), teacher: uuidOut(s.teacher_id) }),
  });

  // People
  list(router, { path: '/users/', table: 'users', order: 'name', serialize: (db, u) => serializeUser(db, u) });
  list(router, {
    path: '/schools/hierarchy/staff/', table: 'users', order: 'name', filter: () => ({ sql: "role NOT IN ('STUDENT','PARENT')", args: [] }),
    serialize: (_db, u) => ({ email: str(u.email), id: uuidOut(u.id), matricule: str(u.matricule), name: str(u.name), profile_image: strOrNull(u.avatar), role: str(u.role), sub_school: uuidOut(u.sub_school_id) }),
  });

  // Money, notices, registers
  list(router, {
    path: '/fees/fee-structures/', table: 'fees_feestructure', order: 'name',
    serialize: (db, f) => serializeFee(db, f),
  });
  list(router, { path: '/announcements/announcements/', table: 'announcements_announcement', order: 'created_at DESC', serialize: (db, a, ctx) => serializeAnnouncement(db, a, ctx) });
  router.get('/announcements/announcements/my_announcements/', (ctx) => {
    const rows = ctx.db.prepare('SELECT * FROM announcements_announcement WHERE school_id = ? ORDER BY created_at DESC LIMIT 100').all(mySchool(ctx)) as Row[];
    return { status: 200, body: rows.map((a) => serializeAnnouncement(ctx.db, a, ctx)) };
  });
  router.get('/announcements/announcements/audiences/', () => ({ status: 200, body: staticBody('announcement_audiences') }));
}

/** A fee structure the way the cloud API shows it. */
export function serializeFee(db: Ctx['db'], f: Row) {
  const klass = f.school_class_id ? one<Row>(db, 'SELECT name FROM school_classes WHERE id = ?', f.school_class_id) : undefined;
  const sub = f.sub_school_id ? one<Row>(db, 'SELECT name FROM sub_schools WHERE id = ?', f.sub_school_id) : undefined;
  return {
    academic_year: str(f.academic_year), amount: dec(f.amount) ?? '0.00', created: iso(f.created), currency: str(f.currency), description: strOrNull(f.description), due_date: strOrNull(f.due_date),
    id: uuidOut(f.id), is_mandatory: bool(f.is_mandatory), name: str(f.name), role: str(f.role), school: str(f.school_id), school_class: uuidOut(f.school_class_id) ?? '',
    school_class_name: str(klass?.name), sub_school: uuidOut(f.sub_school_id), sub_school_name: str(sub?.name),
  };
}
