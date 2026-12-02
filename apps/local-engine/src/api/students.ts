import { hashPassword } from '../auth/password';
import type { Db } from '../db/connection';
import { insertRow, newId, nowStamp } from '../db/rows';
import { generateSchoolUserMatricule } from '../domain/matricule';
import { badRequest, forbidden, notFound } from '../http/drf';
import type { Ctx, Router } from '../http/server';
import { str, uuidIn, type Row } from '../serializers/common';
import { serializeStudentDetail } from '../serializers/student';

const ADMINS = ['SCHOOL_ADMIN', 'SUB_ADMIN'];
const GENDERS = ['male', 'female', 'other'];
const one = <T>(db: Db, sql: string, ...args: unknown[]) => db.prepare(sql).get(...args) as T | undefined;

/** Only the words in the class name decide the section (port of keyword_section): "Form 3 Science" is Science. */
export function keywordSection(name: string): string | null {
  const label = name.toLowerCase();
  if (label.includes('bilingual')) return 'Bilingual';
  if (label.includes('technical')) return 'Technical';
  if (label.includes('science')) return 'Science';
  if (/\barts?\b/.test(label)) return 'Arts';
  if (label.includes('commercial') || label.includes('commerce')) return 'Commercial';
  if (label.includes('french') || label.includes('francophone')) return 'French Section';
  if (label.includes('english') || label.includes('anglophone')) return 'English Section';
  return null;
}

/** For a class that is not registered, the level a free-typed class name most likely means. */
export function inferClassLevel(studentClass: string): string {
  const label = studentClass.trim().toLowerCase();
  if (label.includes('upper sixth') || label.includes('upper 6') || label.includes('uppersixth')) return 'Upper Sixth';
  if (label.includes('lower sixth') || label.includes('lower 6') || label.includes('lowersixth')) return 'Lower Sixth';
  const m = /form\s*([1-5])/.exec(label);
  return m ? `Form ${m[1]}` : 'Form 1';
}

function nextAdmissionNumber(db: Db, schoolId: string): string {
  const rows = db.prepare('SELECT admission_number FROM students_student WHERE school_id = ?').all(schoolId) as Row[];
  let counter = Math.max(0, ...rows.map((r) => (/^\d+$/.test(String(r.admission_number)) ? Number(r.admission_number) : 0))) + 1;
  for (;;) {
    const candidate = String(counter).padStart(4, '0');
    if (!one(db, 'SELECT 1 FROM students_student WHERE school_id = ? AND admission_number = ?', schoolId, candidate)) return candidate;
    counter += 1;
  }
}

function findClass(db: Db, schoolId: string, body: any): Row | undefined {
  if (body.school_class) {
    const byId = one<Row>(db, 'SELECT * FROM school_classes WHERE id = ? AND school_id = ?', uuidIn(body.school_class), schoolId);
    if (byId) return byId;
  }
  const name = String(body.student_class ?? '').trim();
  return name ? one<Row>(db, 'SELECT * FROM school_classes WHERE school_id = ? AND lower(name) = lower(?)', schoolId, name) : undefined;
}

