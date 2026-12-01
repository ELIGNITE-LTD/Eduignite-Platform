import crypto from 'node:crypto';
import { hashPassword } from '../auth/password';
import { generateSchoolUserMatricule } from '../domain/matricule';
import { insertRow, nowStamp } from '../db/rows';
import { badRequest, forbidden } from '../http/drf';
import type { Ctx, Router } from '../http/server';
import { uuidIn, type Row } from '../serializers/common';
import { serializeUser } from './lists';

/**
 * Staff accounts, offline. Port of UserCreateSerializer for the school-scoped roles: the principal makes sub-admins, teachers, bursars
 * and librarians; a sub-admin makes the last three. The matricule is issued the way the cloud issues it. The cloud mails an activation
 * link; offline there is no mail, so a temporary password is made (or the one given is used) and shown once to the principal.
 */
const BY_PRINCIPAL = ['SUB_ADMIN', 'TEACHER', 'BURSAR', 'LIBRARIAN'];
const BY_SUB_ADMIN = ['TEACHER', 'BURSAR', 'LIBRARIAN'];
const one = (db: Ctx['db'], sql: string, ...a: unknown[]) => db.prepare(sql).get(...a) as Row | undefined;

function tempPassword(): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  return Array.from(crypto.randomBytes(8), (b) => alphabet[b % alphabet.length]).join('');
}

function createUser(ctx: Ctx) {
  const { db, user, body } = ctx;
  if (user?.role !== 'SCHOOL_ADMIN' && user?.role !== 'SUB_ADMIN') return forbidden('Only the principal or a sub-admin can create accounts.');
  const role = String(body?.role ?? '');
  const allowed = user.role === 'SCHOOL_ADMIN' ? BY_PRINCIPAL : BY_SUB_ADMIN;
  if (!allowed.includes(role)) {
    return badRequest({ role: user.role === 'SCHOOL_ADMIN' ? 'School admins can only create sub-admin, teacher, bursar, librarian, or parent accounts.' : 'Sub-admins can only create teacher, bursar, librarian, or parent accounts.' });
  }
  const name = String(body?.name ?? '').trim();
  if (!name) return badRequest({ name: 'This field is required.' });
  const email = String(body?.email ?? '').trim();
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return badRequest({ email: 'Enter a valid email address.' });
  if (email && one(db, 'SELECT 1 FROM users WHERE lower(email) = lower(?)', email)) return badRequest({ email: 'A user with this email already exists.' });
  const password = String(body?.password ?? '');
  if (password || body?.password_confirm) {
    if (password !== String(body?.password_confirm ?? '')) return badRequest({ password_confirm: 'Passwords do not match.' });
    if (password.length < 8) return badRequest({ password: 'This password is too short. It must contain at least 8 characters.' });
  }
  let klass: Row | undefined;
  if (body?.class_master_for) {
    klass = one(db, 'SELECT * FROM school_classes WHERE id = ? AND school_id = ?', uuidIn(body.class_master_for), user.school_id);
    if (!klass) return badRequest({ class_master_for: 'Selected class must belong to the chosen school.' });
    if (role !== 'TEACHER' && role !== 'SUB_ADMIN') return badRequest({ class_master_for: 'Only teaching or academic leadership roles can be linked as class masters.' });
  }
  const assignments: string[] = [];
  const asked: unknown[] = Array.isArray(body?.teaching_assignments) ? body.teaching_assignments : [];
  if (asked.length) {
    if (role !== 'TEACHER') return badRequest({ teaching_assignments: 'Only teacher accounts can receive subject teaching assignments.' });
    for (const raw of new Set(asked.map((a) => uuidIn(a)))) {
      const link = one(db, 'SELECT cs.*, c.school_id AS cschool FROM grades_classsubject cs JOIN school_classes c ON c.id = cs.school_class_id WHERE cs.id = ?', raw);
      if (!link) return badRequest({ teaching_assignments: 'One or more selected teaching assignments could not be found.' });
      if (link.cschool !== user.school_id) return badRequest({ teaching_assignments: 'All selected subjects must belong to the chosen school.' });
      if (link.teacher_id) return badRequest({ teaching_assignments: 'Some selected subjects already have a teacher assigned. Please remove the existing teacher first, then try again.' });
      assignments.push(String(link.id));
    }
  }
  const plain = password || tempPassword();
  const hash = hashPassword(plain);
  let created!: Row;
  db.transaction(() => {
    const matricule = generateSchoolUserMatricule(db, String(user.school_id), role);
    const mail = email || `${matricule.toLowerCase()}@school.eduignite.local`;
    const row = insertRow(db, 'users', {
      matricule, name, email: mail, phone: String(body?.phone ?? ''), whatsapp: String(body?.whatsapp ?? ''), role, school_id: user.school_id,
      sub_school_id: body?.sub_school ? uuidIn(body.sub_school) : null, gender: String(body?.gender ?? ''), job_title: String(body?.job_title ?? ''),
      hire_date: body?.hire_date || null, employment_type: body?.employment_type || undefined, password: hash, is_active: true, is_staff: true, is_license_paid: true,
    });
    created = one(db, 'SELECT * FROM users WHERE id = ?', row.id) as Row;
    if (klass) db.prepare('UPDATE school_classes SET class_master_id = ?, updated_at = ? WHERE id = ?').run(created.id, nowStamp(), klass.id);
    for (const id of assignments) db.prepare('UPDATE grades_classsubject SET teacher_id = ?, modified = ? WHERE id = ?').run(created.id, nowStamp(), id);
  })();
  return { status: 201, body: { ...serializeUser(db, created), temporary_password: password ? undefined : plain } };
}

export function registerStaff(router: Router): void {
  router.post('/users/', createUser);
}
