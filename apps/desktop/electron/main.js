// EduIgnite Desktop — Electron shell.
//
// The desktop app is the exact web frontend (Next.js) running inside a native
// window. In production we launch the Next standalone server as a child
// process (using Electron's bundled Node via ELECTRON_RUN_AS_NODE) and load it
// in a BrowserWindow, so the UI, styling and behaviour are byte-identical to
// the web application. It talks to the same api.eduignite.online backend.

const { app, BrowserWindow, shell, Menu, session, ipcMain } = require('electron');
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

const PORT = 34613;
const HOST = '127.0.0.1';
const APP_URL = `http://${HOST}:${PORT}`;

let serverProcess = null;
let engineProcess = null;
let mainWindow = null;
// How this installation runs (online, offline, or a computer on a school server's network). EDUIGNITE_MODE overrides it for testing.
let runtimeMode = { mode: 'online' };

function resolveMode() {
  const forced = process.env.EDUIGNITE_MODE;
  if (forced && modeLib.MODES.includes(forced) && forced !== 'client') return { mode: forced };
  return modeLib.loadMode(app.getPath('userData'));
}

function engineEntry() {
  // Packaged: copied to resources/local-engine by electron-builder extraResources. Dev: the engine's own build output.
  return app.isPackaged
    ? path.join(process.resourcesPath, 'local-engine', 'engine.js')
    : path.join(__dirname, '..', '..', 'local-engine', 'dist', 'engine.js');
}

function startEngine() {
  // The engine uses a native SQLite module, which lives in the app's own node_modules.
  const nativeModules = app.isPackaged
    ? path.join(process.resourcesPath, 'app.asar', 'node_modules')
    : path.join(__dirname, '..', 'node_modules');
  engineProcess = spawn(process.execPath, [engineEntry()], {
    cwd: path.dirname(engineEntry()),
    env: { ...modeLib.engineEnv(app.getPath('userData'), runtimeMode), NODE_PATH: nativeModules },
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
  // The page asks, before any of its own scripts run, how to reach its API (see preload.js).
  ipcMain.on('runtime:get', (event) => {
    event.returnValue = { mode: runtimeMode.mode, apiBase: modeLib.apiBaseFor(runtimeMode) };
  });
  installHeaderHooks();
  if (runtimeMode.mode === 'offline') startEngine();
  startServer();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

function shutdown() {
  if (serverProcess && !serverProcess.killed) {
    serverProcess.kill();
    serverProcess = null;
  }
  if (engineProcess && !engineProcess.killed) {
    engineProcess.kill();
    engineProcess = null;
  }
}

app.on('window-all-closed', () => {
  shutdown();
  if (process.platform !== 'darwin') app.quit();
});
app.on('quit', shutdown);
app.on('before-quit', shutdown);