function createStudent(ctx: Ctx) {
  const { db, user, body } = ctx;
  if (!ADMINS.includes(String(user?.role))) return forbidden('Only school administrators and sub-admins can register students.');
  const schoolId = String(user?.school_id ?? '');
  if (!schoolId) return badRequest({ school: 'Your account is not linked to a school.' });

  const name = String(body?.name || [body?.first_name, body?.last_name].map((p) => String(p ?? '').trim()).filter(Boolean).join(' ')).trim();
  if (!name) return badRequest({ name: 'Provide the student full name.' });
  const klass = findClass(db, schoolId, body ?? {});
  if (!klass && !String(body?.student_class ?? '').trim()) return badRequest({ student_class: 'Provide a class name or select a registered class.' });
  const gender = body?.gender || 'other';
  if (!GENDERS.includes(gender)) return badRequest({ gender: `"${gender}" is not a valid choice.` });
  const admission = String(body?.admission_number ?? '').trim();
  if (admission && one(db, 'SELECT 1 FROM students_student WHERE school_id = ? AND admission_number = ?', schoolId, admission)) {
    return badRequest({ admission_number: 'A student with this admission number already exists in this school.' });
  }
  const createLogin = body?.create_login !== false;
  const matricule = generateSchoolUserMatricule(db, schoolId, 'STUDENT');
  let email = String(body?.email ?? '').trim();
  if (email && one(db, 'SELECT 1 FROM users WHERE email = ?', email)) return badRequest({ email: 'A user with this email already exists.' });
  if (createLogin && !email) email = `${matricule.toLowerCase()}@students.eduignite.local`;
  const password = String(body?.password ?? '');
  if (password && password.length < 8) return badRequest({ password: 'Ensure this field has at least 8 characters.' });

  const createParent = Boolean(body?.create_parent_account);
  const guardianName = String(body?.guardian_name ?? '').trim();
  const guardianPhone = String(body?.guardian_phone ?? '').trim();
  const guardianWhatsapp = String(body?.guardian_whatsapp ?? '').trim();
  const parentName = String(body?.parent_name ?? '').trim() || guardianName;
  if (createParent && !parentName) return badRequest({ parent_name: 'Parent name is required when creating a parent account.' });

  const studentClass = klass ? str(klass.name) : String(body.student_class).trim();
  const sub = klass?.sub_school_id ? one<Row>(db, 'SELECT name FROM sub_schools WHERE id = ?', klass.sub_school_id) : undefined;
  const classLevel = klass ? str(klass.name) : String(body?.class_level ?? '').trim() || inferClassLevel(studentClass);
  const section = (klass ? keywordSection(str(klass.name)) : null) ?? (String(body?.section ?? '').trim() || (klass ? str(sub?.name) || 'General' : 'General'));

  let studentId = '';
  let parentMatricule: string | null = null;
  db.transaction(() => {
    let userId: string | null = null;
    if (createLogin) {
      userId = String(insertRow(db, 'users', {
        matricule, name, email, role: 'STUDENT', phone: body?.phone || null, whatsapp: body?.whatsapp || null, school_id: schoolId,
        password: password ? hashPassword(password) : '!pending_activation', is_active: true,
      }).id);
    }
    studentId = String(insertRow(db, 'students_student', {
      user_id: userId, school_id: schoolId, school_class_id: klass?.id ?? null, name, matricule: createLogin ? null : matricule,
      admission_number: admission || nextAdmissionNumber(db, schoolId), admission_date: body?.admission_date || new Date().toISOString().slice(0, 10),
      gender, class_level: classLevel, student_class: studentClass, section, date_of_birth: body?.date_of_birth || null, place_of_birth: body?.place_of_birth || '',
      guardian_name: guardianName, guardian_phone: guardianPhone, guardian_whatsapp: guardianWhatsapp || null,
    }).id);
    if (guardianName || guardianPhone) {
      let guardianId: string;
      const existing = guardianPhone ? one<Row>(db, 'SELECT id FROM guardians WHERE phone = ?', guardianPhone) : undefined;
      if (existing) guardianId = String(existing.id);
      else guardianId = String(insertRow(db, 'guardians', { name: guardianName || parentName || `${name} Guardian`, phone: guardianPhone, whatsapp: guardianWhatsapp || String(body?.parent_whatsapp ?? ''), email: String(body?.parent_email ?? '') }).id);
      const relationship = ['father', 'mother', 'legal_guardian', 'guardian'].includes(body?.parent_relationship) ? body.parent_relationship : 'legal_guardian';
      insertRow(db, 'student_guardians', { student_id: studentId, guardian_id: guardianId, relationship, is_primary: true, can_pickup: true, emergency_contact: true });
    }
    if (createParent) {
      const pm = generateSchoolUserMatricule(db, schoolId, 'PARENT');
      const parentId = String(insertRow(db, 'users', {
        matricule: pm, name: parentName, email: String(body?.parent_email ?? '').trim() || `${pm.toLowerCase()}@parents.eduignite.local`, role: 'PARENT',
        phone: String(body?.parent_phone ?? '').trim() || guardianPhone || null, whatsapp: String(body?.parent_whatsapp ?? '').trim() || guardianWhatsapp || null,
        school_id: schoolId, password: '!pending_activation', is_active: true,
      }).id);
      insertRow(db, 'students_parentstudentlink', { student_id: studentId, parent_id: parentId, relationship: body?.parent_relationship || 'guardian', is_primary: true });
      parentMatricule = pm;
    }
    db.prepare('UPDATE schools SET student_count = (SELECT COUNT(*) FROM students_student WHERE school_id = ?), updated_at = ? WHERE id = ?').run(schoolId, nowStamp(), schoolId);
  })();

  const row = one<Row>(db, 'SELECT * FROM students_student WHERE id = ?', studentId) as Row;
  return { status: 201, body: serializeStudentDetail(db, row, { student_matricule: matricule, parent_matricule: parentMatricule }) };
}

// ---------- bulk upload (CSV) ----------

function splitLine(line: string, delimiter: string): string[] {
  const cells: string[] = []; let cur = ''; let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i += 1; } else if (ch === '"') quoted = false; else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) { cells.push(cur); cur = ''; } else cur += ch;
  }
  cells.push(cur);
  return cells.map((c) => c.trim());
}

const NAME_COLUMNS = ['name', 'student_name', 'full_name', 'fullname', 'student', 'learner_name', 'nom', 'noms', 'student names'];

