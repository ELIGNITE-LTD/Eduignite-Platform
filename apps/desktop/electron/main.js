// EduIgnite Desktop — Electron shell.
//
// The desktop app is the exact web frontend (Next.js) running inside a native
// window. In production we launch the Next standalone server as a child
// process (using Electron's bundled Node via ELECTRON_RUN_AS_NODE) and load it
// in a BrowserWindow, so the UI, styling and behaviour are byte-identical to
// the web application. It talks to the same api.eduignite.online backend.

const { app, BrowserWindow, shell, Menu, session, ipcMain, dialog } = require('electron');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');
const { initAutoUpdater } = require('./autoUpdate');
const modeLib = require('./mode');

// The renderer is served from http://127.0.0.1 but the API lives on
// api.eduignite.online, which only allow-lists the web domain. A browser would
// block those cross-origin responses (CORS), so we inject permissive CORS
// headers on responses from our own backend — the standard way a trusted
// desktop app talks to a CORS-protected API it owns. Auth uses Bearer tokens
// (no cookies), so a wildcard origin is safe here.
const API_HOSTS = [
  'https://api.eduignite.online/*',
  'http://api.eduignite.online/*',
];

// Electron allows one onHeadersReceived listener per session, so this one handles both jobs: the cloud API's CORS headers (online), and the
// page's own Content-Security-Policy when the app talks to a local engine or a school server instead (see mode.js).
function installHeaderHooks() {
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const responseHeaders = details.responseHeaders || {};
    const isApi = API_HOSTS.some((h) => details.url.startsWith(h.replace('/*', '')));
    if (isApi) {
      for (const key of Object.keys(responseHeaders)) {
        if (key.toLowerCase().startsWith('access-control-')) {
          delete responseHeaders[key];
        }
      }
      responseHeaders['Access-Control-Allow-Origin'] = ['*'];
      responseHeaders['Access-Control-Allow-Methods'] = [
        'GET,POST,PUT,PATCH,DELETE,OPTIONS',
      ];
      responseHeaders['Access-Control-Allow-Headers'] = ['*'];
    } else if (details.url.startsWith(APP_URL) && modeLib.apiBaseFor(runtimeMode)) {
      for (const key of Object.keys(responseHeaders)) {
        if (key.toLowerCase() === 'content-security-policy') {
          responseHeaders[key] = responseHeaders[key].map((v) => modeLib.cspForMode(v, runtimeMode));
        }
      }
    }
    callback({ responseHeaders });
  });
}

// A computer that joined a school server sends its own device token with every request to that server (mode.js deviceHeader).
function installDeviceHeader() {
  session.defaultSession.webRequest.onBeforeSendHeaders((details, callback) => {
    const requestHeaders = details.requestHeaders || {};
    const header = modeLib.deviceHeader(runtimeMode, details.url);
    if (header) requestHeaders[header.name] = header.value;
    callback({ requestHeaders });
  });
}

const PORT = 34613;
const HOST = '127.0.0.1';
const APP_URL = `http://${HOST}:${PORT}`;

let serverProcess = null;
let engineProcess = null;
let mainWindow = null;
let firstRun = false;
// How this installation runs (online, offline, or a computer on a school server's network). EDUIGNITE_MODE overrides it for testing.
let runtimeMode = { mode: 'online' };

function resolveMode() {
  const forced = process.env.EDUIGNITE_MODE;
  if (forced && modeLib.MODES.includes(forced) && forced !== 'client') return { mode: forced };
  return modeLib.loadMode(app.getPath('userData'));
}

