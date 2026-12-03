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

test('class statistics show averages, pass rate and mark entry progress per class', async () => {
  const res = await api(r.base, admin, '/grades/grades/class_statistics/');
  assert.equal(res.status, 200, JSON.stringify(res.body).slice(0, 300));
  assert.equal(res.body.sequence.name, 'Sequence 1');
  const form1 = res.body.classes.find((c: { name: string }) => c.name === 'Form 1');
  assert.equal(form1.students, 5);
  assert.equal(form1.marks_entered, 1);
  assert.equal(form1.graded_students, 1);
  assert.equal(form1.average_mark, 15.5);
  assert.equal(form1.pass_rate, 100);
  assert.equal(form1.completion_rate, 20);
  assert.equal(res.body.totals.average_mark, 15.5);
  assert.equal(res.body.scale.max, 20);
});

test('a teacher sees their classes only and a bad sequence is refused', async () => {
  const res = await api(r.base, teacher, '/grades/grades/class_statistics/');
  assert.equal(res.status, 200);
  assert.ok(res.body.classes.every((c: { name: string }) => c.name === 'Form 1'));
  assert.equal((await api(r.base, admin, '/grades/grades/class_statistics/?sequence_id=00000000-0000-0000-0000-000000000000')).status, 400);
});

test('period statistics rank pupils for a term and refuse teachers', async () => {
  const res = await api(r.base, admin, '/grades/grades/period-statistics/?term=1&academic_year=2026-2027');
  assert.equal(res.status, 200, JSON.stringify(res.body).slice(0, 300));
  assert.equal(res.body.period.scope, 'TERM');
  assert.equal(res.body.summary.total_students, 5);
  assert.equal(res.body.summary.ranked_students, 1);
  assert.equal(res.body.summary.school_average, 15.5);
  assert.equal(res.body.summary.pass_rate, 100);
  assert.equal(res.body.top_students[0].rank, 1);
  assert.equal(res.body.top_students[0].status, 'PASSED');
  assert.equal(res.body.classes[0].name, 'Form 1');
  const def = await api(r.base, admin, '/grades/grades/period-statistics/');
  assert.equal(def.body.period.scope, 'SEQUENCE');
  assert.equal(def.body.period.sequence.name, 'Sequence 1');
  assert.equal((await api(r.base, teacher, '/grades/grades/period-statistics/')).status, 403);
  assert.equal((await api(r.base, admin, '/grades/grades/period-statistics/?term=2&academic_year=2026-2027')).status, 400);
});