/** Rows of a pasted or uploaded list, with or without a header line, in comma, semicolon, tab or pipe form. */
export function readRows(text: string): { index: number; row: Record<string, string> }[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return [];
  const delimiter = [',', ';', '\t', '|'].map((d) => ({ d, n: lines[0].split(d).length })).sort((a, b) => b.n - a.n)[0].d;
  const first = splitLine(lines[0], delimiter).map((c) => c.toLowerCase());
  const known = [...NAME_COLUMNS, 'email', 'phone', 'admission_number', 'guardian_name', 'gender', 'section'];
  const hasHeader = first.some((c) => known.includes(c));
  const header = hasHeader ? first : ['name', 'email', 'phone'];
  return lines.slice(hasHeader ? 1 : 0).map((line, i) => {
    const cells = splitLine(line, delimiter);
    const row: Record<string, string> = {};
    header.forEach((h, k) => { row[h] = cells[k] ?? ''; });
    return { index: i + (hasHeader ? 2 : 1), row };
  });
}

function rowName(row: Record<string, string>): string {
  for (const c of NAME_COLUMNS) if (row[c]?.trim()) return row[c].trim();
  for (const v of Object.values(row)) {
    const t = String(v ?? '').trim();
    if (!t || t.includes('@')) continue;
    const digits = t.replace(/\D/g, '');
    if (digits && digits.length >= Math.max(6, t.length - 2)) continue;
    return t;
  }
  return '';
}

function flatten(body: unknown): string {
  if (!body || typeof body !== 'object') return String(body ?? '');
  return Object.values(body as Record<string, unknown>).map((v) => (Array.isArray(v) ? v.join(' ') : String(v))).join(' | ');
}

function bulkUpload(ctx: Ctx) {
  const { db, user, body } = ctx;
  if (!ADMINS.includes(String(user?.role))) return forbidden('Only school administrators and sub-admins can bulk register students.');
  if (Number(body?.generation_count || body?.count || 0)) return badRequest('Generating activation matricules is not available offline yet. Upload a list with names instead.');
  const text = typeof body?.file === 'string' ? body.file : typeof body?.csv === 'string' ? body.csv : '';
  if (!text.trim()) return badRequest('Provide generation_count to generate matricules or upload a CSV file.');
  const schoolId = String(user?.school_id ?? '');
  const klass = findClass(db, schoolId, body ?? {});
  if (body?.school_class && !klass) return badRequest('Selected class was not found in your school.');
  const studentClass = klass ? str(klass.name) : String(body?.student_class ?? '').trim();
  if (!studentClass) return badRequest('student_class is required for bulk upload.');
  const created: Row[] = []; const failed: Row[] = [];
  for (const { index, row } of readRows(text)) {
    if (!Object.values(row).some((v) => v.trim())) continue;
    const pick = (...keys: string[]) => keys.map((k) => row[k]?.trim()).find(Boolean) ?? '';
    const gender = pick('gender', 'sex').toLowerCase();
    const payload: Record<string, unknown> = {
      school_class: klass ? String(klass.id) : undefined, student_class: studentClass, name: rowName(row), email: pick('email', 'student_email'),
      phone: pick('phone', 'telephone'), whatsapp: pick('whatsapp', 'whatsapp_number'), admission_number: pick('admission_number', 'admission_no'),
      gender: ['male', 'female', 'other'].includes(gender) ? gender : gender.startsWith('m') || gender === 'garçon' ? 'male' : gender.startsWith('f') ? 'female' : 'other',
      date_of_birth: pick('date_of_birth', 'dob') || undefined, place_of_birth: pick('place_of_birth'),
      guardian_name: pick('guardian_name', 'parent_name') || String(body?.guardian_name ?? ''), guardian_phone: pick('guardian_phone', 'parent_phone') || String(body?.guardian_phone ?? ''),
      guardian_whatsapp: pick('guardian_whatsapp', 'parent_whatsapp') || String(body?.guardian_whatsapp ?? ''), admission_date: body?.admission_date,
      class_level: pick('class_level', 'level', 'form') || undefined, section: pick('section', 'department', 'stream') || undefined,
    };
    const r = createStudent({ ...ctx, body: payload }) as { status: number; body: any };
    if (r.status === 201) created.push({ id: r.body.id, name: str(r.body.name ?? payload.name), matricule: str(r.body.matricule ?? r.body.student_matricule), admission_number: str(r.body.admission_number) });
    else failed.push({ row: index, name: payload.name, reason: flatten(r.body) || 'This row failed validation.', errors: r.body });
  }
  const detail = failed.length ? `${created.length} students created. ${failed.length} rows failed.` : `${created.length} students created successfully.`;
  return {
    status: created.length ? 201 : 400,
    body: { created_count: created.length, failed_count: failed.length, created_students: created, failed_rows: failed, detail, activation_sheet_url: `/api/v1/students/students/activation_sheet/?class_name=${studentClass}` },
  };
}

