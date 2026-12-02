import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { api, login, start, type Running } from './helpers';

let r: Running;
let admin = '';
let teacher = '';
before(async () => { r = await start(); admin = (await login(r.base)).body.access_token; teacher = (await login(r.base, 'DEMO-TEACHER')).body.access_token; });
after(async () => { await r.stop(); });
const send = (t: string, method: string, path: string, b?: unknown) => api(r.base, t, path, { method, body: b ? JSON.stringify(b) : undefined });
const dashed = (h: string) => h.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');

test('the principal adds, renames, and removes a class', async () => {
  const sub = (await send(admin, 'GET', '/schools/hierarchy/sub-schools/')).body.results[0].id;
  const made = await send(admin, 'POST', '/schools/hierarchy/classes/', { name: 'Form 2', sub_school: sub, class_master: dashed(r.ids.teacher) });
  assert.equal(made.status, 201);
  assert.equal(made.body.name, 'Form 2');
  assert.equal(made.body.sub_school_name, 'Anglophone General Section');
  assert.equal((await send(admin, 'POST', '/schools/hierarchy/classes/', { name: 'form 2', sub_school: sub })).status, 400);
  assert.equal((await send(admin, 'POST', '/schools/hierarchy/classes/', { name: 'Form 3' })).status, 400);
  const renamed = await send(admin, 'PATCH', `/schools/hierarchy/classes/${made.body.id}/`, { name: 'Form 2 Science' });
  assert.equal(renamed.body.name, 'Form 2 Science');
  assert.equal((await send(teacher, 'POST', '/schools/hierarchy/classes/', { name: 'X', sub_school: sub })).status, 403);
  assert.equal((await send(admin, 'DELETE', `/schools/hierarchy/classes/${made.body.id}/`)).status, 204);
  assert.equal((await send(admin, 'GET', `/schools/hierarchy/classes/${made.body.id}/`)).status, 404);
});

test('a class with pupils or marks cannot be removed, and renaming keeps pupils in step', async () => {
  const del = await send(admin, 'DELETE', `/schools/hierarchy/classes/${dashed(r.ids.klass)}/`);
  assert.equal(del.status, 400);
  assert.match(del.body.detail, /still has 5 pupil/);
  await send(admin, 'PATCH', `/schools/hierarchy/classes/${dashed(r.ids.klass)}/`, { name: 'Form 1A' });
  const pupil = await send(admin, 'GET', `/students/students/${dashed(r.ids.students[0])}/`);
  assert.equal(pupil.body.student_class, 'Form 1A');
});
