import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { api, login, start, type Running } from './helpers';

let r: Running;
let admin = '';
let teacher = '';
let seqId = '';
const dashed = (h: string) => h.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');

before(async () => {
  r = await start();
  admin = (await login(r.base)).body.access_token;
  teacher = (await login(r.base, 'DEMO-TEACHER')).body.access_token;
  seqId = (await api(r.base, admin, '/grades/sequences/')).body.results[0].id;
});
after(async () => { await r.stop(); });
const card = (token: string, qs: string) => api(r.base, token, `/grades/grades/report_card/?${qs}`);

test('the principal gets a sequence report card with marks, remark, position and class figures', async () => {
  const res = await card(admin, `student_id=${dashed(r.ids.students[0])}&sequence_id=${seqId}`);
  assert.equal(res.status, 200, JSON.stringify(res.body).slice(0, 300));
  assert.equal(res.body.school.name.length > 0, true);
  assert.equal(res.body.average, 15.5);
  assert.equal(res.body.rank, 1);
  assert.equal(res.body.total_students, 5);
  assert.equal(res.body.grades.length, 1);
  const row = res.body.grades[0];
  assert.equal(row.score, 15.5);
  assert.equal(row.grade_letter, 'B');
  assert.equal(row.remark, 'Very Good');
  assert.equal(row.position, 1);
  assert.equal(res.body.promotion_status, 'Promoted');
  assert.equal(res.body.max_score, 20);
});

test('a term report card averages the term sequences and teachers are refused', async () => {
  const res = await card(admin, `student_id=${dashed(r.ids.students[0])}&term=1&academic_year=2026-2027`);
  assert.equal(res.status, 200);
  assert.equal(res.body.sequence.name, 'Term 1 Report');
  assert.equal(res.body.average, 15.5);
  assert.equal(res.body.conduct, 'Excellent');
  assert.equal((await card(teacher, `student_id=${dashed(r.ids.students[0])}&sequence_id=${seqId}`)).status, 403);
  assert.equal((await card(admin, `student_id=${dashed(r.ids.students[0])}`)).status, 400);
  assert.equal((await card(admin, `student_id=${dashed(r.ids.students[0])}&term=2&academic_year=2026-2027`)).status, 404);
});
