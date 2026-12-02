import crypto from 'node:crypto';
import { insertRow, nowStamp } from '../db/rows';
import { badRequest, forbidden, notFound, pageParams, paginated } from '../http/drf';
import type { Ctx, Router } from '../http/server';
import { dec, iso, str, strOrNull, uuidIn, uuidOut, type Row } from '../serializers/common';
import { serializeFee } from './lists';

/**
 * Fee structures and payments, offline. Port of apps/fees/views.py for the bursar's daily work: define a fee, record cash or bank
 * money for a pupil, confirm it into a numbered receipt, or reject it. Online-only parts (mobile money, pay links, QR verification,
 * platform charges) do not exist offline. A pupil's payments still count whether they were taken against the login or the pupil record.
 */
const FINANCE = ['SCHOOL_ADMIN', 'SUB_ADMIN', 'BURSAR'];
const METHODS = ['mtn_momo', 'orange_money', 'mobile_money', 'cash', 'bank_transfer'];
const one = (db: Ctx['db'], sql: string, ...a: unknown[]) => db.prepare(sql).get(...a) as Row | undefined;
const isFinance = (ctx: Ctx) => FINANCE.includes(String(ctx.user?.role));
const school = (ctx: Ctx) => String(ctx.user?.school_id ?? '');
const money = (n: number) => Math.round(n * 100) / 100;

// ---------- fee structures ----------

function schoolYear(ctx: Ctx): string {
  const s = one(ctx.db, 'SELECT academic_year FROM school_settings WHERE school_id = ?', school(ctx));
  return str(s?.academic_year) || String(new Date().getFullYear());
}

function feeFields(ctx: Ctx, existing?: Row): { error?: ReturnType<typeof badRequest>; values?: Record<string, unknown> } {
  const { db, body } = ctx;
  const b = body ?? {};
  const has = (k: string) => k in b;
  const name = has('name') ? str(b.name).trim() : str(existing?.name);
  if (!name) return { error: badRequest({ name: ['This field is required.'] }) };
  const rawAmount = has('amount') ? b.amount : existing?.amount;
  const amount = Number(rawAmount);
  if (rawAmount === undefined || rawAmount === null || rawAmount === '' || !Number.isFinite(amount)) return { error: badRequest({ amount: [rawAmount === undefined ? 'This field is required.' : 'A valid number is required.'] }) };
  if (amount < 0) return { error: badRequest({ amount: ['Ensure this value is greater than or equal to 0.'] }) };
  const values: Record<string, unknown> = { name, amount: money(amount) };
  let sub = has('sub_school') ? (b.sub_school ? uuidIn(b.sub_school) : null) : (existing?.sub_school_id as string | null | undefined) ?? null;
  let klass = has('school_class') ? (b.school_class ? uuidIn(b.school_class) : null) : (existing?.school_class_id as string | null | undefined) ?? null;
  if (klass) {
    const c = one(db, 'SELECT id, sub_school_id FROM school_classes WHERE id = ? AND school_id = ?', klass, school(ctx));
    if (!c) return { error: badRequest({ school_class: ['Choose a class that belongs to your school.'] }) };
    if (c.sub_school_id) sub = String(c.sub_school_id);   // a class's own section wins, so the fee never contradicts itself
  }
  if (sub && !one(db, 'SELECT id FROM sub_schools WHERE id = ? AND school_id = ?', sub, school(ctx))) return { error: badRequest({ sub_school: ['Choose a sub-school that belongs to your school.'] }) };
  values.school_class_id = klass; values.sub_school_id = sub;
  values.role = str(has('role') ? b.role : existing?.role) || 'STUDENT';
  values.currency = str(has('currency') ? b.currency : existing?.currency).toUpperCase() || 'XAF';
  values.academic_year = str(has('academic_year') ? b.academic_year : existing?.academic_year).trim() || schoolYear(ctx);
  values.due_date = has('due_date') ? (b.due_date || null) : (existing?.due_date ?? null);
  values.is_mandatory = has('is_mandatory') ? (b.is_mandatory === false || b.is_mandatory === 'false' || b.is_mandatory === 0 ? 0 : 1) : (existing ? existing.is_mandatory : 1);
  values.description = has('description') ? (b.description ? str(b.description) : null) : (existing?.description ?? null);
  const dup = one(db, 'SELECT id FROM fees_feestructure WHERE school_id = ? AND name = ? AND academic_year = ?' + (existing ? ' AND id <> ?' : ''), ...[school(ctx), name, values.academic_year, ...(existing ? [existing.id] : [])]);
  if (dup) return { error: badRequest({ non_field_errors: ['The fields school, name, academic_year must make a unique set.'] }) };
  return { values };
}