// Plain HTTP to the Local Engine from the shell (setup and health checks).
function engineRequest(method, urlPath, body, base) {
  return new Promise((resolve, reject) => {
    const target = new URL(urlPath, base || `http://127.0.0.1:${modeLib.ENGINE_PORT}`);
    const payload = body ? JSON.stringify(body) : null;
    const req = http.request(target, { method, headers: payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {} }, (res) => {
      let text = '';
      res.on('data', (c) => { text += c; });
      res.on('end', () => {
        let json = null;
        try { json = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
        resolve({ status: res.statusCode, json });
      });
    });
    req.on('error', reject);
    req.setTimeout(8000, () => req.destroy(new Error('timed out')));
    if (payload) req.write(payload);
    req.end();
  });
}

async function waitForEngine(attempts = 60) {
  for (let i = 0; i < attempts; i += 1) {
    try {
      const r = await engineRequest('GET', '/api/v1/setup/status/');
      if (r.status === 200) return true;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

// Completely offline schools can share their records with other computers on the school network (no internet needed).
function toggleSchoolNetwork() {
  const sharing = Boolean(runtimeMode.serverMode);
  const addresses = modeLib.networkAddresses(os.networkInterfaces());
  const message = sharing
    ? `This computer is shared with other computers on the school network.\n\nOn each other computer, install EduIgnite, choose "Join my school's computer" and type one of these addresses:\n\n${addresses.join('\n') || '(no school network found)'}`
    : 'Other computers on your school network can use the records kept on this computer, without internet.\n\nTurn sharing on? Windows may ask to allow EduIgnite through the firewall: choose Private networks.';
  dialog.showMessageBox(mainWindow, { type: 'question', title: 'School network', message, buttons: sharing ? ['Close', 'Turn sharing off'] : ['Turn sharing on', 'Not now'], defaultId: 0, cancelId: 1 }).then((r) => {
    const change = sharing ? r.response === 1 : r.response === 0;
    if (!change) return;
    runtimeMode = { ...runtimeMode, serverMode: !sharing };
    modeLib.saveMode(app.getPath('userData'), runtimeMode);
    shutdownEngine();
    startEngine();
    if (!sharing) dialog.showMessageBox(mainWindow, { type: 'info', title: 'School network', message: `Sharing is on. Other computers can join with:\n\n${addresses.join('\n') || '(no school network found)'}` });
  });
}

function buildMenu() {
  if (runtimeMode.mode !== 'offline') return Menu.setApplicationMenu(null);
  Menu.setApplicationMenu(Menu.buildFromTemplate([{ label: 'School', submenu: [{ label: 'School network…', click: toggleSchoolNetwork }, { type: 'separator' }, { role: 'quit' }] }]));
}

function openApp() {
  buildMenu();
  waitForServer((err) => {
    if (err) return;
    mainWindow.loadURL(APP_URL);
  });
}

function registerSetupHandlers() {
  const userData = app.getPath('userData');
  ipcMain.handle('setup:online', () => {
    runtimeMode = { mode: 'online' };
    modeLib.saveMode(userData, runtimeMode);
    openApp();
    return { ok: true };
  });
  ipcMain.handle('setup:offline', async (_event, form) => {
    try {
      runtimeMode = { mode: 'offline' };
      startEngine();
      if (!(await waitForEngine())) throw new Error('The school database did not start. Please try again.');
      const done = await engineRequest('POST', '/api/v1/setup/', modeLib.setupPayload(form || {}));
      if (done.status !== 201) {
        const detail = done.json && (done.json.detail || Object.values(done.json)[0]);
        throw new Error(String(detail || 'The school could not be created.'));
      }
      modeLib.saveMode(userData, runtimeMode);
      openApp();
      return { ok: true };
    } catch (e) {
      shutdownEngine();
      runtimeMode = { mode: 'online' };
      return { ok: false, error: e.message };
    }
  });
  ipcMain.handle('setup:find-servers', async () => require('./discover').discoverSchoolServers());
  ipcMain.handle('setup:client', async (_event, args) => {
    try {
      const { url, code, name } = typeof args === 'string' ? { url: args, code: '', name: '' } : (args || {});
      if (!modeLib.validServerUrl(url)) throw new Error('That address is not on your school network.');
      const status = await engineRequest('GET', '/api/v1/setup/status/', null, url);
      if (status.status !== 200 || !status.json || !status.json.configured) throw new Error('That computer is not set up as a school yet.');
      // The school server only answers computers it has paired: swap the one-time code for this computer's own token.
      if (!String(code || '').trim()) throw new Error('Type the pairing code shown on the school computer.');
      const paired = await engineRequest('POST', '/api/v1/offline/pair/', { code: String(code).trim(), device_name: String(name || '').trim() || os.hostname() }, url);
      if (paired.status !== 201 || !paired.json || !paired.json.token) {
        throw new Error(String((paired.json && (paired.json.detail || Object.values(paired.json)[0])) || 'The pairing code was not accepted.'));
      }
      runtimeMode = { mode: 'client', serverUrl: url.replace(/\/+$/, ''), deviceToken: String(paired.json.token) };
      modeLib.saveMode(userData, runtimeMode);
      openApp();
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e.message || 'Could not reach that computer.' };
    }
  });
}

function engineEntry() {
  // Packaged: copied to resources/local-engine by electron-builder extraResources. Dev: the engine's own build output.
  return app.isPackaged
    ? path.join(process.resourcesPath, 'local-engine', 'engine.js')
    : path.join(__dirname, '..', '..', 'local-engine', 'dist-electron', 'engine.js');
}

function startEngine() {
  // The engine carries its own SQLite driver (built for Electron) in a node_modules folder beside it, so it needs nothing from the app.
  engineProcess = spawn(process.execPath, [engineEntry()], {
    cwd: path.dirname(engineEntry()),
    env: modeLib.engineEnv(app.getPath('userData'), runtimeMode),
    stdio: 'inherit',
  });
  engineProcess.on('error', (err) => console.error('[local-engine] failed to start:', err));
  engineProcess.on('exit', (code) => console.log('[local-engine] exited with', code));
}

function serverEntry() {
  // Packaged: copied to resources/next-server via electron-builder extraResources.
  // Dev/unpackaged: the .next/standalone build output in the project.
  return app.isPackaged
    ? path.join(process.resourcesPath, 'next-server', 'server.js')
    : path.join(__dirname, '..', '.next', 'standalone', 'server.js');
}

function startServer() {
  serverProcess = spawn(process.execPath, [serverEntry()], {
    cwd: path.dirname(serverEntry()),
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      NODE_ENV: 'production',
      PORT: String(PORT),
      HOSTNAME: HOST,
    },
    stdio: 'inherit',
  });
  serverProcess.on('error', (err) => console.error('[next-server] failed to start:', err));
  serverProcess.on('exit', (code) => console.log('[next-server] exited with', code));
}

function waitForServer(done, attempt = 0) {
  const req = http.get(APP_URL, () => done());
  req.on('error', () => {
    if (attempt > 150) return done(new Error('Next server did not start in time'));
    setTimeout(() => waitForServer(done, attempt + 1), 200);
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: '#ffffff',
    title: 'EduIgnite',
    icon: path.join(__dirname, 'icon.png'),
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  Menu.setApplicationMenu(null);
  // A Microsoft Store package is updated by the Store. Starting electron-updater there would offer installers that cannot
  // replace a Store-installed app, so it only runs for the direct-download build.
  if (!process.windowsStore) initAutoUpdater(mainWindow);

  const splash = new BrowserWindow({
    width: 420,
    height: 320,
    frame: false,
    resizable: false,
    backgroundColor: '#4B2FD1',
    center: true,
    show: true,
  });
  splash.loadURL(
    'data:text/html;charset=utf-8,' +
      encodeURIComponent(
        `<body style="margin:0;height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;background:#4B2FD1;color:#fff;font-family:Segoe UI,Arial,sans-serif">
           <div style="font-size:30px;font-weight:800;letter-spacing:.5px">EduIgnite</div>
           <div style="margin-top:10px;font-size:13px;opacity:.85">Starting your workspace…</div>
         </body>`
      )
  );

  waitForServer((err) => {
    if (err) {
      mainWindow.loadURL(
        'data:text/html;charset=utf-8,' +
          encodeURIComponent(
            `<body style="font-family:Segoe UI,Arial,sans-serif;padding:40px;color:#1d1b33">
               <h2>EduIgnite could not start</h2>
               <p>The application server failed to launch. Please reopen the app.</p>
             </body>`
          )
      );
    } else {
      mainWindow.loadURL(APP_URL);
    }
    mainWindow.once('ready-to-show', () => {
      if (!splash.isDestroyed()) splash.destroy();
      mainWindow.show();
    });
  });

  // External links (http/https not on our host) open in the system browser.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (!url.startsWith(APP_URL)) {
      shell.openExternal(url);
      return { action: 'deny' };
    }
    return { action: 'allow' };
  });
}

// Windows toast notifications show the app name/icon only with an AppUserModelID.
app.setAppUserModelId('online.eduignite.desktop');

app.whenReady().then(() => {
  runtimeMode = resolveMode();
  firstRun = !process.env.EDUIGNITE_MODE && modeLib.isFirstRun(app.getPath('userData'));
  registerSetupHandlers();
  // The page asks, before any of its own scripts run, how to reach its API (see preload.js).
  ipcMain.on('runtime:get', (event) => {
    event.returnValue = { mode: runtimeMode.mode, apiBase: modeLib.apiBaseFor(runtimeMode) };
  });
  installHeaderHooks();
  installDeviceHeader();
  if (runtimeMode.mode === 'offline') startEngine();
  startServer();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

function shutdownEngine() {
  if (engineProcess && !engineProcess.killed) {
    engineProcess.kill();
    engineProcess = null;
  }
}

function shutdown() {
  if (serverProcess && !serverProcess.killed) {
    serverProcess.kill();
    serverProcess = null;
  }
  shutdownEngine();
}

app.on('window-all-closed', () => {
  shutdown();
  if (process.platform !== 'darwin') app.quit();
});
app.on('quit', shutdown);
app.on('before-quit', shutdown);
