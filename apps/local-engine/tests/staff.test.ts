import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { api, login, start, type Running } from './helpers';

let r: Running;
let admin = '';
let teacher = '';
before(async () => { r = await start(); admin = (await login(r.base)).body.access_token; teacher = (await login(r.base, 'DEMO-TEACHER')).body.access_token; });
after(async () => { await r.stop(); });
const post = (t: string, b: unknown) => api(r.base, t, '/users/', { method: 'POST', body: JSON.stringify(b) });

test('the principal creates a teacher who can sign in with the temporary password', async () => {
  const res = await post(admin, { name: 'Mballa Pierre', role: 'TEACHER', phone: '+237670000001', email: 'mballa@test.invalid' });
  assert.equal(res.status, 201);
  assert.match(res.body.matricule, /^LBM-TEST-26TE\d{3}$/);
  assert.ok(res.body.temporary_password);
  const next = await post(admin, { name: 'Second Teacher', role: 'TEACHER' });
  assert.match(next.body.matricule, /TE002$/);
  const signIn = await login(r.base, res.body.matricule, res.body.temporary_password);
  assert.equal(signIn.status, 200);
});

test('roles, duplicates and permissions are enforced', async () => {
  assert.equal((await post(admin, { name: 'X', role: 'STUDENT' })).status, 400);
  assert.equal((await post(admin, { name: 'X', role: 'CEO' })).status, 400);
  await post(admin, { name: 'Dup', role: 'BURSAR', email: 'dup@test.invalid' });
  assert.equal((await post(admin, { name: 'Dup2', role: 'BURSAR', email: 'dup@test.invalid' })).status, 400);
  assert.equal((await post(teacher, { name: 'X', role: 'TEACHER' })).status, 403);
});

test('a new teacher can be made class master', async () => {
  const classId = r.ids.klass.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
  const res = await post(admin, { name: 'Master One', role: 'TEACHER', class_master_for: classId });
  assert.equal(res.status, 201);
  const klass = (await api(r.base, admin, '/schools/hierarchy/classes/')).body.results.find((c: any) => c.id === classId);
  assert.ok(klass.class_master);
});
