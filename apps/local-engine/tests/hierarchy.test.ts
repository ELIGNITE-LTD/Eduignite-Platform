import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { api, login, start, type Running } from './helpers';

let r: Running;
let admin = '';
let teacher = '';
const dashed = (h: string) => h.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
before(async () => { r = await start(); admin = (await login(r.base)).body.access_token; teacher = (await login(r.base, 'DEMO-TEACHER')).body.access_token; });
after(async () => { await r.stop(); });
const post = (t: string, p: string, b: unknown) => api(r.base, t, p, { method: 'POST', body: JSON.stringify(b) });

test('quick setup adds the English ladder once and reuses existing classes', async () => {
  const first = await post(admin, '/schools/hierarchy/secondary/quick-setup/', { language: 'en' });
  assert.equal(first.status, 201);
  assert.equal(first.body.existing.length, 1); // Form 1 already there
  assert.equal(first.body.created.length, 6);
  const again = await post(admin, '/schools/hierarchy/secondary/quick-setup/', { language: 'en' });
  assert.equal(again.status, 200);
  assert.equal(again.body.created.length, 0);
});

test('only the principal can run setup', async () => {
  assert.equal((await post(teacher, '/schools/hierarchy/secondary/quick-setup/', {})).status, 403);
});

test('typed subjects are added to classes, then one teacher is set across them', async () => {
  const bulk = await post(admin, '/schools/hierarchy/secondary/class-subjects/bulk/', { mode: 'custom', all: true, subjects: [{ name: 'Physics', coefficient: 3 }, { name: 'mathematics' }] });
  assert.equal(bulk.status, 200);
  assert.equal(bulk.body.classes.length, 7);
  assert.ok(bulk.body.existing >= 1); // Mathematics already linked to Form 1
  const bad = await post(admin, '/schools/hierarchy/secondary/class-subjects/bulk/', { mode: 'custom', all: true, subjects: [{ name: 'X', coefficient: 0 }] });
  assert.equal(bad.status, 400);
  const subs = await api(r.base, admin, '/schools/hierarchy/subjects/');
  const physics = subs.body.results.find((s: any) => s.subject_name === 'Physics' || s.display_name === 'Physics');
  assert.ok(physics);
  const set = await post(admin, '/schools/hierarchy/secondary/subject-teacher/', { subject: physics.subject, teacher: dashed(r.ids.teacher), all: true });
  assert.equal(set.status, 200);
  assert.equal(set.body.updated, 7);
  assert.equal((await post(admin, '/schools/hierarchy/secondary/subject-teacher/', { subject: physics.subject, teacher: dashed(r.ids.teacher), all: true })).body.unchanged, 7);
});

test('copying a class subject list never overwrites', async () => {
  const classes = (await api(r.base, admin, '/schools/hierarchy/classes/')).body.results;
  const f1 = classes.find((c: any) => c.name === 'Form 1');
  const res = await post(admin, '/schools/hierarchy/secondary/class-subjects/bulk/', { mode: 'copy', from_class: f1.id, all: true });
  assert.equal(res.status, 200);
  assert.equal(res.body.created, 0);
});
