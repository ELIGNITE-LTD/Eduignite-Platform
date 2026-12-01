import crypto from 'node:crypto';

/**
 * Passwords in Django's own format (pbkdf2_sha256$iterations$salt$hash). A school moved to the cloud keeps working accounts
 * because the cloud verifies this format as it stands, with no password reset.
 */
const ITERATIONS = 600_000;

export function hashPassword(password: string, iterations = ITERATIONS): string {
  if (!password || password.length < 8) throw new Error('Password must be at least 8 characters.');
  const salt = crypto.randomBytes(9).toString('hex');
  const hash = crypto.pbkdf2Sync(password, salt, iterations, 32, 'sha256').toString('base64');
  return `pbkdf2_sha256$${iterations}$${salt}$${hash}`;
}

export function verifyPassword(password: string, encoded: string): boolean {
  const [algo, it, salt, hash] = (encoded || '').split('$');
  if (algo !== 'pbkdf2_sha256' || !it || !salt || !hash) return false;
  const got = crypto.pbkdf2Sync(password, salt, Number(it), 32, 'sha256');
  const want = Buffer.from(hash, 'base64');
  return want.length === got.length && crypto.timingSafeEqual(got, want);
}
