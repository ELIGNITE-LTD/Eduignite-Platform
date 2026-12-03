import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { api, login, start, type Running } from './helpers';
import { canonical, setLicencePublicKey } from '../src/licence/licence';

let r: Running;
let admin = '';
const pair = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const pub = pair.publicKey.export({ type: 'spki', format: 'pem' }).toString();
const sign = (payload: object, key = pair.privateKey) => crypto.createSign('SHA256').update(canonical(payload)).end().sign(key).toString('base64');
const iso = (ms: number) => new Date(ms).toISOString();
const DAY = 86400000;

before(async () => { setLicencePublicKey(pub); r = await start(); admin = (await login(r.base)).body.access_token; });
after(async () => { setLicencePublicKey(null); await r.stop(); });
const call = (method: string, path: string, b?: unknown) => api(r.base, admin, path, { method, body: b ? JSON.stringify(b) : undefined });
const cert = async (over: Record<string, unknown> = {}, key = pair.privateKey) => {
  const dev = (await call('GET', '/offline/licence/device/')).body;
  const payload = { certVersion: 1, schoolId: dev.school_id, deviceId: dev.device_id, plan: 'annual', issuedAt: iso(Date.now()), expiresAt: iso(Date.now() + 365 * DAY), ...over };
  return { payload, signature: sign(payload, key) };
};

test('a new install is active on its first-year-free term', async () => {
  const s = (await call('GET', '/offline/licence/status/')).body;
  assert.equal(s.status, 'active');
  assert.equal(s.plan, 'first_year_free');
  assert.equal(s.readOnly, false);
  assert.ok(s.daysRemaining >= 364);
});

test('only a certificate signed by the licence key, for this school and device, is accepted', async () => {
  const other = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  assert.equal((await call('POST', '/offline/licence/activate/', { certificate: await cert({}, other.privateKey) })).status, 400);
  assert.equal((await call('POST', '/offline/licence/activate/', { certificate: await cert({ schoolId: 'OTHER' }) })).status, 400);
  assert.equal((await call('POST', '/offline/licence/activate/', { certificate: await cert({ deviceId: 'HW-0000-0000' }) })).status, 400);
  const tampered = await cert();
  tampered.payload.expiresAt = iso(Date.now() + 9999 * DAY);
  assert.equal((await call('POST', '/offline/licence/activate/', { certificate: tampered })).status, 400);
  const ok = await call('POST', '/offline/licence/activate/', { certificate: await cert() });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.plan, 'annual');
});

test('after expiry there is a 7 day grace, then the engine is read-only but still readable', async () => {
  const grace = await call('POST', '/offline/licence/activate/', { certificate: await cert({ expiresAt: iso(Date.now() - 2 * DAY) }) });
  assert.equal(grace.body.status, 'grace');
  assert.equal((await call('POST', '/announcements/announcements/', { title: 'Hi', content: 'x', target: 'ALL' })).status, 201);
  const dead = await call('POST', '/offline/licence/activate/', { certificate: await cert({ expiresAt: iso(Date.now() - 10 * DAY) }) });
  assert.equal(dead.body.status, 'expired');
  assert.equal(dead.body.readOnly, true);
  const blocked = await call('POST', '/announcements/announcements/', { title: 'Hi', content: 'x', target: 'ALL' });
  assert.equal(blocked.status, 403);
  assert.equal(blocked.body.code, 'licence_read_only');
  assert.equal((await call('GET', '/announcements/announcements/')).status, 200);
  // Renewing lifts it.
  assert.equal((await call('POST', '/offline/licence/activate/', { certificate: await cert() })).body.status, 'active');
  assert.equal((await call('POST', '/announcements/announcements/', { title: 'Back', content: 'x', target: 'ALL' })).status, 201);
});

test('winding the clock back puts the engine in read-only mode', async () => {
  r.engine.db.prepare("INSERT INTO engine_licence (key, value) VALUES ('max_seen', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(iso(Date.now() + 2 * DAY));
  const s = (await call('GET', '/offline/licence/status/')).body;
  assert.equal(s.readOnly, true);
  assert.match(s.message, /clock/);
});

test('the administrator gets a short-lived challenge to show the Companion app', async () => {
  const dev = (await call('GET', '/offline/licence/device/')).body;
  const res = await call('POST', '/offline/licence/challenge/', { purpose: 'activation' });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(res.body.schoolId, dev.school_id);
  assert.equal(res.body.deviceId, dev.device_id);
  assert.equal(res.body.purpose, 'activation');
  assert.match(res.body.nonce, /^[0-9a-f]{32}$/);
  assert.equal(Date.parse(res.body.expiresAt) - Date.parse(res.body.createdAt), 5 * 60 * 1000);
  const again = await call('POST', '/offline/licence/challenge/', {});
  assert.notEqual(again.body.nonce, res.body.nonce);
  assert.equal((await call('POST', '/offline/licence/challenge/', { purpose: 'device_replacement' })).status, 400);
  const swap = await call('POST', '/offline/licence/challenge/', { purpose: 'device_replacement', previous_device_id: 'HW-1111-2222' });
  assert.equal(swap.body.previousDeviceId, 'HW-1111-2222');
  assert.equal((await call('POST', '/offline/licence/challenge/', { purpose: 'nonsense' })).status, 400);
});
