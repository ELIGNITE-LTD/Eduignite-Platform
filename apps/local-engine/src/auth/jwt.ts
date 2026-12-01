import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface TokenClaims {
  sub: string;
  typ: 'access' | 'refresh';
  school: string | null;
  iat: number;
  exp: number;
}

const b64 = (b: Buffer | string) => Buffer.from(b).toString('base64url');

/** The signing secret lives next to the database, created on first run. Tokens never leave the school's own network. */
export function loadSecret(file: string): string {
  if (fs.existsSync(file)) return fs.readFileSync(file, 'utf-8').trim();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const secret = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(file, secret, { mode: 0o600 });
  return secret;
}

export function sign(secret: string, claims: Omit<TokenClaims, 'iat' | 'exp'>, ttlSeconds: number, now = Date.now()): string {
  const iat = Math.floor(now / 1000);
  const body = { ...claims, iat, exp: iat + ttlSeconds };
  const head = b64(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = b64(JSON.stringify(body));
  const sig = crypto.createHmac('sha256', secret).update(`${head}.${payload}`).digest('base64url');
  return `${head}.${payload}.${sig}`;
}

export function verify(secret: string, token: string, now = Date.now()): TokenClaims | null {
  const [head, payload, sig] = (token || '').split('.');
  if (!head || !payload || !sig) return null;
  const want = crypto.createHmac('sha256', secret).update(`${head}.${payload}`).digest();
  const got = Buffer.from(sig, 'base64url');
  if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) return null;
  try {
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8')) as TokenClaims;
    return claims.exp * 1000 > now ? claims : null;
  } catch {
    return null;
  }
}
