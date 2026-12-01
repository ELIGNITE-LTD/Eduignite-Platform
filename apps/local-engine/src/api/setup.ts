import crypto from 'node:crypto';
import { hashPassword } from '../auth/password';
import { insertRow } from '../db/rows';
import { badRequest } from '../http/drf';
import type { Router } from '../http/server';
import { normalizeCodeText } from '../domain/matricule';
import type { Row } from '../serializers/common';

/**
 * First-run setup of a completely offline school. This is the engine's own endpoint (the cloud creates schools another way): it makes the
 * school, its settings and the principal's account, once, and refuses to run again.
 *
 * Numbers follow the cloud's patterns so the school can later be moved to the cloud unchanged: the school id is a short code, the school
 * matricule is {CODE}{NN}{YY}, and the principal's matricule is the school's. The two digits NN are random in the 50 to 99 range here,
 * because only the cloud knows the platform-wide sequence; the import into the cloud checks for a clash and says so.
 */
const CATEGORIES = ['basic', 'secondary', 'higher'];

export function registerSetup(router: Router): void {
  router.get('/setup/status/', ({ db }) => {
    const school = db.prepare('SELECT id, name, education_category FROM schools LIMIT 1').get() as Row | undefined;
    return { status: 200, body: { configured: Boolean(school), school: school ? { id: school.id, name: school.name, education_category: school.education_category } : null } };
  }, { public: true });

  router.post('/setup/', ({ db, body }) => {
    if (db.prepare('SELECT 1 FROM schools LIMIT 1').get()) return { status: 409, body: { detail: 'This computer already holds a school.' } };
    const name = String(body?.school_name ?? '').trim();
    const principal = String(body?.principal_name ?? '').trim();
    const password = String(body?.admin_password ?? '');
    const category = String(body?.education_category ?? 'secondary');
    if (!name) return badRequest({ school_name: 'Give the name of the school.' });
    if (!principal) return badRequest({ principal_name: 'Give the name of the principal.' });
    if (password.length < 8) return badRequest({ admin_password: 'The password needs at least 8 characters.' });
    if (!CATEGORIES.includes(category)) return badRequest({ education_category: `"${category}" is not a valid choice.` });

    const code = (normalizeCodeText(String(body?.short_name ?? '')) || normalizeCodeText(name).slice(0, 4) || 'SCH').slice(0, 4);
    const yy = String(new Date().getFullYear() % 100).padStart(2, '0');
    const matricule = `${code}${50 + crypto.randomInt(0, 50)}${yy}`;
    const schoolId = `${code}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const year = String(body?.academic_year ?? '').trim() || `${new Date().getFullYear()}-${new Date().getFullYear() + 1}`;
    const email = String(body?.email ?? '').trim() || `${matricule.toLowerCase()}@school.eduignite.local`;

    db.transaction(() => {
      insertRow(db, 'schools', {
        id: schoolId, name, short_name: code, principal, location: String(body?.city ?? ''), city_village: String(body?.city ?? ''), region: String(body?.region ?? ''),
        division: String(body?.division ?? ''), sub_division: String(body?.sub_division ?? ''), address: String(body?.address ?? ''), email, phone: String(body?.phone ?? ''),
        school_type: String(body?.school_type ?? 'general'), subsystem: String(body?.subsystem ?? 'english'), education_category: category, status: 'Active', matricule,
        motto: String(body?.motto ?? ''), description: '',
      });
      insertRow(db, 'school_settings', { school_id: schoolId, academic_year: year, term: '1' });
      const adminId = String(insertRow(db, 'users', {
        matricule, name: principal, email, role: 'SCHOOL_ADMIN', school_id: schoolId, password: hashPassword(password), is_active: true, is_license_paid: true,
      }).id);
      db.prepare('UPDATE schools SET principal_user_id = ? WHERE id = ?').run(adminId, schoolId);
    })();
    return { status: 201, body: { school_id: schoolId, matricule, detail: 'The school is ready. Sign in with the matricule and the password you chose.' } };
  }, { public: true });
}
