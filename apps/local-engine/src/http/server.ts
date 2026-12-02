import http from 'node:http';
import { checkLicence } from '../licence/licence';
import { deviceGate } from '../lan/pairing';
import type { Db } from '../db/connection';
import { nowStamp } from '../db/rows';
import { verify } from '../auth/jwt';
import type { Row } from '../serializers/common';

export interface Ctx {
  db: Db;
  secret: string;
  method: string;
  path: string;                       // without the /api/v1 prefix, always with a trailing slash like Django
  query: URLSearchParams;
  body: any;
  params: Record<string, string>;
  user: Row | null;
  origin: string;                     // http://host:port as the client addressed us, for pagination links
  remote?: string;                    // the client's network address
}
export interface Result {
  status: number;
  body?: unknown;
}
export type Handler = (ctx: Ctx) => Result | Promise<Result>;

interface Route {
  method: string;
  pattern: RegExp;
  handler: Handler;
  public?: boolean;
  wild: number;
}

export class Router {
  private routes: Route[] = [];

  add(method: string, path: string, handler: Handler, options: { public?: boolean } = {}): this {
    const pattern = new RegExp('^' + path.replace(/\{(\w+)\}/g, '(?<$1>[^/]+)') + '$');
    this.routes.push({ method, pattern, handler, public: options.public, wild: (path.match(/\{/g) ?? []).length });
    // Literal paths beat paths with placeholders: '/schools/hierarchy/classes/' must never be read as a school called "hierarchy".
    // Array.prototype.sort is stable, so routes of equal specificity keep the order they were added in.
    this.routes.sort((a, b) => a.wild - b.wild);
    return this;
  }

  get(path: string, h: Handler, o?: { public?: boolean }) { return this.add('GET', path, h, o); }
  post(path: string, h: Handler, o?: { public?: boolean }) { return this.add('POST', path, h, o); }
  patch(path: string, h: Handler, o?: { public?: boolean }) { return this.add('PATCH', path, h, o); }
  put(path: string, h: Handler, o?: { public?: boolean }) { return this.add('PUT', path, h, o); }
  delete(path: string, h: Handler, o?: { public?: boolean }) { return this.add('DELETE', path, h, o); }

  match(method: string, path: string): { route: Route; params: Record<string, string> } | null {
    for (const route of this.routes) {
      if (route.method !== method) continue;
      const m = route.pattern.exec(path);
      if (m) return { route, params: { ...(m.groups ?? {}) } };
    }
    return null;
  }
}

const API_PREFIX = '/api/v1';
const ALLOWED_HEADERS = 'Authorization, Content-Type, Idempotency-Key, X-Offline-Recorded-At, x-eduignite-replay, X-AI-Credits-Client, X-AI-Credits-Confirm, X-EduIgnite-Device';

/** The UI runs from the local app address or, in server mode, from another computer on the school network. */
function allowedOrigin(origin: string | undefined, extra: string[]): string | null {
  if (!origin) return null;
  if (/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin)) return origin;
  if (/^https?:\/\/(10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$/.test(origin)) return origin;
  return extra.includes(origin) ? origin : null;
}

function send(res: http.ServerResponse, status: number, body: unknown, cors: Record<string, string>): void {
  const payload = body === undefined ? '' : JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload), ...cors });
  res.end(payload);
}

export interface EngineHttpOptions {
  db: Db;
  secret: string;
  router: Router;
  extraOrigins?: string[];
}

/**
 * Wraps the router in an HTTP server that behaves like the cloud API: JSON in and out, /api/v1 prefix, bearer tokens, 401 for a
 * missing or expired token, DRF-style error bodies ({"detail": ...}), and idempotency keys honoured on every write so a replayed
 * request returns the original answer instead of recording the work twice.
 */
