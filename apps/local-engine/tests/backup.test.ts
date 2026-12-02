import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { createEngine } from '../src/engine';
import { start, login, api, seed } from './helpers';
import os from 'node:os';

test('a backup is made, verified, and a restore brings the old data back after a restart', async () => {
  const r = await start();
  // start() builds the engine without a data folder in the router, so build one the way the app does.
  await r.stop();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-bk-'));
  let engine = createEngine({ dataDir: dir });
  seed(engine);
  const listen = (e: typeof engine) => new Promise<string>((resolve) => e.server.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${(e.server.address() as AddressInfo).port}/api/v1`)));
  let base = await listen(engine);
  let token = (await login(base)).body.access_token;
  const call = (method: string, p: string, b?: unknown) => api(base, token, p, { method, body: b ? JSON.stringify(b) : undefined });

  const teacherToken = (await login(base, 'DEMO-TEACHER')).body.access_token;
  assert.equal((await api(base, teacherToken, '/offline/backups/')).status, 403);

  const made = await call('POST', '/offline/backups/', { label: 'Friday' });
  assert.equal(made.status, 201);
  assert.match(made.body.name, /^school-\d{8}-\d{6}-friday\.sqlite$/);
  assert.equal(made.body.sha256.length, 64);
  assert.equal((await call('GET', '/offline/backups/')).body.length, 1);

  assert.notEqual(fs.readFileSync(path.join(dir, 'backups', made.body.name)).subarray(0, 15).toString('latin1'), 'SQLite format 3', 'the backup must be encrypted');
  const check = await call('POST', `/offline/backups/${made.body.name}/verify/`);
  assert.equal(check.body.ok, true);
  assert.equal(check.body.counts.students, 5);

  // Add a pupil after the backup, then restore: the pupil must be gone after the restart.
  await call('POST', '/students/students/', { name: 'Late Pupil', student_class: 'Form 1', gender: 'male' });
  assert.equal((await call('GET', '/students/students/')).body.count, 6);
  const restore = await call('POST', `/offline/backups/${made.body.name}/restore/`);
  assert.equal(restore.status, 202);
  assert.ok(restore.body.safety_backup);

  await engine.close();
  engine = createEngine({ dataDir: dir });
  base = await listen(engine);
  token = (await login(base)).body.access_token;
  assert.equal((await call('GET', '/students/students/')).body.count, 5);
  assert.ok(fs.existsSync(path.join(dir, 'school.before-restore.sqlite')));

  assert.equal((await call('POST', '/offline/backups/..%2Fschool.key/verify/')).status, 404);
  assert.equal((await call('DELETE', `/offline/backups/${made.body.name}/`)).status, 204);
  await engine.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('the automatic backup runs when the newest backup is more than a day old, and not otherwise', async () => {
  const { startAutoBackup, listBackups, createBackup } = await import('../src/backup/backup');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-auto-'));
  const engine = createEngine({ dataDir: dir, autoBackup: false });
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  const stop = startAutoBackup(engine.db, dir, { firstCheckMs: 10, everyMs: 100000 });
  await wait(300);
  stop();
  assert.equal(listBackups(dir).length, 1);
  assert.equal(listBackups(dir)[0].label, 'auto');
  const again = startAutoBackup(engine.db, dir, { firstCheckMs: 10, everyMs: 100000 });
  await wait(300);
  again();
  assert.equal(listBackups(dir).length, 1, 'a fresh backup means no new one');
  // Age the newest backup by two days: the next check makes another.
  const info = listBackups(dir)[0];
  fs.writeFileSync(path.join(dir, 'backups', `${info.name}.json`), JSON.stringify({ ...info, created_at: new Date(Date.now() - 2 * 86400000).toISOString() }));
  const third = startAutoBackup(engine.db, dir, { firstCheckMs: 10, everyMs: 100000 });
  await wait(300);
  third();
  assert.equal(listBackups(dir).length, 2);
  void createBackup;
  await engine.close();
  fs.rmSync(dir, { recursive: true, force: true });
});