function createFee(ctx: Ctx) {
  if (!isFinance(ctx)) return forbidden('Only bursars and school administrators can create fee structures.');
  const r = feeFields(ctx);
  if (r.error) return r.error;
  const row = insertRow(ctx.db, 'fees_feestructure', { school_id: school(ctx), ...r.values });
  return { status: 201, body: serializeFee(ctx.db, one(ctx.db, 'SELECT * FROM fees_feestructure WHERE id = ?', row.id) as Row) };
}

const myFee = (ctx: Ctx) => one(ctx.db, 'SELECT * FROM fees_feestructure WHERE id = ? AND school_id = ?', uuidIn(ctx.params.id), school(ctx));

function getFee(ctx: Ctx) {
  if (!isFinance(ctx)) return notFound();
  const f = myFee(ctx);
  return f ? { status: 200, body: serializeFee(ctx.db, f) } : notFound();
}

function patchFee(ctx: Ctx) {
  if (!isFinance(ctx)) return notFound();
  const f = myFee(ctx);
  if (!f) return notFound();
  const r = feeFields(ctx, f);
  if (r.error) return r.error;
  const keys = Object.keys(r.values!);
  ctx.db.prepare(`UPDATE fees_feestructure SET ${keys.map((k) => `${k} = ?`).join(', ')}, modified = ? WHERE id = ?`).run(...keys.map((k) => (r.values as any)[k]), nowStamp(), f.id);
  return { status: 200, body: serializeFee(ctx.db, myFee(ctx) as Row) };
}

function deleteFee(ctx: Ctx) {
  if (!isFinance(ctx)) return notFound();
  const f = myFee(ctx);
  if (!f) return notFound();
  ctx.db.prepare('UPDATE fees_payment SET fee_structure_id = NULL WHERE fee_structure_id = ?').run(f.id);
  ctx.db.prepare('DELETE FROM fees_feestructure WHERE id = ?').run(f.id);
  return { status: 204, body: null };
}

// ---------- payments ----------

/** What is paid against one fee for one person, and what is left. Pending money counts; rejected money came back. */
export function feeState(ctx: Ctx, fee: Row, userId: string | null, studentId: string | null) {
  const clauses: string[] = []; const args: unknown[] = [fee.id];
  if (userId) { clauses.push('payer_id = ?'); args.push(userId); }
  if (studentId) { clauses.push('student_id = ?'); args.push(studentId); }
  const paid = clauses.length
    ? Number((one(ctx.db, `SELECT COALESCE(SUM(amount), 0) AS t FROM fees_payment WHERE fee_structure_id = ? AND status IN ('pending','confirmed') AND (${clauses.join(' OR ')})`, ...args) as Row).t)
    : 0;
  const total = Number(fee.amount);
  return { total, paid, outstanding: Math.max(money(total - paid), 0) };
}

function nextReceipt(ctx: Ctx): string {
  const day = new Date().toISOString().slice(0, 10).split('-').join('');
  const prefix = `REC-${day}-`;
  const last = one(ctx.db, 'SELECT receipt_number FROM fees_payment WHERE receipt_number LIKE ? ORDER BY receipt_number DESC LIMIT 1', `${prefix}%`);
  let seq = last ? Number(String(last.receipt_number).split('-').pop()) + 1 : 1;
  if (!Number.isFinite(seq)) seq = 1;
  return `${prefix}${String(seq).padStart(5, '0')}`;
}

