import { sign, verify } from '../auth/jwt';
import { verifyPassword } from '../auth/password';
import { badRequest } from '../http/drf';
import type { Router } from '../http/server';
import { serializeMe } from '../serializers/user';
import type { Row } from '../serializers/common';

const ACCESS_SECONDS = 24 * 60 * 60;
/** A school can be offline for weeks, so the refresh window is long; the person is only asked again after this. */
const REFRESH_SECONDS = 60 * 24 * 60 * 60;

export function registerAuth(router: Router): void {
  router.post('/auth/login/', ({ db, secret, body }) => {
    const matricule = String(body?.matricule ?? body?.username ?? '').trim();
    const password = String(body?.password ?? '');
    if (!matricule || !password) return badRequest({ detail: 'Matricule and password are required.' });
    const user = db.prepare('SELECT * FROM users WHERE matricule = ?').get(matricule) as Row | undefined;
    // One message for an unknown matricule and a wrong password: nothing here says which accounts exist.
    if (!user || !user.is_active || !verifyPassword(password, String(user.password))) {
      return { status: 401, body: { detail: 'No active account found with the given credentials.' } };
    }
    const claims = { sub: String(user.id), school: (user.school_id as string) ?? null };
    return {
      status: 200,
      body: {
        access_token: sign(secret, { ...claims, typ: 'access' }, ACCESS_SECONDS),
        refresh_token: sign(secret, { ...claims, typ: 'refresh' }, REFRESH_SECONDS),
        user: serializeMe(db, user),
      },
    };
  }, { public: true });

  router.post('/auth/refresh/', ({ db, secret, body }) => {
    const claims = verify(secret, String(body?.refresh ?? ''));
    if (!claims || claims.typ !== 'refresh') return { status: 401, body: { detail: 'Token is invalid or expired', code: 'token_not_valid' } };
    const user = db.prepare('SELECT id, school_id FROM users WHERE id = ? AND is_active = 1').get(claims.sub) as Row | undefined;
    if (!user) return { status: 401, body: { detail: 'User not found.', code: 'user_not_found' } };
    return { status: 200, body: { access: sign(secret, { sub: claims.sub, school: claims.school, typ: 'access' }, ACCESS_SECONDS) } };
  }, { public: true });

  router.get('/auth/me/', ({ db, user }) => ({ status: 200, body: serializeMe(db, user as Row) }));

  router.post('/auth/logout/', () => ({ status: 200, body: { detail: 'Signed out.' } }), { public: true });
}
