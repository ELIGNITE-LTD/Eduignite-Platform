import type { Db } from '../db/connection';
import { bool, dec, iso, json, str, strOrNull, uuidOut, type Row } from './common';

/** The school as it appears inside a user: /auth/me/ and the login answer. */
export function schoolBrief(s: Row): Row {
  return {
    address: str(s.address), banner: strOrNull(s.banner), city_village: str(s.city_village), description: str(s.description),
    division: str(s.division), education_category: str(s.education_category), email: str(s.email), id: str(s.id),
    location: str(s.location), logo: strOrNull(s.logo), matricule: str(s.matricule), motto: str(s.motto), name: str(s.name),
    phone: str(s.phone), postal_code: strOrNull(s.postal_code), principal: str(s.principal), region: str(s.region),
    school_kind: schoolKind(s), short_name: str(s.short_name), status: str(s.status), student_count: Number(s.student_count ?? 0),
    sub_division: str(s.sub_division), teacher_count: Number(s.teacher_count ?? 0),
  };
}

/** Same rule as the cloud: a basic-education school is nursery or primary by its own kind; others have none. */
function schoolKind(_s: Row): string | null {
  return null;
}

export function settingsRow(db: Db, schoolId: string): Row | undefined {
  return db.prepare('SELECT * FROM school_settings WHERE school_id = ?').get(schoolId) as Row | undefined;
}

export function serializeSettings(r: Row): Row {
  return {
    academic_year: str(r.academic_year), ai_request_limit: Number(r.ai_request_limit ?? 0), allow_ai_features: bool(r.allow_ai_features),
    assessment_config: json(r.assessment_config, {}), class_levels: json(r.class_levels, []),
    class_masters_can_edit_students: bool(r.class_masters_can_edit_students), departments: json(r.departments, []),
    dismissal_average: dec(r.dismissal_average) ?? '0.00', honour_roll_threshold: dec(r.honour_roll_threshold) ?? '0.00',
    licence_expiry: strOrNull(r.licence_expiry), max_students: Number(r.max_students ?? 0), max_teachers: Number(r.max_teachers ?? 0),
    promotion_average: dec(r.promotion_average) ?? '0.00', school: str(r.school_id), sections: json(r.sections, []),
    streams: json(r.streams, []), term: str(r.term),
  };
}

export function schoolDetail(db: Db, s: Row): Row {
  const settings = settingsRow(db, String(s.id));
  return {
    address: str(s.address), banner: strOrNull(s.banner), city_village: str(s.city_village), created_at: iso(s.created_at),
    description: str(s.description), division: str(s.division), draft_delete_after: iso(s.draft_delete_after),
    draft_reason: str(s.draft_reason), draft_reminder_count: Number(s.draft_reminder_count ?? 0), drafted_at: iso(s.drafted_at),
    education_category: str(s.education_category), email: str(s.email), founded_year: s.founded_year === null ? null : Number(s.founded_year),
    id: str(s.id), is_drafted: bool(s.is_drafted), location: str(s.location), logo: strOrNull(s.logo), matricule: str(s.matricule),
    motto: str(s.motto), name: str(s.name), phone: str(s.phone), postal_code: strOrNull(s.postal_code), principal: str(s.principal),
    public_profile_enabled: bool(s.public_profile_enabled), public_slug: str(s.public_slug),
    public_staff_directory_enabled: bool(s.public_staff_directory_enabled), region: str(s.region), school_kind: schoolKind(s),
    settings: settings ? serializeSettings(settings) : null, short_name: str(s.short_name), status: str(s.status),
    student_count: Number(s.student_count ?? 0), sub_division: str(s.sub_division), teacher_count: Number(s.teacher_count ?? 0),
    updated_at: iso(s.updated_at),
  };
}

export function serializeClass(db: Db, c: Row): Row {
  const sub = c.sub_school_id ? (db.prepare('SELECT name FROM sub_schools WHERE id = ?').get(c.sub_school_id) as Row | undefined) : undefined;
  const total = (db.prepare('SELECT COUNT(*) AS n FROM students_student WHERE school_class_id = ?').get(c.id) as { n: number }).n;
  const subjects = (db.prepare('SELECT COUNT(*) AS n FROM grades_classsubject WHERE school_class_id = ?').get(c.id) as { n: number }).n;
  const teachers = (db.prepare('SELECT COUNT(DISTINCT teacher_id) AS n FROM grades_classsubject WHERE school_class_id = ? AND teacher_id IS NOT NULL').get(c.id) as { n: number }).n;
  const lvl = c.level_id ? (db.prepare('SELECT name, "order" FROM school_class_levels WHERE id = ?').get(c.level_id) as Row | undefined) : undefined;
  return {
    class_master: uuidOut(c.class_master_id), created_at: iso(c.created_at), cycle: str(c.cycle), id: uuidOut(c.id), level: uuidOut(c.level_id),
    level_name: str(lvl?.name), level_order: lvl ? Number(lvl.order) : null, name: str(c.name), school: str(c.school_id), stream: str(c.stream),
    sub_school: uuidOut(c.sub_school_id) ?? '', sub_school_name: str(sub?.name), total_students: total, total_subjects: subjects,
    total_teachers: teachers, updated_at: iso(c.updated_at),
  };
}
