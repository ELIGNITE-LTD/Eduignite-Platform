// Run with: npm run test:unit   (node's built-in runner through tsx)
import test from 'node:test';
import assert from 'node:assert/strict';
import { belongsToCurrentAccount, type HotEntry } from './offline';
import { FORGET_AFTER_MS, MAX_PER_RUN, REFRESH_AFTER_MS, mayRefreshNow, selectRefreshTargets } from './offline-pack';

const NOW = 1_800_000_000_000;
const entry = (over: Partial<HotEntry>): HotEntry => ({ key: 'k', url: '/x', owner: 'u1', lastUsed: NOW - 1000, uses: 1, ...over });

test('the pack never refreshes when offline or switched off', () => {
  assert.equal(mayRefreshNow('wifi', false, undefined), false);
  assert.equal(mayRefreshNow('off', true, undefined), false);
});

test('the pack does not use mobile data or data saver unless the person chose Always', () => {
  assert.equal(mayRefreshNow('wifi', true, { type: 'cellular' }), false);
  assert.equal(mayRefreshNow('wifi', true, { saveData: true }), false);
  assert.equal(mayRefreshNow('always', true, { type: 'cellular', saveData: true }), true);
});

test('the pack assumes a normal connection when the browser says nothing', () => {
  assert.equal(mayRefreshNow('wifi', true, undefined), true);
  assert.equal(mayRefreshNow('wifi', true, { type: 'wifi' }), true);
});

test('only the signed-in account reads are refreshed', () => {
  const out = selectRefreshTargets([entry({ key: 'a' }), entry({ key: 'b', owner: 'u2' })], 'u1', NOW);
  assert.deepEqual(out.map((e) => e.key), ['a']);
});

test('fresh copies and abandoned reads are skipped', () => {
  const out = selectRefreshTargets([
    entry({ key: 'fresh', refreshedAt: NOW - 1000 }),
    entry({ key: 'stale', refreshedAt: NOW - REFRESH_AFTER_MS - 1 }),
    entry({ key: 'abandoned', lastUsed: NOW - FORGET_AFTER_MS - 1 }),
  ], 'u1', NOW);
  assert.deepEqual(out.map((e) => e.key), ['stale']);
});

test('the most used reads come first and a run is capped', () => {
  const many = Array.from({ length: MAX_PER_RUN + 10 }, (_, i) => entry({ key: `k${i}`, uses: i }));
  const out = selectRefreshTargets(many, 'u1', NOW);
  assert.equal(out.length, MAX_PER_RUN);
  assert.equal(out[0].key, `k${MAX_PER_RUN + 9}`);
});

test('queued work is replayed only under the account that recorded it', () => {
  assert.equal(belongsToCurrentAccount({ owner: 'u1' }, 'u1'), true);
  assert.equal(belongsToCurrentAccount({ owner: 'u1' }, 'u2'), false);
});

test('work queued before accounts were recorded belongs to whoever is signed in', () => {
  assert.equal(belongsToCurrentAccount({}, 'u2'), true);
});

test('work done while signed out is replayed whoever signs in later', () => {
  assert.equal(belongsToCurrentAccount({ owner: 'anon' }, 'u2'), true);
});
