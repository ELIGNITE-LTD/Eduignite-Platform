import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { api, login, start, type Running } from './helpers';

let r: Running;
let admin = '';
let teacher = '';
const dashed = (h: string) => h.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
let seqId = '';
let subjectId = '';

before(async () => {
  r = await start();
  admin = (await login(r.base)).body.access_token;
  teacher = (await login(r.base, 'DEMO-TEACHER')).body.access_token;
  seqId = (await api(r.base, admin, '/grades/sequences/')).body.results[0].id;
  subjectId = (await api(r.base, admin, '/grades/subjects/')).body.results[0].id;
});
after(async () => { await r.stop(); });
const post = (token: string, path: string, body: unknown) => api(r.base, token, path, { method: 'POST', body: JSON.stringify(body) });

test('a teacher enters marks for the class and they appear with their letter', async () => {
  const res = await post(teacher, '/grades/grades/bulk_create/', { sequence_id: seqId, grades: r.ids.students.map((s, i) => ({ student: dashed(s), subject: subjectId, score: 8 + i * 3 })) });
  assert.equal(res.status, 201, JSON.stringify(res.body).slice(0, 300));
  assert.equal(res.body.length, 5);
  assert.deepEqual(res.body.map((g: { grade_letter: string }) => g.grade_letter), ['F', 'D', 'B', 'A', 'A']);
});

test('entering a mark again for the same pupil, subject and sequence updates it', async () => {
  await post(teacher, '/grades/grades/bulk_create/', { sequence_id: seqId, grades: [{ student: dashed(r.ids.students[0]), subject: subjectId, score: 19 }] });
  const all = await api(r.base, admin, `/grades/grades/?student=${dashed(r.ids.students[0])}`);
  assert.equal(all.body.count, 1);
  assert.equal(all.body.results[0].score, '19.00');
});

test('marks outside the scale are refused with the row named', async () => {
  const res = await post(teacher, '/grades/grades/bulk_create/', { sequence_id: seqId, grades: [{ student: dashed(r.ids.students[0]), subject: subjectId, score: 25 }] });
  assert.equal(res.status, 400);
  assert.match(JSON.stringify(res.body), /Row 1: mark must be between 0 and 20/);
  const text = await post(teacher, '/grades/grades/bulk_create/', { sequence_id: seqId, grades: [{ student: dashed(r.ids.students[0]), subject: subjectId, score: 'abc' }] });
  assert.equal(text.status, 400);
});

test('only teachers submit marks', async () => {
  const res = await post(admin, '/grades/grades/bulk_create/', { sequence_id: seqId, grades: [{ student: dashed(r.ids.students[0]), subject: subjectId, score: 10 }] });
  assert.equal(res.status, 403);
});

test('the principal creates and edits sequences', async () => {
  const made = await post(admin, '/grades/sequences/', { name: 'Sequence 2', academic_year: '2026-2027', term: 1, start_date: '2026-11-02', end_date: '2026-12-18' });
  assert.equal(made.status, 201, JSON.stringify(made.body));
  assert.equal(made.body.name, 'Sequence 2');
  const changed = await api(r.base, admin, `/grades/sequences/${made.body.id}/`, { method: 'PATCH', body: JSON.stringify({ is_active: true }) });
  assert.equal(changed.status, 200);
  assert.equal(changed.body.is_active, true);
  const badDates = await post(admin, '/grades/sequences/', { name: 'S3', academic_year: '2026-2027', term: 1, start_date: '2026-12-18', end_date: '2026-11-02' });
  assert.equal(badDates.status, 400);
  const teacherTry = await post(teacher, '/grades/sequences/', { name: 'S4', academic_year: '2026-2027', term: 1, start_date: '2026-11-02', end_date: '2026-12-18' });
  assert.equal(teacherTry.status, 403);
});
