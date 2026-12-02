import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { api, login, start, type Running } from './helpers';

let r: Running;
let admin = '';
before(async () => {
  r = await start();
  // Turn the demo school into a French-speaking primary school with one section.
  r.engine.db.prepare("UPDATE schools SET education_category = 'basic', subsystem = 'francophone' WHERE id = ?").run(r.ids.school);
  r.engine.db.prepare("UPDATE sub_schools SET name = 'Section Francophone' WHERE school_id = ?").run(r.ids.school);
  r.engine.db.prepare('UPDATE students_student SET school_class_id = NULL').run();
  r.engine.db.prepare('DELETE FROM grades_grade').run();
  r.engine.db.prepare('DELETE FROM grades_classsubject').run();
  r.engine.db.prepare('DELETE FROM attendance_attendancerecord').run();
  r.engine.db.prepare('DELETE FROM attendance_attendancesession').run();
  r.engine.db.prepare('UPDATE fees_feestructure SET school_class_id = NULL').run();
  r.engine.db.prepare('DELETE FROM school_classes').run();
  admin = (await login(r.base)).body.access_token;
});
after(async () => { await r.stop(); });
const send = (method: string, path: string, b?: unknown) => api(r.base, admin, path, { method, body: b ? JSON.stringify(b) : undefined });

test('a primary school gets the French ladder on first look, and seeding twice adds nothing', async () => {
  const levels = await send('GET', '/schools/hierarchy/levels/');
  assert.equal(levels.status, 200);
  assert.deepEqual(levels.body.map((l: any) => l.name), ['Petite section', 'Moyenne section', 'Grande section', 'SIL', 'CP', 'CE1', 'CE2', 'CM1', 'CM2']);
  assert.equal(levels.body[8].is_final, true);
  const again = await send('POST', '/schools/hierarchy/levels/seed/', {});
  assert.equal(again.status, 200);
  assert.equal(again.body.created.length, 0);
});

test('classes are streams of a level, a typed name finds its level, and a level rename follows into the classes', async () => {
  const levels = (await send('GET', '/schools/hierarchy/levels/')).body;
  const cp = levels.find((l: any) => l.name === 'CP');
  const a = await send('POST', '/schools/hierarchy/classes/', { level: cp.id, stream: 'a' });
  assert.equal(a.status, 201);
  assert.equal(a.body.name, 'CP A');
  assert.equal(a.body.level_name, 'CP');
  assert.equal(a.body.cycle, 'primary');
  assert.equal((await send('POST', '/schools/hierarchy/classes/', { level: cp.id, stream: 'A' })).status, 400);
  const typed = await send('POST', '/schools/hierarchy/classes/', { name: 'CE1 B' });
  assert.equal(typed.status, 201);
  assert.equal(typed.body.level_name, 'CE1');
  assert.equal(typed.body.stream, 'B');
  const nursery = await send('POST', '/schools/hierarchy/classes/', { name: 'Petite section' });
  assert.equal(nursery.body.cycle, 'nursery');
  const renamed = await send('PATCH', `/schools/hierarchy/levels/${cp.id}/`, { name: 'Cours préparatoire' });
  assert.equal(renamed.body.classes_renamed, 1);
  const classes = (await send('GET', '/schools/hierarchy/classes/')).body.results.map((c: any) => c.name);
  assert.ok(classes.includes('Cours préparatoire A'));
  const del = await send('DELETE', `/schools/hierarchy/levels/${cp.id}/`);
  assert.equal(del.status, 400);
  const unused = levels.find((l: any) => l.name === 'CM2');
  assert.equal((await send('DELETE', `/schools/hierarchy/levels/${unused.id}/`)).status, 204);
});

test('the quick setup builds sections, levels and one class per level, and running it again changes nothing', async () => {
  r.engine.db.prepare('DELETE FROM school_classes').run();
  r.engine.db.prepare('DELETE FROM school_class_levels').run();
  r.engine.db.prepare('DELETE FROM sub_schools').run();
  assert.equal((await send('POST', '/schools/hierarchy/setup/quick/', {})).status, 400);
  const first = await send('POST', '/schools/hierarchy/setup/quick/', { languages: ['fr', 'en'], nursery: true, primary: true });
  assert.equal(first.status, 201);
  assert.equal(first.body.classes_created.length, 18);
  assert.deepEqual(first.body.sections.map((s: any) => s.name).sort(), ['English Section', 'French Section']);
  const classes = (await send('GET', '/schools/hierarchy/classes/')).body.results;
  const cp = classes.find((c: any) => c.name === 'CP');
  assert.equal(cp.level_name, 'CP');
  assert.equal(cp.sub_school_name, 'French Section');
  const again = await send('POST', '/schools/hierarchy/setup/quick/', { languages: ['fr', 'en'] });
  assert.equal(again.status, 200);
  assert.equal(again.body.classes_created.length, 0);
});
