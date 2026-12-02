import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { api, login, start, type Running } from './helpers';
import { deviceGate } from '../src/lan/pairing';

let r: Running;
let admin = '';
let teacher = '';
before(async () => { r = await start(); admin = (await login(r.base)).body.access_token; teacher = (await login(r.base, 'DEMO-TEACHER')).body.access_token; });
after(async () => { await r.stop(); });
const call = (t: string, method: string, path: string, b?: unknown) => api(r.base, t, path, { method, body: b ? JSON.stringify(b) : undefined });

test('only the school administrator makes pairing codes; a code works once and gives a token', async () => {
  assert.equal((await call(teacher, 'POST', '/offline/server/pairing-code/')).status, 403);
  const made = await call(admin, 'POST', '/offline/server/pairing-code/');
  assert.equal(made.status, 201);
  assert.match(made.body.code, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  const pair = (code: string) => fetch(`${r.base}/offline/pair/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, device_name: 'Bursar PC' }) });
  const ok = await pair(made.body.code.toLowerCase());
  assert.equal(ok.status, 201);
  const paired: any = await ok.json();
  assert.equal(paired.token.length, 64);
  assert.equal((await pair(made.body.code)).status, 400, 'a code is single use');
  assert.equal((await pair('')).status, 400);
  const devices = (await call(admin, 'GET', '/offline/server/devices/')).body;
  assert.equal(devices.length, 1);
  assert.equal(devices[0].name, 'Bursar PC');
  assert.equal(JSON.stringify(devices).includes(paired.token), false, 'the token itself is never stored or listed');

  // Another machine: refused without a token, served with it, refused again once revoked.
  const db = r.engine.db;
  assert.equal(deviceGate(db, '192.168.1.20', '/students/students/', undefined)?.status, 403);
  assert.equal(deviceGate(db, '192.168.1.20', '/students/students/', 'f'.repeat(64))?.status, 403);
  assert.equal(deviceGate(db, '192.168.1.20', '/students/students/', paired.token), null);
  assert.equal(deviceGate(db, '192.168.1.20', '/offline/pair/', undefined), null, 'pairing itself must be reachable');
  assert.equal(deviceGate(db, '127.0.0.1', '/students/students/', undefined), null, 'this computer is never gated');
  assert.equal((await call(admin, 'DELETE', `/offline/server/devices/${devices[0].id}/`)).status, 204);
  assert.equal(deviceGate(db, '192.168.1.20', '/students/students/', paired.token)?.status, 403);
});

test('too many wrong codes are slowed down', async () => {
  const { redeemPairingCode } = await import('../src/lan/pairing');
  for (let i = 0; i < 5; i += 1) assert.equal((redeemPairingCode(r.engine.db, 'WRONG123', 'x', '10.0.0.9') as any).status, 400);
  assert.equal((redeemPairingCode(r.engine.db, 'WRONG123', 'x', '10.0.0.9') as any).status, 429);
});
