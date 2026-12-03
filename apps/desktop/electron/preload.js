// Minimal, safe preload. The web frontend runs unchanged; we only expose a
// tiny marker so app code can detect it is running inside the desktop shell,
// plus the electron-updater IPC surface (see electron/autoUpdate.js and
// src/components/layout/electron-update-dialog.tsx).
const { contextBridge, ipcRenderer } = require('electron');

// Wraps ipcRenderer.on() as an addListener-returns-unsubscribe helper, the
// same shape apps/offline-desktop's preload exposes for its own update.on*
// methods -- keeps the renderer-side dialog component identical between
// the two apps.
function on(channel, callback) {
  const listener = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

// How this installation reaches its API: the cloud (apiBase null, the address built into the page) or the Local Engine / a school server.
// Read synchronously so it is in place before the page's own scripts run.
contextBridge.exposeInMainWorld('eduigniteRuntime', ipcRenderer.sendSync('runtime:get'));

// The first-run page (setup.html) asks the shell to make the one-time choice between online, completely offline and a school's network.
contextBridge.exposeInMainWorld('eduigniteSetup', {
  chooseOnline: () => ipcRenderer.invoke('setup:online'),
  chooseOffline: (form) => ipcRenderer.invoke('setup:offline', form),
  findServers: () => ipcRenderer.invoke('setup:find-servers'),
  chooseClient: (url, code, name) => ipcRenderer.invoke('setup:client', { url, code, name }),
});

contextBridge.exposeInMainWorld('eduigniteDesktop', {
  isDesktop: true,
  platform: process.platform,
  update: {
    download: () => ipcRenderer.invoke('update:download'),
    quitAndInstall: () => ipcRenderer.invoke('update:quitAndInstall'),
    onAvailable: (callback) => on('update:available', callback),
    onProgress: (callback) => on('update:progress', callback),
    onDownloaded: (callback) => on('update:downloaded', callback),
    onError: (callback) => on('update:error', callback),
  },
});
