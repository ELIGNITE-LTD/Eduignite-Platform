import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { api, login, start, type Running } from './helpers';

let r: Running;
let admin = '';
let teacher = '';
const dashed = (h: string) => h.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
const DAY = '2026-11-20';

before(async () => {
  r = await start();
  admin = (await login(r.base)).body.access_token;
  teacher = (await login(r.base, 'DEMO-TEACHER')).body.access_token;
});
after(async () => { await r.stop(); });

const post = (token: string, path: string, body: unknown) => api(r.base, token, path, { method: 'POST', body: JSON.stringify(body) });

test('the daily register lists the class with no marks yet', async () => {
  const res = await api(r.base, teacher, `/attendance/sessions/daily/?school_class=${dashed(r.ids.klass)}&date=${DAY}`);
  assert.equal(res.status, 200);
  assert.equal(res.body.learners.length, 5);
  assert.ok(res.body.learners.every((l: { status: unknown }) => l.status === null));
});

test('one tap marks everyone present, and the exceptions are kept', async () => {
  const res = await post(teacher, '/attendance/sessions/daily/', {
    school_class: dashed(r.ids.klass), date: DAY, client_ref: 'ref-1', mark_all_present: true,
    records: [{ student: dashed(r.ids.students[1]), status: 'absent', excuse_note: 'Sick' }],
  });
  assert.equal(res.status, 201, JSON.stringify(res.body).slice(0, 200));
  assert.equal(res.body.records.length, 5);
  assert.equal(res.body.session.total_absent, 1);
  assert.equal(res.body.session.total_present, 4);
});

test('sending the same register again changes nothing and does not duplicate it', async () => {
  const res = await post(teacher, '/attendance/sessions/daily/', { school_class: dashed(r.ids.klass), date: DAY, client_ref: 'ref-1', records: [{ student: dashed(r.ids.students[1]), status: 'late' }] });
  assert.equal(res.status, 200);
  assert.equal(res.body.session.total_absent, 0);
  const sessions = await api(r.base, admin, '/attendance/sessions/');
  assert.equal(sessions.body.results.filter((s: { date: string }) => s.date === DAY).length, 1);
});

test('the summary counts what was recorded', async () => {
  const s = await api(r.base, admin, '/attendance/records/summary/');
  assert.ok(s.body.total_records >= 5);
});

test('statuses and pupils are validated', async () => {
  const bad = await post(teacher, '/attendance/sessions/daily/', { school_class: dashed(r.ids.klass), date: '2026-12-02', records: [{ student: dashed(r.ids.students[0]), status: 'sleeping' }] });
  assert.equal(bad.status, 400);
  const stranger = await post(teacher, '/attendance/sessions/daily/', { school_class: dashed(r.ids.klass), date: '2026-12-02', records: [{ student: '00000000-0000-0000-0000-000000000000', status: 'present' }] });
  assert.equal(stranger.status, 400);
  const date = await post(teacher, '/attendance/sessions/daily/', { school_class: dashed(r.ids.klass), date: 'tomorrow', records: [] });
  assert.equal(date.status, 400);
});

test('a pupil cannot take a register', async () => {
  const pupil = (await login(r.base, 'DEMO-S01')).body.access_token;
  const res = await post(pupil, '/attendance/sessions/daily/', { school_class: dashed(r.ids.klass), date: DAY, records: [] });
  assert.equal(res.status, 403);
});

test('a teacher records a class for a period', async () => {
  const res = await post(teacher, '/attendance/records/bulk_record/', {
    school_class: dashed(r.ids.klass), date: '2026-12-03', period: 'morning',
    records: r.ids.students.map((s, i) => ({ student: dashed(s), status: i === 0 ? 'absent' : 'present' })),
  });
  assert.equal(res.status, 201);
  assert.equal(res.body.records.length, 5);
  const principal = await post(admin, '/attendance/records/bulk_record/', { school_class: dashed(r.ids.klass), date: '2026-12-03', records: [] });
  assert.equal(principal.status, 403);
});
