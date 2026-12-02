import path from 'node:path';
import { badRequest, forbidden, notFound } from '../http/drf';
import type { Router } from '../http/server';
import { BACKUP_NAME, createBackup, listBackups, removeBackup, stageRestore, verifyBackup } from '../backup/backup';

/** Backups for the school administrator. Everything stays on this computer unless the shell copies it out (USB drive, Companion upload). */
export function registerBackup(router: Router, dataDir: string | undefined): void {
  if (!dataDir) return;
  const keyFile = path.join(dataDir, 'school.key');
  const admin = (role: unknown) => role === 'SCHOOL_ADMIN';
  const named = (name: unknown): string | null => (typeof name === 'string' && BACKUP_NAME.test(name) && listBackups(dataDir).some((b) => b.name === name) ? name : null);

  router.get('/offline/backups/', ({ user }) => (admin(user?.role) ? { status: 200, body: listBackups(dataDir) } : forbidden('Only the school administrator can manage backups.')));
  router.post('/offline/backups/', async ({ db, user, body }) => {
    if (!admin(user?.role)) return forbidden('Only the school administrator can manage backups.');
    return { status: 201, body: await createBackup(db, dataDir, String(body?.label ?? '')) };
  });
  router.post('/offline/backups/{name}/verify/', ({ user, params }) => {
    if (!admin(user?.role)) return forbidden('Only the school administrator can manage backups.');
    const n = named(params.name);
    return n ? { status: 200, body: verifyBackup(dataDir, n, keyFile) } : notFound();
  });
  router.post('/offline/backups/{name}/restore/', async ({ db, user, params }) => {
    if (!admin(user?.role)) return forbidden('Only the school administrator can manage backups.');
    const n = named(params.name);
    if (!n) return notFound();
    const check = verifyBackup(dataDir, n, keyFile);
    if (!check.ok) return badRequest({ detail: 'This backup did not pass the check, so it will not be restored.', check });
    const safety = await createBackup(db, dataDir, 'beforerestore');
    stageRestore(dataDir, n);
    return { status: 202, body: { detail: 'The restore is ready. Close and reopen the application to finish it. Your current data was saved first.', safety_backup: safety.name, counts: check.counts } };
  });
  router.delete('/offline/backups/{name}/', ({ user, params }) => {
    if (!admin(user?.role)) return forbidden('Only the school administrator can manage backups.');
    const n = named(params.name);
    return n && removeBackup(dataDir, n) ? { status: 204, body: null } : notFound();
  });
}
