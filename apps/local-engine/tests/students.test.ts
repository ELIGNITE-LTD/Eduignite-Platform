import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { api, cloudShape, diffShape, login, start, type Running } from './helpers';

let r: Running;
let token = '';
let teacher = '';
before(async () => {
  r = await start();
  token = (await login(r.base)).body.access_token;
  teacher = (await login(r.base, 'DEMO-TEACHER')).body.access_token;
});
after(async () => { await r.stop(); });

const NEW = { name: 'Contract Pupil', student_class: 'Form 1', gender: 'female', guardian_name: 'Guardian One', guardian_phone: '+237690000001', create_parent_account: true, parent_name: 'Parent One' };

test('detail has the cloud single-student shape', async () => {
  const res = await api(r.base, token, `/students/students/${r.ids.students[0].replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5')}/`);
  assert.equal(res.status, 200);
  assert.deepEqual(diffShape(cloudShape('student_detail'), res.body), []);
});

test('registering a pupil gives them the next matricule, an account and a parent', async () => {
  const res = await api(r.base, token, '/students/students/', { method: 'POST', body: JSON.stringify(NEW) });
  assert.equal(res.status, 201, JSON.stringify(res.body).slice(0, 300));
  assert.deepEqual(diffShape(cloudShape('students_create'), res.body), []);
  assert.equal(res.body.student_matricule, 'LBM-TEST-26ST0001');
  assert.equal(res.body.parent_matricule, 'LBM-TEST-26PA0001');
  assert.equal(res.body.student_class, 'Form 1');
  assert.equal(res.body.school_class_name, 'Form 1');
  const again = await api(r.base, token, '/students/students/', { method: 'POST', body: JSON.stringify({ ...NEW, name: 'Second Pupil', create_parent_account: false }) });
  assert.equal(again.body.student_matricule, 'LBM-TEST-26ST0002');
  assert.equal(again.body.admission_number, '0002');                     // numbers only count the pupils that already hold a plain number
});

test('the new pupil is in the list, and the school count follows', async () => {
  const list = await api(r.base, token, '/students/students/?search=Contract');
  assert.equal(list.body.count, 1);
  const school = await api(r.base, token, `/schools/schools/${r.ids.school}/`);
  assert.equal(school.body.student_count, 7);
});

test('a pupil can be given another class detail, and the cloud update shape is kept', async () => {
  const found = await api(r.base, token, '/students/students/?search=Contract');
  const id = found.body.results[0].id;
  const res = await api(r.base, token, `/students/students/${id}/`, { method: 'PATCH', body: JSON.stringify({ guardian_name: 'Guardian Two' }) });
  assert.equal(res.status, 200);
  assert.deepEqual(diffShape(cloudShape('student_update'), res.body), []);
  assert.equal(res.body.guardian_name, 'Guardian Two');
});

test('validation: a name and a class are required, admission numbers are unique', async () => {
  const noName = await api(r.base, token, '/students/students/', { method: 'POST', body: JSON.stringify({ student_class: 'Form 1' }) });
  assert.equal(noName.status, 400);
  assert.ok(noName.body.name);
  const noClass = await api(r.base, token, '/students/students/', { method: 'POST', body: JSON.stringify({ name: 'X Y' }) });
  assert.equal(noClass.status, 400);
  assert.ok(noClass.body.student_class);
  const dup = await api(r.base, token, '/students/students/', { method: 'POST', body: JSON.stringify({ name: 'Dup One', student_class: 'Form 1', admission_number: 'LBM/26/001' }) });
  assert.equal(dup.status, 400);
  assert.ok(dup.body.admission_number);
});

test('only school administrators register or remove pupils', async () => {
  const made = await api(r.base, teacher, '/students/students/', { method: 'POST', body: JSON.stringify({ name: 'Nope', student_class: 'Form 1' }) });
  assert.equal(made.status, 403);
});

test('removing a pupil removes their account and updates the count', async () => {
  const found = await api(r.base, token, '/students/students/?search=Second');
  const id = found.body.results[0].id;
  const res = await fetch(`${r.base}/students/students/${id}/`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
  assert.equal(res.status, 204);
  const gone = await api(r.base, token, `/students/students/${id}/`);
  assert.equal(gone.status, 404);
  const school = await api(r.base, token, `/schools/schools/${r.ids.school}/`);
  assert.equal(school.body.student_count, 6);
});
