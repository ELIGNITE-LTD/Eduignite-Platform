// Which way this installation runs, and what that changes in the shell. Pure functions (no Electron imports) so they can be tested.
//
//   online   the cloud: the UI talks to api.eduignite.online. This is how the app has always worked, and the default.
//   offline  completely offline: the Local Engine (apps/local-engine) runs on this computer and holds the school's data.
//   client   another computer on the school's network: the UI talks to the school server's Local Engine.
//
// The mode is chosen once at setup and kept in <userData>/mode.json. It is never changed silently.

const fs = require('fs');
const path = require('path');

const ENGINE_PORT = 34614;
const MODES = ['online', 'offline', 'client'];

function modeFile(userData) {
  return path.join(userData, 'mode.json');
}

/** A school server must be on the school's own network: loopback or a private address, never the open internet. */
function isPrivateHost(hostname) {
  if (hostname === 'localhost' || hostname === '127.0.0.1') return true;
  const m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(hostname);
  if (!m) return /\.local$/i.test(hostname);
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}

function validServerUrl(value) {
  try {
    const u = new URL(value);
    return (u.protocol === 'http:' || u.protocol === 'https:') && isPrivateHost(u.hostname);
  } catch {
    return false;
  }
}

function loadMode(userData) {
  try {
    const m = JSON.parse(fs.readFileSync(modeFile(userData), 'utf8'));
    if (MODES.includes(m.mode) && (m.mode !== 'client' || validServerUrl(m.serverUrl))) return m;
  } catch {
    /* no file, or not readable: the default below */
  }
  return { mode: 'online' };
}

function saveMode(userData, m) {
  if (!MODES.includes(m.mode)) throw new Error(`Unknown mode ${m.mode}`);
  if (m.mode === 'client' && !validServerUrl(m.serverUrl)) throw new Error('The school server address must be on the school network.');
  fs.mkdirSync(userData, { recursive: true });
  fs.writeFileSync(modeFile(userData), JSON.stringify(m, null, 2));
}

/** Where the UI should send API calls, or null to keep the address built into the app (the cloud). */
function apiBaseFor(m) {
  if (m.mode === 'offline') return `http://127.0.0.1:${ENGINE_PORT}/api/v1`;
  if (m.mode === 'client' && m.serverUrl) return `${m.serverUrl.replace(/\/+$/, '')}/api/v1`;
  return null;
}

/**
 * The page's Content-Security-Policy as served by the built-in Next server only lets it talk to the cloud and forces https. In the
 * other modes the page must reach the local engine or the school server, so allow that one origin and stop upgrading http to https.
 */
function cspForMode(csp, m) {
  const base = apiBaseFor(m);
  if (!base) return csp;
  const origin = new URL(base).origin;
  return csp
    .replace(/connect-src ([^;]*)/, (_all, sources) => `connect-src ${sources} ${origin}`)
    .replace(/;?\s*upgrade-insecure-requests/, '');
}

/** The header a joined computer adds to requests for its school server (null for any other address or mode). */
function deviceHeader(m, url) {
  if (m.mode !== 'client' || !m.deviceToken || !m.serverUrl || typeof url !== 'string') return null;
  const base = m.serverUrl.replace(/\/+$/, '');
  return url === base || url.startsWith(`${base}/`) ? { name: 'X-EduIgnite-Device', value: m.deviceToken } : null;
}

/** The environment the engine process gets. In offline mode it listens on this computer only. */
function engineEnv(userData, m, base = process.env) {
  return {
    ...base,
    ELECTRON_RUN_AS_NODE: '1',
    EDUIGNITE_DATA_DIR: path.join(userData, 'school'),
    EDUIGNITE_ENGINE_PORT: String(ENGINE_PORT),
    EDUIGNITE_ENGINE_HOST: m.serverMode ? '0.0.0.0' : '127.0.0.1',
  };
}

/** The levels a school picks at setup map to the cloud's three education categories. */
function levelToCategory(level) {
  if (level === 'nursery' || level === 'primary') return 'basic';
  if (level === 'higher') return 'higher';
  return 'secondary';
}

/** What the first-run form sends becomes the Local Engine's setup request. */
function setupPayload(form) {
  const t = (v) => String(v == null ? '' : v).trim();
  return {
    school_name: t(form.school_name), short_name: t(form.short_name), principal_name: t(form.principal_name), admin_password: String(form.admin_password || ''),
    education_category: levelToCategory(form.level), region: t(form.region), city: t(form.city), phone: t(form.phone), email: t(form.email),
  };
}

/** True the first time the app runs on this computer: no choice has been made yet. */
function isFirstRun(userData) {
  return !fs.existsSync(modeFile(userData));
}

/** The addresses other computers on the school network can use to reach this one (private IPv4 addresses only). */
function networkAddresses(interfaces, port = ENGINE_PORT) {
  const out = [];
  for (const list of Object.values(interfaces || {})) {
    for (const i of list || []) {
      if (i.family === 'IPv4' && !i.internal && isPrivateHost(i.address)) out.push(`http://${i.address}:${port}`);
    }
  }
  return out;
}

module.exports = {
  deviceHeader, networkAddresses,
  levelToCategory, setupPayload, isFirstRun, ENGINE_PORT, MODES, loadMode, saveMode, apiBaseFor, cspForMode, engineEnv, validServerUrl, isPrivateHost, modeFile };
