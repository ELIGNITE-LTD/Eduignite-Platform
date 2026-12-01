import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { api, login, start, type Running } from './helpers';

let r: Running;
let admin = '';
let teacher = '';
before(async () => { r = await start(); admin = (await login(r.base)).body.access_token; teacher = (await login(r.base, 'DEMO-TEACHER')).body.access_token; });
after(async () => { await r.stop(); });
const send = (t: string, method: string, path: string, b?: unknown) => api(r.base, t, `/announcements/announcements/${path}`, { method, body: b ? JSON.stringify(b) : undefined });

test('the principal posts to parents, edits it, then removes it', async () => {
  const made = await send(admin, 'POST', '', { title: 'Fees reminder', content: 'Second term fees are due.', target: 'parent' });
  assert.equal(made.status, 201);
  assert.equal(made.body.target, 'PARENT');
  assert.equal(made.body.sender_name.length > 0, true);
  const edited = await send(admin, 'PATCH', `${made.body.id}/`, { title: 'Fees reminder (updated)', is_pinned: true });
  assert.equal(edited.status, 200);
  assert.equal(edited.body.is_pinned, true);
  assert.equal((await send(admin, 'DELETE', `${made.body.id}/`)).status, 204);
  assert.equal((await send(admin, 'PATCH', `${made.body.id}/`, { title: 'x' })).status, 404);
});

test('teachers may write only to everyone or pupils; a title is required', async () => {
  assert.equal((await send(teacher, 'POST', '', { title: 'Hi', content: 'Class tomorrow', target: 'STUDENT' })).status, 201);
  assert.equal((await send(teacher, 'POST', '', { title: 'Hi', content: 'x', target: 'PARENT' })).status, 400);
  assert.equal((await send(admin, 'POST', '', { title: '', content: 'x', target: 'ALL' })).status, 400);
});

test('a personal message needs someone in the school', async () => {
  assert.equal((await send(admin, 'POST', '', { title: 'Hello', content: 'x', target: 'PERSONAL' })).status, 400);
  const ok = await send(admin, 'POST', '', { title: 'Hello', content: 'x', target: 'PERSONAL', target_user: r.ids.teacher.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5') });
  assert.equal(ok.status, 201);
});
