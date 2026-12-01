// Run with: npm test   (node's built-in runner through tsx)
// The Local Engine must answer in the same shape as the cloud API, because the shared UI cannot tell them apart.
// contract/shapes.json is recorded from the cloud (see backend/apps/studio_demo/tests/test_dump_contract.py).
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { api, cloudShape, diffShape, login, start, type Running } from './helpers';

let r: Running;
let token = '';
before(async () => {
  r = await start();
  token = (await login(r.base)).body.access_token;
});
after(async () => { await r.stop(); });

test('login answers with tokens and a user shaped like the cloud login', async () => {
  const res = await login(r.base);
  assert.equal(res.status, 200);
  assert.deepEqual(diffShape(cloudShape('auth_login'), res.body), []);
});

test('a wrong password and an unknown matricule get the same refusal', async () => {
  const wrong = await login(r.base, 'DEMO-ADMIN', 'not-the-password');
  const unknown = await login(r.base, 'NOBODY', 'Demo@Studio2026');
  assert.equal(wrong.status, 401);
  assert.deepEqual(wrong.body, unknown.body);
});

test('everything but sign-in needs a token', async () => {
  const res = await fetch(`${r.base}/auth/me/`);
  assert.equal(res.status, 401);
});

test('me has the cloud shape', async () => {
  const res = await api(r.base, token, '/auth/me/');
  assert.equal(res.status, 200);
  assert.deepEqual(diffShape(cloudShape('auth_me'), res.body), []);
});

test('the refresh token gives a new access token; an access token is not accepted as a refresh token', async () => {
  const { body } = await login(r.base);
  const ok = await fetch(`${r.base}/auth/refresh/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh: body.refresh_token }) });
  assert.equal(ok.status, 200);
  assert.ok((await ok.json() as any).access);
  const bad = await fetch(`${r.base}/auth/refresh/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh: body.access_token }) });
  assert.equal(bad.status, 401);
});

test('students list has the cloud envelope and item shape, and pages', async () => {
  const res = await api(r.base, token, '/students/students/?page_size=2');
  assert.equal(res.status, 200);
  assert.deepEqual(diffShape(cloudShape('students_list'), res.body), []);
  assert.equal(res.body.count, 5);
  assert.equal(res.body.results.length, 2);
  assert.ok(res.body.next);
  assert.equal(res.body.previous, null);
});

test('students can be searched and fetched by id', async () => {
  const found = await api(r.base, token, '/students/students/?search=Lydia');
  assert.equal(found.body.count, 1);
  const one = await api(r.base, token, `/students/students/${found.body.results[0].id}/`);
  assert.equal(one.status, 200);
  assert.equal(one.body.full_name, 'Fonkam Lydia');
});

test('the school and its classes have the cloud shape', async () => {
  const school = await api(r.base, token, `/schools/schools/${r.ids.school}/`);
  assert.deepEqual(diffShape(cloudShape('school_detail'), school.body), []);
  const classes = await api(r.base, token, `/schools/${r.ids.school}/classes/`);
  assert.deepEqual(diffShape(cloudShape('school_classes'), classes.body), []);
  const hier = await api(r.base, token, '/schools/hierarchy/classes/');
  assert.deepEqual(diffShape(cloudShape('hierarchy_classes'), hier.body), []);
  assert.equal(hier.body.results[0].total_students, 5);
});

test('another school is never reachable', async () => {
  const res = await api(r.base, token, '/schools/schools/OTHER/');
  assert.equal(res.status, 403);
});

test('a repeated write with the same idempotency key returns the first answer', async () => {
  const headers = { 'Idempotency-Key': 'k-1' };
  const first = await api(r.base, token, '/auth/logout/', { method: 'POST', headers, body: '{}' });
  const second = await api(r.base, token, '/auth/logout/', { method: 'POST', headers, body: '{}' });
  assert.equal(first.status, second.status);
  assert.deepEqual(first.body, second.body);
});

test('cross-origin calls from the app and from the school network are allowed, others are not', async () => {
  const ask = (origin: string) => fetch(`${r.base}/auth/me/`, { method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': 'GET' } });
  assert.equal((await ask('http://127.0.0.1:34613')).status, 204);
  assert.equal((await ask('http://192.168.1.20:34613')).status, 204);
  assert.equal((await ask('https://evil.example')).status, 403);
});
