// Every endpoint the shared screens call must answer in the cloud's shape. One line per endpoint: [recorded shape, path].
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { api, cloudShape, diffShape, login, start, type Running } from './helpers';

let r: Running;
let token = '';
before(async () => { r = await start(); token = (await login(r.base)).body.access_token; });
after(async () => { await r.stop(); });

const ENDPOINTS: Array<[string, string]> = [
  ['registry_my_apps', '/registry/my-apps/'],
  ['platform_settings', '/platform/settings/'],
  ['platform_events', '/platform/events/'],
  ['community_blogs', '/community/blogs/'],
  ['community_testimonials', '/community/testimonials/'],
  ['ai_credits', '/ai/credits/'],
  ['notifications', '/notifications/notifications/'],
  ['notifications_unread', '/notifications/notifications/unread_count/'],
  ['surveys', '/surveys/'],
  ['staff_remarks', '/staff-remarks/remarks/'],
  ['staff_remarks_mine', '/staff-remarks/remarks/my_remarks/'],
  ['platform_fees', '/platform/fees/'],
  ['hierarchy_sub_admins', '/schools/hierarchy/sub-admins/'],
  ['config_cameroon', '/config/cameroon/'],
  ['sub_schools_of_school', '/schools/{school}/sub-schools/'],
  ['hierarchy_sub_schools', '/schools/hierarchy/sub-schools/'],
  ['hierarchy_subjects', '/schools/hierarchy/subjects/'],
  ['grades_subjects', '/grades/subjects/'],
  ['school_settings_detail', '/schools/settings/{school}/'],
  ['school_settings', '/schools/settings/'],
  ['schools_list', '/schools/schools/'],
  ['users_list', '/users/'],
  ['hierarchy_staff', '/schools/hierarchy/staff/'],
  ['fees_structures', '/fees/fee-structures/'],
  ['announcements', '/announcements/announcements/'],
  ['my_announcements', '/announcements/announcements/my_announcements/'],
  ['announcement_audiences', '/announcements/announcements/audiences/'],
  ['school_my_school', '/schools/schools/my_school/'],
  ['students_registry_summary', '/students/students/registry_summary/'],
  ['students_honour_roll', '/students/students/honour_roll/'],
  ['secondary_setup_summary', '/schools/hierarchy/secondary-setup-summary/'],
  ['attendance_sessions', '/attendance/sessions/'],
  ['attendance_records', '/attendance/records/'],
  ['attendance_records_summary', '/attendance/records/summary/'],
  ['grades_sequences', '/grades/sequences/'],
  ['grades_grades', '/grades/grades/'],
  ['fees_student_school_fees', '/fees/student-school-fees/'],
  ['fees_student_school_fees_summary', '/fees/student-school-fees/summary/'],
  ['orders_my_referral', '/orders/orders/my-referral/'],
  ['users_list', '/users/by_school/?school_id={school}'],
];

for (const [name, path] of ENDPOINTS) {
  test(`${path} has the cloud shape (${name})`, async () => {
    const res = await api(r.base, token, path.replace('{school}', r.ids.school));
    assert.equal(res.status, 200, JSON.stringify(res.body).slice(0, 200));
    assert.deepEqual(diffShape(cloudShape(name), res.body), []);
  });
}

test('the offline edition lists only the modules it runs', async () => {
  const res = await api(r.base, token, '/registry/my-apps/');
  const keys = res.body.apps.map((a: { key: string }) => a.key);
  assert.ok(keys.includes('students') && keys.includes('attendance') && keys.includes('fees'));
  assert.ok(!keys.includes('chat') && !keys.includes('live_classes') && !keys.includes('ai_features'));
});

test('lists carry real rows when there are some', async () => {
  const subjects = await api(r.base, token, '/schools/hierarchy/subjects/');
  assert.equal(subjects.body.count, 1);
  assert.equal(subjects.body.results[0].subject_name, 'Mathematics');
  const fees = await api(r.base, token, '/fees/fee-structures/');
  assert.equal(fees.body.results[0].amount, '50000.00');
  const staff = await api(r.base, token, '/schools/hierarchy/staff/');
  assert.equal(staff.body.count, 2);                           // the principal and the teacher, not the pupils
  const notes = await api(r.base, token, '/announcements/announcements/');
  assert.equal(notes.body.results[0].title, 'Parents meeting');
});

test('a class list is the student shape, and needs a class name', async () => {
  const bad = await api(r.base, token, '/students/students/class_list/');
  assert.equal(bad.status, 400);
  const ok = await api(r.base, token, '/students/students/class_list/?class_name=Form%201');
  assert.equal(ok.status, 200);
  assert.equal(ok.body.length, 5);
  assert.deepEqual(diffShape(cloudShape('students_list') as any, { count: 5, next: null, previous: null, results: ok.body }), []);
});

test('the principal sees attendance and marks that were recorded', async () => {
  const summary = await api(r.base, token, '/attendance/records/summary/');
  assert.equal(summary.body.total_records, 5);
  assert.equal(summary.body.absent, 1);
  const grades = await api(r.base, token, '/grades/grades/');
  assert.equal(grades.body.results[0].grade_letter, 'B');
  assert.equal(grades.body.results[0].score, '15.50');
});

test('the setup checklist reflects what the school has set up', async () => {
  const res = await api(r.base, token, '/schools/hierarchy/secondary-setup-summary/');
  assert.equal(res.body.counts.classes, 1);
  assert.equal(res.body.counts.pupils, 5);
  assert.equal(res.body.next_step, 'class_masters');
});
