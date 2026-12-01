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