function updateStudent(ctx: Ctx) {
  const { db, user, body, params } = ctx;
  if (!ADMINS.includes(String(user?.role))) return forbidden('Only school administrators and sub-admins can edit students.');
  const row = one<Row>(db, 'SELECT * FROM students_student WHERE id = ? AND school_id = ?', uuidIn(params.id), user?.school_id);
  if (!row) return notFound();
  const sets: Record<string, unknown> = {};
  for (const f of ['guardian_name', 'guardian_phone', 'guardian_whatsapp', 'place_of_birth', 'date_of_birth', 'gender', 'admission_date']) if (body && f in body) sets[f] = body[f] === '' ? null : body[f];
  if (body && 'gender' in body && !GENDERS.includes(body.gender)) return badRequest({ gender: `"${body.gender}" is not a valid choice.` });
  const klass = body && (body.school_class || body.student_class) ? findClass(db, String(user?.school_id), body) : undefined;
  if (klass) {
    const sub = klass.sub_school_id ? one<Row>(db, 'SELECT name FROM sub_schools WHERE id = ?', klass.sub_school_id) : undefined;
    Object.assign(sets, { school_class_id: klass.id, student_class: klass.name, class_level: klass.name, section: keywordSection(str(klass.name)) ?? (str(sub?.name) || 'General') });
  }
  if (body && 'name' in body && String(body.name).trim()) {
    sets.name = String(body.name).trim();
    if (row.user_id) db.prepare('UPDATE users SET name = ? WHERE id = ?').run(sets.name, row.user_id);
  }
  const cols = Object.keys(sets);
  if (cols.length) db.prepare(`UPDATE students_student SET ${cols.map((c) => `"${c}" = ?`).join(', ')}, modified = ? WHERE id = ?`).run(...cols.map((c) => sets[c] as never), nowStamp(), row.id);
  const after = one<Row>(db, 'SELECT * FROM students_student WHERE id = ?', row.id) as Row;
  const klassRow = after.school_class_id ? one<Row>(db, 'SELECT id FROM school_classes WHERE id = ?', after.school_class_id) : undefined;
  return {
    status: 200,
    body: {
      class_level: str(after.class_level), date_of_birth: str(after.date_of_birth), email: str(one<Row>(db, 'SELECT email FROM users WHERE id = ?', after.user_id)?.email), gender: str(after.gender),
      guardian_name: str(after.guardian_name), guardian_phone: str(after.guardian_phone), guardian_whatsapp: after.guardian_whatsapp ?? null, name: str(after.name), phone: null,
      place_of_birth: str(after.place_of_birth), school_class: klassRow ? String(klassRow.id).replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5') : '', section: str(after.section), student_class: str(after.student_class), whatsapp: null,
    },
  };
}

export function registerStudents(router: Router): void {
  router.post('/students/students/', createStudent);
  router.post('/students/students/bulk_upload/', bulkUpload);
  router.post('/schools/{id}/students/', (ctx) => (ctx.params.id === String(ctx.user?.school_id) ? createStudent(ctx) : forbidden()));
  router.get('/students/students/{id}/', ({ db, user, params }) => {
    const s = one<Row>(db, 'SELECT * FROM students_student WHERE id = ? AND school_id = ?', uuidIn(params.id), user?.school_id);
    return s ? { status: 200, body: serializeStudentDetail(db, s) } : notFound();
  });
  router.patch('/students/students/{id}/', updateStudent);
  router.delete('/students/students/{id}/', ({ db, user, params }) => {
    if (!ADMINS.includes(String(user?.role))) return forbidden('Only school administrators and sub-admins can remove students.');
    const s = one<Row>(db, 'SELECT * FROM students_student WHERE id = ? AND school_id = ?', uuidIn(params.id), user?.school_id);
    if (!s) return notFound();
    db.transaction(() => {
      db.prepare('DELETE FROM student_guardians WHERE student_id = ?').run(s.id);
      db.prepare('DELETE FROM students_parentstudentlink WHERE student_id = ?').run(s.id);
      db.prepare('DELETE FROM attendance_attendancerecord WHERE student_id = ?').run(s.id);
      db.prepare('DELETE FROM grades_grade WHERE student_id = ?').run(s.id);
      db.prepare('DELETE FROM students_student WHERE id = ?').run(s.id);
      if (s.user_id) db.prepare('DELETE FROM users WHERE id = ?').run(s.user_id);
      db.prepare('UPDATE schools SET student_count = (SELECT COUNT(*) FROM students_student WHERE school_id = ?) WHERE id = ?').run(user?.school_id, user?.school_id);
    })();
    return { status: 204 };
  });
}

export { newId };
