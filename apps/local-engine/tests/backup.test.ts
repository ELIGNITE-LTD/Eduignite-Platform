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