export function createHttpServer(options: EngineHttpOptions): http.Server {
  const { db, secret, router } = options;
  db.exec('CREATE TABLE IF NOT EXISTS engine_idempotency (key TEXT PRIMARY KEY, status INTEGER NOT NULL, body TEXT, created_at TEXT NOT NULL)');

  return http.createServer(async (req, res) => {
    const origin = allowedOrigin(req.headers.origin as string | undefined, options.extraOrigins ?? []);
    const cors: Record<string, string> = origin
      ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': ALLOWED_HEADERS, 'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS', Vary: 'Origin' }
      : {};
    if (req.method === 'OPTIONS') return send(res, origin ? 204 : 403, undefined, cors);

    try {
      const url = new URL(req.url ?? '/', 'http://engine');
      let path = url.pathname;
      if (!path.startsWith(API_PREFIX)) return send(res, 404, { detail: 'Not found.' }, cors);
      path = path.slice(API_PREFIX.length);
      if (!path.endsWith('/')) path += '/';

      const found = router.match(req.method ?? 'GET', path);
      if (!found) return send(res, 404, { detail: 'Not found.' }, cors);

      const refused = deviceGate(db, req.socket.remoteAddress, path, String(req.headers['x-eduignite-device'] ?? '') || undefined);
      if (refused) return send(res, refused.status, refused.body, cors);

      let user: Row | null = null;
      const bearer = /^Bearer (.+)$/.exec(String(req.headers.authorization ?? ''));
      if (bearer) {
        const claims = verify(secret, bearer[1]);
        if (claims && claims.typ === 'access') {
          user = (db.prepare('SELECT * FROM users WHERE id = ? AND is_active = 1').get(claims.sub) as Row | undefined) ?? null;
        }
      }
      if (!found.route.public && !user) return send(res, 401, { detail: 'Authentication credentials were not provided or have expired.', code: 'token_not_valid' }, cors);

      if (user && !['GET', 'HEAD', 'OPTIONS'].includes(req.method ?? 'GET') && !path.startsWith('/auth/') && !path.startsWith('/offline/licence/')) {
        const gate = checkLicence(db);
        if (gate.readOnly) return send(res, 403, { detail: gate.message, code: 'licence_read_only' }, cors);
      }

      const key = String(req.headers['idempotency-key'] ?? '');
      const isWrite = !['GET', 'HEAD'].includes(req.method ?? 'GET');
      if (isWrite && key) {
        const seen = db.prepare('SELECT status, body FROM engine_idempotency WHERE key = ?').get(key) as { status: number; body: string | null } | undefined;
        if (seen) return send(res, seen.status, seen.body ? JSON.parse(seen.body) : undefined, cors);
      }

      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      let body: any = undefined;
      if (chunks.length) {
        try {
          const raw = Buffer.concat(chunks);
          const type = String(req.headers['content-type'] ?? '');
          body = type.startsWith('multipart/form-data') ? parseMultipart(raw, type) : JSON.parse(raw.toString('utf-8'));
        } catch {
          return send(res, 400, { detail: 'The request body is not valid JSON.' }, cors);
        }
      }

      const host = req.headers.host ?? 'localhost';
      const ctx: Ctx = { db, secret, method: req.method ?? 'GET', path, query: url.searchParams, body, params: found.params, user, origin: `http://${host}`, remote: req.socket.remoteAddress };
      const result = await found.route.handler(ctx);
      if (isWrite && key && result.status < 500) {
        db.prepare('INSERT OR IGNORE INTO engine_idempotency (key, status, body, created_at) VALUES (?, ?, ?, ?)')
          .run(key, result.status, result.body === undefined ? null : JSON.stringify(result.body), nowStamp());
      }
      send(res, result.status, result.body, cors);
    } catch (err) {
      console.error('[local-engine] request failed:', err);
      send(res, 500, { detail: 'The local engine could not complete this request.' }, cors);
    }
  });
}

/** Form fields become strings; an uploaded file becomes its text under its field name (the engine only reads text files such as CSV). */
export function parseMultipart(raw: Buffer, contentType: string): Record<string, string> {
  const boundary = /boundary=(?:"([^"]+)"|([^;]+))/.exec(contentType);
  if (!boundary) throw new Error('no boundary');
  const delimiter = Buffer.from(`--${boundary[1] ?? boundary[2]}`);
  const out: Record<string, string> = {};
  let at = raw.indexOf(delimiter);
  while (at !== -1) {
    const start = at + delimiter.length;
    const next = raw.indexOf(delimiter, start);
    if (next === -1) break;
    const part = raw.subarray(start, next);
    const split = part.indexOf('\r\n\r\n');
    if (split !== -1) {
      const head = part.subarray(0, split).toString('utf-8');
      const name = /name="([^"]*)"/.exec(head)?.[1];
      if (name) out[name] = part.subarray(split + 4, part.length - 2).toString('utf-8').replace(/^\uFEFF/, '');
    }
    at = next;
  }
  return out;
}
