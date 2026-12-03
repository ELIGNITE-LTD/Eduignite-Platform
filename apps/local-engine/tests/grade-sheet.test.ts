import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { api, login, start, type Running } from './helpers';

let r: Running;
let admin = '';
let teacher = '';

before(async () => {
  r = await start();
  admin = (await login(r.base)).body.access_token;
  teacher = (await login(r.base, 'DEMO-TEACHER')).body.access_token;
});
after(async () => { await r.stop(); });

test('a teacher gets the mark entry sheet for an assigned class subject', async () => {
  const res = await api(r.base, teacher, '/grades/grades/teacher_grade_sheet/');
  assert.equal(res.status, 200, JSON.stringify(res.body).slice(0, 300));
  assert.equal(res.body.classes.length, 1);
  assert.equal(res.body.classes[0].subjects[0].subject_name, 'Mathematics');
  assert.equal(res.body.selected_term, 1);
  assert.ok(res.body.selected_sequence_id);
  assert.equal(res.body.summary.total_students, 5);
  assert.equal(res.body.summary.entered, 1);
  assert.equal(res.body.summary.pending, 4);
  assert.equal(res.body.scale.max, 20);
  assert.equal(res.body.scale.pass_mark, 10);
  const entered = res.body.students.find((s: { status: string }) => s.status === 'entered');
  assert.equal(entered.grade.score, 15.5);
  assert.equal(entered.grade.grade_letter, 'B');
});

test('only teachers may open the sheet, and only for their own class subjects', async () => {
  assert.equal((await api(r.base, admin, '/grades/grades/teacher_grade_sheet/')).status, 403);
  const bad = await api(r.base, teacher, '/grades/grades/teacher_grade_sheet/?class_subject_id=00000000-0000-0000-0000-000000000000');
  assert.equal(bad.status, 403);
  assert.equal((await api(r.base, teacher, '/grades/grades/teacher_grade_sheet/?term=9')).status, 400);
});