const reference = () => `PAY-${new Date().toISOString().replace(/\D/g, '').slice(0, 14)}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

function payerName(db: Ctx['db'], p: Row): string {
  if (p.payer_id) return str(one(db, 'SELECT name FROM users WHERE id = ?', p.payer_id)?.name);
  return p.student_id ? str(one(db, 'SELECT name FROM students_student WHERE id = ?', p.student_id)?.name) : '';
}

function listItem(db: Ctx['db'], p: Row) {
  const fee = p.fee_structure_id ? one(db, 'SELECT name FROM fees_feestructure WHERE id = ?', p.fee_structure_id) : undefined;
  const bursar = p.bursar_id ? one(db, 'SELECT name FROM users WHERE id = ?', p.bursar_id) : undefined;
  return {
    amount: dec(p.amount) ?? '0.00', bursar_name: bursar ? str(bursar.name) : null, created: iso(p.created), currency: str(p.currency), fee_name: fee ? str(fee.name) : null,
    id: uuidOut(p.id), payer: uuidOut(p.payer_id), payer_name: payerName(db, p), payment_date: str(p.payment_date), payment_method: str(p.payment_method),
    reference_number: str(p.reference_number), status: str(p.status),
  };
}

function detail(db: Ctx['db'], p: Row) {
  const sch = one(db, 'SELECT * FROM schools WHERE id = ?', p.school_id) ?? {};
  const fee = p.fee_structure_id ? one(db, 'SELECT * FROM fees_feestructure WHERE id = ?', p.fee_structure_id) : undefined;
  const settings = one(db, 'SELECT academic_year FROM school_settings WHERE school_id = ?', p.school_id);
  const stu = p.student_id ? one(db, 'SELECT * FROM students_student WHERE id = ?', p.student_id)
    : p.payer_id ? one(db, 'SELECT * FROM students_student WHERE user_id = ?', p.payer_id) : undefined;
  const payer = p.payer_id ? one(db, 'SELECT matricule FROM users WHERE id = ?', p.payer_id) : undefined;
  const address = [str(sch.address), str(sch.city_village)].map((x) => x.trim()).filter(Boolean).join(', ');
  return {
    ...listItem(db, p),
    academic_year: str(fee?.academic_year) || str(settings?.academic_year), bursar: uuidOut(p.bursar_id), confirmed_at: iso(p.confirmed_at),
    fee_structure: uuidOut(p.fee_structure_id), fee_structure_detail: fee ? serializeFee(db, fee) : null, invoice: null, modified: iso(p.modified), notes: strOrNull(p.notes),
    payer_class: str(stu?.student_class), payer_matricule: str(payer?.matricule) || str(stu?.matricule), qr_code: '', receipt_number: strOrNull(p.receipt_number),
    school_address: address, school_logo: strOrNull(sch.logo), school_motto: str(sch.motto), school_name: str(sch.name), verify_url: '',
  };
}

const minePay = (ctx: Ctx) => one(ctx.db, 'SELECT * FROM fees_payment WHERE id = ? AND school_id = ?', uuidIn(ctx.params.id), school(ctx));

function listPayments(ctx: Ctx) {
  const where = ['school_id = ?']; const args: unknown[] = [school(ctx)];
  if (!isFinance(ctx)) { where.push('payer_id = ?'); args.push(ctx.user?.id); }
  for (const k of ['status', 'payment_method']) { const v = ctx.query.get(k); if (v) { where.push(`${k} = ?`); args.push(v); } }
  const feeQ = ctx.query.get('fee_structure'); if (feeQ) { where.push('fee_structure_id = ?'); args.push(uuidIn(feeQ)); }
  const w = where.join(' AND ');
  const total = Number((one(ctx.db, `SELECT COUNT(*) AS n FROM fees_payment WHERE ${w}`, ...args) as Row).n);
  const { size, offset } = pageParams(ctx);
  const rows = ctx.db.prepare(`SELECT * FROM fees_payment WHERE ${w} ORDER BY created DESC LIMIT ? OFFSET ?`).all(...args, size, offset) as Row[];
  return { status: 200, body: paginated(ctx, total, rows.map((r) => listItem(ctx.db, r))) };
}

function getPayment(ctx: Ctx) {
  const p = minePay(ctx);
  if (!p || (!isFinance(ctx) && p.payer_id !== ctx.user?.id)) return notFound();
  return { status: 200, body: detail(ctx.db, p) };
}

function createPayment(ctx: Ctx) {
  const { db, body } = ctx;
  const b = body ?? {};
  if (!isFinance(ctx)) return forbidden('Only bursars and administrators can record school fee payments.');
  const amount = Number(b.amount);
  if (b.amount === undefined || b.amount === null || b.amount === '') return badRequest({ amount: ['This field is required.'] });
  if (!Number.isFinite(amount)) return badRequest({ amount: ['A valid number is required.'] });
  if (amount <= 0) return badRequest({ amount: ['Amount must be greater than 0.'] });
  const method = str(b.payment_method).trim();
  if (!method) return badRequest({ payment_method: ['This field is required.'] });
  if (!METHODS.includes(method)) return badRequest({ payment_method: [`"${method}" is not a valid choice.`] });
  const date = str(b.payment_date).trim() || new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return badRequest({ payment_date: ['Date has wrong format. Use one of these formats instead: YYYY-MM-DD.'] });

  let studentId: string | null = null; let payerId: string | null = null;
  if (b.pupil) {
    const pupil = one(db, 'SELECT id, user_id FROM students_student WHERE id = ? AND school_id = ?', uuidIn(b.pupil), school(ctx));
    if (!pupil) return { status: 404, body: { detail: 'No such pupil at this school.' } };
    studentId = String(pupil.id); payerId = pupil.user_id ? String(pupil.user_id) : null;
  } else if (b.payer) {
    const u = one(db, 'SELECT id FROM users WHERE id = ? AND school_id = ?', uuidIn(b.payer), school(ctx));
    if (!u) return badRequest({ payer: ['Invalid pk - object does not exist.'] });
    payerId = String(u.id);
  } else payerId = String(ctx.user?.id);

  let fee: Row | undefined;
  if (b.fee_structure) {
    fee = one(db, 'SELECT * FROM fees_feestructure WHERE id = ? AND school_id = ?', uuidIn(b.fee_structure), school(ctx));
    if (!fee) return badRequest({ fee_structure: ['Invalid pk - object does not exist.'] });
    const st = feeState(ctx, fee, payerId, studentId);
    if (st.outstanding <= 0) return badRequest({ detail: `"${fee.name}" is already fully paid for this student. It cannot be recorded again.`, code: 'fee_already_paid' });
    if (amount > st.outstanding) return badRequest({ detail: `Only ${dec(st.outstanding)} ${str(fee.currency) || 'XAF'} is outstanding on "${fee.name}" for this student.`, code: 'amount_exceeds_outstanding' });
  }
  const row = insertRow(db, 'fees_payment', {
    school_id: school(ctx), payer_id: payerId, student_id: studentId, fee_structure_id: fee ? fee.id : null, bursar_id: ctx.user?.id, amount: money(amount),
    currency: str(b.currency).toUpperCase() || str(fee?.currency) || 'XAF', payment_method: method, reference_number: reference(), status: 'pending', payment_date: date,
    notes: b.notes ? str(b.notes) : null, source: '',
  });
  return { status: 201, body: detail(db, one(db, 'SELECT * FROM fees_payment WHERE id = ?', row.id) as Row) };
}

function confirm(ctx: Ctx) {
  if (!isFinance(ctx)) return forbidden('Only bursars and administrators can confirm payments.');
  const p = minePay(ctx);
  if (!p) return notFound();
  if (p.status !== 'pending') return badRequest({ error: `Payment is already ${p.status}.` });
  const wanted = ctx.body?.receipt_number ? str(ctx.body.receipt_number).trim() : '';
  if (wanted && one(ctx.db, 'SELECT id FROM fees_payment WHERE receipt_number = ?', wanted)) return badRequest({ receipt_number: ['payment with this receipt number already exists.'] });
  ctx.db.prepare("UPDATE fees_payment SET status = 'confirmed', confirmed_at = ?, receipt_number = ?, modified = ? WHERE id = ?").run(nowStamp(), wanted || nextReceipt(ctx), nowStamp(), p.id);
  return { status: 200, body: { payment: detail(ctx.db, one(ctx.db, 'SELECT * FROM fees_payment WHERE id = ?', p.id) as Row), invoice: null } };
}

function reject(ctx: Ctx) {
  if (!isFinance(ctx)) return forbidden('Only bursars and administrators can reject payments.');
  const p = minePay(ctx);
  if (!p) return notFound();
  if (p.status !== 'pending') return badRequest({ error: 'Only pending payments can be rejected.' });
  ctx.db.prepare("UPDATE fees_payment SET status = 'rejected', notes = ?, modified = ? WHERE id = ?").run(str(ctx.body?.reason), nowStamp(), p.id);
  return { status: 200, body: detail(ctx.db, one(ctx.db, 'SELECT * FROM fees_payment WHERE id = ?', p.id) as Row) };
}

export function registerFees(router: Router): void {
  router.post('/fees/fee-structures/', createFee);
  router.get('/fees/fee-structures/{id}/', getFee);
  router.patch('/fees/fee-structures/{id}/', patchFee);
  router.put('/fees/fee-structures/{id}/', patchFee);
  router.delete('/fees/fee-structures/{id}/', deleteFee);
  router.get('/fees/payments/', listPayments);
  router.post('/fees/payments/', createPayment);
  router.get('/fees/payments/{id}/', getPayment);
  router.post('/fees/payments/{id}/confirm/', confirm);
  router.post('/fees/payments/{id}/reject/', reject);
}
