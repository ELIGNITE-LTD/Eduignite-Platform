import { insertRow, nowStamp } from '../db/rows';
import { badRequest, forbidden, notFound } from '../http/drf';
import type { Ctx, Router } from '../http/server';
import { uuidIn, type Row } from '../serializers/common';
import { serializeAnnouncement } from './lists';

/**
 * Writing announcements, offline. Port of the school side of apps/announcements/audience.py: the principal and sub-admins may address
 * any school audience, teachers and bursars only everyone, or pupils. Platform audiences do not exist offline.
 */
const ADMIN_TARGETS = ['SCHOOL_ALL', 'ALL', 'TEACHER', 'STUDENT', 'PARENT', 'BURSAR', 'LIBRARIAN', 'PERSONAL'];
const STAFF_TARGETS = ['SCHOOL_ALL', 'ALL', 'STUDENT'];
const one = (db: Ctx['db'], sql: string, ...a: unknown[]) => db.prepare(sql).get(...a) as Row | undefined;

function allowedTargets(role: unknown): string[] {
  if (role === 'SCHOOL_ADMIN' || role === 'SUB_ADMIN') return ADMIN_TARGETS;
  if (role === 'TEACHER' || role === 'BURSAR') return STAFF_TARGETS;
  return [];
}

function fields(ctx: Ctx, existing?: Row): { error?: ReturnType<typeof badRequest>; values?: Record<string, unknown> } {
  const { db, user, body } = ctx;
  const allowed = allowedTargets(user?.role);
  const values: Record<string, unknown> = {};
  const title = body && 'title' in body ? String(body.title ?? '').trim() : existing?.title;
  const content = body && 'content' in body ? String(body.content ?? '').trim() : existing?.content;
  if (!title) return { error: badRequest({ title: 'This field is required.' }) };
  if (!content) return { error: badRequest({ content: 'This field is required.' }) };
  values.title = title; values.content = content;
  const target = String(body?.target ?? existing?.target ?? '').trim().toUpperCase();
  if (!target) return { error: badRequest({ target: 'Choose who should receive this announcement.' }) };
  if ((!existing || target !== existing.target) && !allowed.includes(target)) return { error: badRequest({ target: 'You are not allowed to send announcements to this audience.' }) };
  values.target = target;
  values.target_user_id = null;
  if (target === 'PERSONAL') {
    const who = one(db, 'SELECT id FROM users WHERE id = ? AND school_id = ?', uuidIn(body?.target_user ?? existing?.target_user_id), user?.school_id);
    if (!who) return { error: badRequest({ target_user: 'Choose a member of your school.' }) };
    values.target_user_id = who.id;
  }
  if (body && 'is_pinned' in body) values.is_pinned = body.is_pinned === true || body.is_pinned === 'true' ? 1 : 0;
  if (body && 'expires_at' in body) values.expires_at = body.expires_at || null;
  return { values };
}

function create(ctx: Ctx) {
  const { db, user } = ctx;
  if (!allowedTargets(user?.role).length) return forbidden('You do not have permission to perform this action.');
  const r = fields(ctx);
  if (r.error) return r.error;
  const row = insertRow(db, 'announcements_announcement', { school_id: user?.school_id, sender_id: user?.id, legacy_target: '', ...r.values });
  const created = one(db, 'SELECT * FROM announcements_announcement WHERE id = ?', row.id) as Row;
  return { status: 201, body: serializeAnnouncement(db, created, ctx) };
}

function mine(ctx: Ctx): Row | null {
  const a = one(ctx.db, 'SELECT * FROM announcements_announcement WHERE id = ? AND school_id = ?', Number(ctx.params.id), ctx.user?.school_id);
  return a ?? null;
}
const canManage = (ctx: Ctx, a: Row) => ctx.user?.role === 'SCHOOL_ADMIN' || a.sender_id === ctx.user?.id;

function patch(ctx: Ctx) {
  const a = mine(ctx);
  if (!a) return notFound();
  if (!canManage(ctx, a)) return forbidden('You do not have permission to perform this action.');
  const r = fields(ctx, a);
  if (r.error) return r.error;
  const sets = Object.keys(r.values!);
  ctx.db.prepare(`UPDATE announcements_announcement SET ${sets.map((k) => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ?`).run(...sets.map((k) => (r.values as any)[k]), nowStamp(), a.id);
  return { status: 200, body: serializeAnnouncement(ctx.db, one(ctx.db, 'SELECT * FROM announcements_announcement WHERE id = ?', a.id) as Row, ctx) };
}

function remove(ctx: Ctx) {
  const a = mine(ctx);
  if (!a) return notFound();
  if (!canManage(ctx, a)) return forbidden('You do not have permission to perform this action.');
  ctx.db.prepare('DELETE FROM announcements_announcement WHERE id = ?').run(a.id);
  return { status: 204, body: null };
}

export function registerAnnouncements(router: Router): void {
  router.post('/announcements/announcements/', create);
  router.patch('/announcements/announcements/{id}/', patch);
  router.delete('/announcements/announcements/{id}/', remove);
}
