const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('businessBuddyDesktop', {
  isDesktopApp: true,
  platform: process.platform,
  sendTcp: (options) => ipcRenderer.invoke('bb:send-tcp-printer', options),
  listPrinters: () => ipcRenderer.invoke('bb:list-printers'),
  printHtml: (options) => ipcRenderer.invoke('bb:print-html', options),
});

