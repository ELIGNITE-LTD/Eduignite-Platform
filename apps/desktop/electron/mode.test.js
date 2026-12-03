// Run with: node --test electron/mode.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { ENGINE_PORT, loadMode, saveMode, apiBaseFor, cspForMode, engineEnv, validServerUrl, levelToCategory, setupPayload, isFirstRun, networkAddresses, deviceHeader } = require('./mode');

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'mode-'));
const CSP = "default-src 'self'; connect-src 'self' https://api.eduignite.online wss: https:; frame-src 'self'; upgrade-insecure-requests";

test('with no file the app runs online, as it always has', () => {
  assert.deepEqual(loadMode(dir()), { mode: 'online' });
});

test('a mode survives a restart', () => {
  const d = dir();
  saveMode(d, { mode: 'offline' });
  assert.equal(loadMode(d).mode, 'offline');
});

test('a damaged or unknown mode file falls back to online', () => {
  const d = dir();
  fs.writeFileSync(path.join(d, 'mode.json'), '{not json');
  assert.equal(loadMode(d).mode, 'online');
  fs.writeFileSync(path.join(d, 'mode.json'), JSON.stringify({ mode: 'weird' }));
  assert.equal(loadMode(d).mode, 'online');
});

test('a school server must be on the school network, never the open internet', () => {
  assert.equal(validServerUrl('http://192.168.1.20:34614'), true);
  assert.equal(validServerUrl('http://10.0.0.5:34614'), true);
  assert.equal(validServerUrl('http://172.20.1.2:34614'), true);
  assert.equal(validServerUrl('http://school-pc.local:34614'), true);
  assert.equal(validServerUrl('https://example.com'), false);
  assert.equal(validServerUrl('http://8.8.8.8:34614'), false);
  assert.equal(validServerUrl('ftp://192.168.1.2'), false);
  assert.throws(() => saveMode(dir(), { mode: 'client', serverUrl: 'https://example.com' }));
});

test('the API address follows the mode; online keeps the address built into the app', () => {
  assert.equal(apiBaseFor({ mode: 'online' }), null);
  assert.equal(apiBaseFor({ mode: 'offline' }), `http://127.0.0.1:${ENGINE_PORT}/api/v1`);
  assert.equal(apiBaseFor({ mode: 'client', serverUrl: 'http://192.168.1.20:34614/' }), 'http://192.168.1.20:34614/api/v1');
});

test('the page policy is untouched online and opened to exactly one origin otherwise', () => {
  assert.equal(cspForMode(CSP, { mode: 'online' }), CSP);
  const offline = cspForMode(CSP, { mode: 'offline' });
  assert.match(offline, /connect-src 'self' https:\/\/api\.eduignite\.online wss: https: http:\/\/127\.0\.0\.1:34614/);
  assert.doesNotMatch(offline, /upgrade-insecure-requests/);
  const client = cspForMode(CSP, { mode: 'client', serverUrl: 'http://192.168.1.20:34614' });
  assert.match(client, /http:\/\/192\.168\.1\.20:34614/);
});

test('the engine listens on this computer only unless server mode is on', () => {
  assert.equal(engineEnv('/u', { mode: 'offline' }, {}).EDUIGNITE_ENGINE_HOST, '127.0.0.1');
  assert.equal(engineEnv('/u', { mode: 'offline', serverMode: true }, {}).EDUIGNITE_ENGINE_HOST, '0.0.0.0');
  assert.equal(engineEnv('/u', { mode: 'offline' }, {}).ELECTRON_RUN_AS_NODE, '1');
});

test('the first run is the one with no saved choice', () => {
  const d = dir();
  assert.equal(isFirstRun(d), true);
  saveMode(d, { mode: 'offline' });
  assert.equal(isFirstRun(d), false);
});

test('school levels map to the cloud education categories', () => {
  assert.equal(levelToCategory('nursery'), 'basic');
  assert.equal(levelToCategory('primary'), 'basic');
  assert.equal(levelToCategory('secondary'), 'secondary');
  assert.equal(levelToCategory('higher'), 'higher');
  assert.equal(levelToCategory('anything else'), 'secondary');
});

test('the setup form becomes the engine setup request, trimmed, with the password untouched', () => {
  const p = setupPayload({ school_name: '  GBHS Bamenda ', short_name: ' gbhs', level: 'primary', principal_name: 'A B', admin_password: ' pass word 1 ', city: 'Bamenda' });
  assert.equal(p.school_name, 'GBHS Bamenda');
  assert.equal(p.short_name, 'gbhs');
  assert.equal(p.education_category, 'basic');
  assert.equal(p.admin_password, ' pass word 1 ');
  assert.equal(p.region, '');
});

test('only the school network addresses are offered to other computers', () => {
  const nics = {
    lo: [{ family: 'IPv4', address: '127.0.0.1', internal: true }],
    wifi: [{ family: 'IPv4', address: '192.168.1.20', internal: false }, { family: 'IPv6', address: 'fe80::1', internal: false }],
    wan: [{ family: 'IPv4', address: '41.202.1.9', internal: false }],
  };
  assert.deepEqual(networkAddresses(nics), ['http://192.168.1.20:34614']);
});

test('a joined computer sends its device token to its school server and to no other address', () => {
  const m = { mode: 'client', serverUrl: 'http://192.168.1.20:34614', deviceToken: 'tok123' };
  assert.deepEqual(deviceHeader(m, 'http://192.168.1.20:34614/api/v1/students/'), { name: 'X-EduIgnite-Device', value: 'tok123' });
  assert.equal(deviceHeader(m, 'http://192.168.1.20:34614.evil.example/api/v1/'), null);
  assert.equal(deviceHeader(m, 'https://api.eduignite.online/api/v1/'), null);
  assert.equal(deviceHeader({ mode: 'offline' }, 'http://127.0.0.1:34614/api/v1/'), null);
  assert.equal(deviceHeader({ mode: 'client', serverUrl: m.serverUrl }, 'http://192.168.1.20:34614/api/v1/'), null);
});

test('the device token is kept with the saved client mode', () => {
  const d = dir();
  saveMode(d, { mode: 'client', serverUrl: 'http://192.168.1.20:34614', deviceToken: 'tok123' });
  assert.equal(loadMode(d).deviceToken, 'tok123');
});
