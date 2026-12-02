import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { api, login, start, type Running } from './helpers';

let r: Running;
let admin = '';
let teacher = '';
before(async () => { r = await start(); admin = (await login(r.base)).body.access_token; teacher = (await login(r.base, 'DEMO-TEACHER')).body.access_token; });
after(async () => { await r.stop(); });
const send = (t: string, method: string, path: string, b?: unknown) => api(r.base, t, path, { method, body: b ? JSON.stringify(b) : undefined });
const dashed = (h: string) => h.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');

test('the bursar defines a fee for a class and the year defaults to the school year', async () => {
  const made = await send(admin, 'POST', '/fees/fee-structures/', { name: 'PTA levy', amount: '5000', school_class: dashed(r.ids.klass) });
  assert.equal(made.status, 201);
  assert.equal(made.body.amount, '5000.00');
  assert.equal(made.body.academic_year, '2026-2027');
  assert.equal(made.body.school_class_name, 'Form 1');
  assert.equal(made.body.sub_school_name, 'Anglophone General Section');
  const again = await send(admin, 'POST', '/fees/fee-structures/', { name: 'PTA levy', amount: '5000' });
  assert.equal(again.status, 400);
  assert.equal((await send(admin, 'POST', '/fees/fee-structures/', { amount: 10 })).status, 400);
  assert.equal((await send(teacher, 'POST', '/fees/fee-structures/', { name: 'X', amount: 10 })).status, 403);
  const edited = await send(admin, 'PATCH', `/fees/fee-structures/${made.body.id}/`, { amount: 6000 });
  assert.equal(edited.body.amount, '6000.00');
  assert.equal((await send(admin, 'DELETE', `/fees/fee-structures/${made.body.id}/`)).status, 204);
  assert.equal((await send(admin, 'GET', `/fees/fee-structures/${made.body.id}/`)).status, 404);
});

test('a payment is recorded, confirmed into a numbered receipt, and cannot overpay the fee', async () => {
  const fees = await send(admin, 'GET', '/fees/fee-structures/');
  const fee = fees.body.results.find((f: any) => f.name === 'School fees Form 1');
  const pupil = dashed(r.ids.students[0]);
  const over = await send(admin, 'POST', '/fees/payments/', { pupil, fee_structure: fee.id, amount: 60000, payment_method: 'cash' });
  assert.equal(over.status, 400);
  assert.equal(over.body.code, 'amount_exceeds_outstanding');
  const made = await send(admin, 'POST', '/fees/payments/', { pupil, fee_structure: fee.id, amount: 20000, payment_method: 'cash' });
  assert.equal(made.status, 201);
  assert.equal(made.body.status, 'pending');
  assert.equal(made.body.payer_name, 'Biyong Aurelien');
  const ok = await send(admin, 'POST', `/fees/payments/${made.body.id}/confirm/`, {});
  assert.equal(ok.status, 200);
  assert.match(ok.body.payment.receipt_number, /^REC-\d{8}-00001$/);
  assert.equal((await send(admin, 'POST', `/fees/payments/${made.body.id}/confirm/`, {})).status, 400);
  const second = await send(admin, 'POST', '/fees/payments/', { pupil, fee_structure: fee.id, amount: 30000, payment_method: 'bank_transfer' });
  assert.equal(second.status, 201);
  assert.match((await send(admin, 'POST', `/fees/payments/${second.body.id}/confirm/`, {})).body.payment.receipt_number, /-00002$/);
  const full = await send(admin, 'POST', '/fees/payments/', { pupil, fee_structure: fee.id, amount: 1, payment_method: 'cash' });
  assert.equal(full.body.code, 'fee_already_paid');
  const list = await send(admin, 'GET', '/fees/payments/');
  assert.equal(list.body.count, 2);
});

test('a rejected payment frees the fee; teachers cannot take money; method and amount are checked', async () => {
  const fee = (await send(admin, 'GET', '/fees/fee-structures/')).body.results.find((f: any) => f.name === 'School fees Form 1');
  const pupil = dashed(r.ids.students[1]);
  assert.equal((await send(teacher, 'POST', '/fees/payments/', { pupil, amount: 10, payment_method: 'cash' })).status, 403);
  assert.equal((await send(admin, 'POST', '/fees/payments/', { pupil, amount: 0, payment_method: 'cash' })).status, 400);
  assert.equal((await send(admin, 'POST', '/fees/payments/', { pupil, amount: 10, payment_method: 'gold' })).status, 400);
  const p = await send(admin, 'POST', '/fees/payments/', { pupil, fee_structure: fee.id, amount: 50000, payment_method: 'cash' });
  assert.equal(p.status, 201);
  const rej = await send(admin, 'POST', `/fees/payments/${p.body.id}/reject/`, { reason: 'Wrong amount' });
  assert.equal(rej.body.status, 'rejected');
  assert.equal((await send(admin, 'POST', '/fees/payments/', { pupil, fee_structure: fee.id, amount: 50000, payment_method: 'cash' })).status, 201);
});
