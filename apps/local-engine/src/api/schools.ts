import { forbidden, notFound, paginated, pageParams } from '../http/drf';
import type { Router } from '../http/server';
import type { Row } from '../serializers/common';
import { uuidIn } from '../serializers/common';
import { schoolDetail, serializeClass } from '../serializers/school';
import { serializeStudent } from '../serializers/student';

/** The school the signed-in person belongs to. The engine holds one school, but every query is still scoped by it. */
function mySchool(user: Row): string {
  return String(user.school_id ?? '');
}

export function registerSchools(router: Router): void {
  router.get('/schools/schools/{id}/', ({ db, user, params }) => {
    if (params.id !== mySchool(user as Row)) return forbidden();
    const s = db.prepare('SELECT * FROM schools WHERE id = ?').get(params.id) as Row | undefined;
    return s ? { status: 200, body: schoolDetail(db, s) } : notFound();
  });

  // Specific routes first: '/schools/hierarchy/classes/' must not be read as a school called "hierarchy".
  router.get('/schools/hierarchy/classes/', (ctx) => {
    const { db, user } = ctx;
    const { size, offset } = pageParams(ctx);
    const school = mySchool(user as Row);
    const total = (db.prepare('SELECT COUNT(*) AS n FROM school_classes WHERE school_id = ?').get(school) as { n: number }).n;
    const rows = db.prepare('SELECT * FROM school_classes WHERE school_id = ? ORDER BY name LIMIT ? OFFSET ?').all(school, size, offset) as Row[];
    return { status: 200, body: paginated(ctx, total, rows.map((c) => serializeClass(db, c))) };
  });

  router.get('/schools/{id}/classes/', ({ db, user, params }) => {
    if (params.id !== mySchool(user as Row)) return forbidden();
    const rows = db.prepare('SELECT * FROM school_classes WHERE school_id = ? ORDER BY name').all(params.id) as Row[];
    return { status: 200, body: rows.map((c) => serializeClass(db, c)) };
  });

  router.get('/students/students/', (ctx) => {
    const { db, user, query } = ctx;
    const { size, offset } = pageParams(ctx);
    const where = ['school_id = ?'];
    const args: unknown[] = [mySchool(user as Row)];
    const klass = query.get('school_class') ?? query.get('school_class_id');
    if (klass) { where.push('school_class_id = ?'); args.push(uuidIn(klass)); }
    const search = query.get('search');
    if (search) {
      where.push('(name LIKE ? OR admission_number LIKE ? OR matricule LIKE ?)');
      args.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }
    const clause = where.join(' AND ');
    const total = (db.prepare(`SELECT COUNT(*) AS n FROM students_student WHERE ${clause}`).get(...args) as { n: number }).n;
    const rows = db.prepare(`SELECT * FROM students_student WHERE ${clause} ORDER BY name LIMIT ? OFFSET ?`).all(...args, size, offset) as Row[];
    return { status: 200, body: paginated(ctx, total, rows.map((s) => serializeStudent(db, s))) };
  });

  router.get('/students/students/{id}/', ({ db, user, params }) => {
    const s = db.prepare('SELECT * FROM students_student WHERE id = ? AND school_id = ?').get(uuidIn(params.id), mySchool(user as Row)) as Row | undefined;
    return s ? { status: 200, body: serializeStudent(db, s) } : notFound();
  });
}
