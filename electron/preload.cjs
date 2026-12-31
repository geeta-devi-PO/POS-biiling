const { contextBridge, ipcRenderer } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

let appVersion = '1.0.0';
try {
  const pkgPath = path.resolve(__dirname, '../package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  if (pkg && typeof pkg.version === 'string') {
    appVersion = pkg.version;
  }
} catch {
  // Keep default version fallback
}

contextBridge.exposeInMainWorld('businessBuddyDesktop', {
  isDesktopApp: true,
  platform: process.platform,
  appVersion,
  sendTcp: (options) => ipcRenderer.invoke('bb:send-tcp-printer', options),
  listPrinters: () => ipcRenderer.invoke('bb:list-printers'),
  printHtml: (options) => ipcRenderer.invoke('bb:print-html', options),
  saveCredentials: (creds) => ipcRenderer.invoke('bb:save-credentials', creds),
  loadCredentials: () => ipcRenderer.invoke('bb:load-credentials'),
  clearCredentials: () => ipcRenderer.invoke('bb:clear-credentials'),
  installUpdate: (url) => ipcRenderer.invoke('bb:download-and-open-update', url),
  onUpdateProgress: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('bb:update-progress', handler);
    return () => ipcRenderer.removeListener('bb:update-progress', handler);
  },
});
