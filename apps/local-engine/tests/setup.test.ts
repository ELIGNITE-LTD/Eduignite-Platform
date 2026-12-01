import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { createEngine } from '../src/engine';

async function fresh() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'setup-'));
  const engine = createEngine({ dataDir: dir });
  await new Promise<void>((r) => engine.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${(engine.server.address() as AddressInfo).port}/api/v1`;
  return { base, stop: async () => { await engine.close(); fs.rmSync(dir, { recursive: true, force: true }); } };
}
const send = (base: string, p: string, body?: unknown) => fetch(`${base}${p}`, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });

test('a fresh computer is not configured, then setup makes the school and the principal who can sign in', async () => {
  const { base, stop } = await fresh();
  try {
    assert.equal((await (await send(base, '/setup/status/')).json() as any).configured, false);
    const res = await send(base, '/setup/', { school_name: 'Government Bilingual High School', short_name: 'GBHS', principal_name: 'Ngono Paul', admin_password: 'Secret#2026', education_category: 'secondary', region: 'North West', city: 'Bamenda' });
    assert.equal(res.status, 201);
    const made = await res.json() as any;
    assert.match(made.matricule, /^GBHS\d{2}\d{2}$/);
    assert.match(made.school_id, /^GBHS-[0-9A-F]{4}$/);
    const login = await send(base, '/auth/login/', { matricule: made.matricule, password: 'Secret#2026' });
    assert.equal(login.status, 200);
    const user = (await login.json() as any).user;
    assert.equal(user.role, 'SCHOOL_ADMIN');
    assert.equal(user.school.name, 'Government Bilingual High School');
    assert.equal((await (await send(base, '/setup/status/')).json() as any).configured, true);
  } finally { await stop(); }
});

test('setup runs once only and asks for what it needs', async () => {
  const { base, stop } = await fresh();
  try {
    assert.equal((await send(base, '/setup/', { school_name: '', principal_name: 'X', admin_password: 'Secret#2026' })).status, 400);
    assert.equal((await send(base, '/setup/', { school_name: 'A School', principal_name: 'X', admin_password: 'short' })).status, 400);
    assert.equal((await send(base, '/setup/', { school_name: 'A School', principal_name: 'X', admin_password: 'Secret#2026', education_category: 'wizard' })).status, 400);
    assert.equal((await send(base, '/setup/', { school_name: 'A School', principal_name: 'Boss One', admin_password: 'Secret#2026' })).status, 201);
    assert.equal((await send(base, '/setup/', { school_name: 'Another', principal_name: 'Boss Two', admin_password: 'Secret#2026' })).status, 409);
  } finally { await stop(); }
});
