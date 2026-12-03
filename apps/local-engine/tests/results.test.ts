import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { api, login, start, type Running } from './helpers';

let r: Running;
let admin = '';
let teacher = '';
let seqId = '';

before(async () => {
  r = await start();
  admin = (await login(r.base)).body.access_token;
  teacher = (await login(r.base, 'DEMO-TEACHER')).body.access_token;
  seqId = (await api(r.base, admin, '/grades/sequences/')).body.results[0].id;
});
after(async () => { await r.stop(); });

test('the principal sees every pupil with an average and a rank', async () => {
  const res = await api(r.base, admin, `/grades/grades/class_results/?class_name=Form%201&sequence_id=${seqId}`);
  assert.equal(res.status, 200, JSON.stringify(res.body).slice(0, 300));
  assert.equal(res.body.length, 5);
  const marked = res.body.filter((s: { average: number }) => s.average > 0);
  assert.equal(marked.length, 1);
  assert.equal(marked[0].average, 15.5);
  assert.equal(marked[0].rank, 1);
  assert.equal(res.body.find((s: { average: number }) => s.average === 0).rank, null);
});

test('a teacher only sees pupils with marks in their own subjects, without ranks', async () => {
  const res = await api(r.base, teacher, `/grades/grades/class_results/?class_name=Form%201&sequence_id=${seqId}`);
  assert.equal(res.status, 200);
  assert.equal(res.body.length, 1);
  assert.equal(res.body[0].rank, null);
  assert.equal(res.body[0].teacher_limited, true);
  assert.equal((await api(r.base, teacher, `/grades/grades/class_results/?class_name=Form%209&sequence_id=${seqId}`)).status, 403);
});

test('missing selectors are refused and a term view works', async () => {
  assert.equal((await api(r.base, admin, '/grades/grades/class_results/?class_name=Form%201')).status, 400);
  const res = await api(r.base, admin, '/grades/grades/class_results/?class_name=Form%201&term=1&academic_year=2026-2027');
  assert.equal(res.status, 200);
  assert.equal(res.body.filter((s: { average: number }) => s.average > 0).length, 1);
});
