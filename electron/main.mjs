import { app, BrowserWindow, Menu, ipcMain, net as electronNet, safeStorage, shell } from 'electron';
import http from 'node:http';
import { createWriteStream } from 'node:fs';
import fs from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '../dist');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

let localServer = null;
let mainWindow = null;

function createSpaStaticServer() {
  return new Promise((resolve, reject) => {
    const server = http.createServer(async (req, res) => {
      try {
        const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
        let relPath = decodeURIComponent(reqUrl.pathname);
        if (relPath === '/') relPath = '/index.html';

        const safeRel = path.normalize(relPath).replace(/^(\.\.[/\\])+/, '');
        let targetPath = path.join(DIST_DIR, safeRel);

        let stat;
        try {
          stat = await fs.stat(targetPath);
          if (stat.isDirectory()) {
            targetPath = path.join(targetPath, 'index.html');
            stat = await fs.stat(targetPath);
          }
        } catch {
          // SPA fallback for client routes (/admin, etc.)
          targetPath = path.join(DIST_DIR, 'index.html');
        }

        const ext = path.extname(targetPath).toLowerCase();
        const contentType = MIME_TYPES[ext] || 'application/octet-stream';
        const data = await fs.readFile(targetPath);
        res.writeHead(200, {
          'Content-Type': contentType,
          'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=31536000',
        });
        res.end(data);
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end(err instanceof Error ? err.message : 'Internal server error');
      }
    });

    const preferredPorts = [41739, 41740, 41741, 0];
    let idx = 0;

    const tryListen = () => {
      const port = preferredPorts[idx];
      const onError = (err) => {
        server.removeListener('listening', onListening);
        if (idx < preferredPorts.length - 1 && (err.code === 'EADDRINUSE' || err.code === 'EACCES')) {
          idx += 1;
          tryListen();
        } else {
          reject(err);
        }
      };
      const onListening = () => {
        server.removeListener('error', onError);
        const addr = server.address();
        resolve({ server, port: typeof addr === 'object' && addr ? addr.port : port });
      };
      server.once('error', onError);
      server.once('listening', onListening);
      server.listen(port, '127.0.0.1');
    };

    tryListen();
  });
}

function sendTcpRaw(host, port, buffer) {
  return new Promise((resolve, reject) => {
    const socket = new net.Socket();
    let settled = false;

    const finishError = (err) => {
      if (settled) return;
      settled = true;
      try {
        socket.destroy();
      } catch {
        // Ignore cleanup errors
      }
      reject(err);
    };

    socket.setTimeout(5000);
    socket.once('timeout', () => {
      finishError(new Error(`Timed out connecting to ${host}:${port}`));
    });
    socket.once('error', finishError);

    socket.connect(port, host, () => {
      socket.write(buffer, (writeErr) => {
        if (writeErr) {
          finishError(writeErr);
          return;
        }
        socket.end(() => {
          if (!settled) {
            settled = true;
            resolve({ ok: true });
          }
        });
      });
    });
  });
}

function extractFileNameFromHeaders(urlStr, headers, fallbackExt) {
  const disp = headers.get('content-disposition') || '';
  const match = disp.match(/filename\*?=(?:UTF-8'')?"?([^";\n]+)"?/i);
  if (match && match[1]) {
    return path.basename(decodeURIComponent(match[1].trim()));
  }
  try {
    const u = new URL(urlStr);
    const base = path.basename(u.pathname);
    if (base && /\.[a-z0-9]{2,8}$/i.test(base)) {
      return base;
    }
  } catch {
    // Ignore URL parse issues
  }
  return `BusinessBuddyPOS-Update${fallbackExt}`;
}

function sendUpdateProgress(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('bb:update-progress', payload);
  }
}

ipcMain.handle('bb:download-and-open-update', async (_event, rawUrl) => {
  const urlStr = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!urlStr) throw new Error('Missing update download URL.');
  let parsed;
  try {
    parsed = new URL(urlStr);
  } catch {
    throw new Error('Invalid update download URL.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only http:// or https:// update URLs are supported.');
  }

  let fetchUrl = urlStr;
  const driveMatch = urlStr.match(/drive\.google\.com\/file\/d\/([^/]+)/i);
  if (driveMatch?.[1]) {
    fetchUrl = `https://drive.google.com/uc?export=download&id=${driveMatch[1]}`;
  }

  let response;
  try {
    response = await electronNet.fetch(fetchUrl, { redirect: 'follow' });
  } catch (err) {
    await shell.openExternal(urlStr);
    return {
      ok: true,
      mode: 'browser',
      reason: err instanceof Error ? err.message : 'Opened in browser.',
    };
  }

  if (!response.ok || !response.body) {
    await shell.openExternal(urlStr);
    return {
      ok: true,
      mode: 'browser',
      reason: `HTTP ${response.status} — opened update link in browser.`,
    };
  }

  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (contentType.includes('text/html')) {
    // Landing/drive warning page instead of direct binary file: open safely in system browser
    try {
      await response.body.cancel();
    } catch {
      // Ignore cancel errors
    }
    await shell.openExternal(urlStr);
    return { ok: true, mode: 'browser' };
  }

  const defaultExt =
    process.platform === 'win32'
      ? '.exe'
      : process.platform === 'darwin'
        ? '.dmg'
        : '.AppImage';
  const fileName = extractFileNameFromHeaders(response.url || fetchUrl, response.headers, defaultExt);
  const downloadsDir = app.getPath('downloads');
  const destPath = path.join(downloadsDir, fileName);

  const totalBytes = Number(response.headers.get('content-length') || 0);
  let receivedBytes = 0;
  sendUpdateProgress({ percent: totalBytes > 0 ? 0 : null, receivedBytes, totalBytes });

  const fileStream = createWriteStream(destPath);
  const reader = response.body.getReader();

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        receivedBytes += value.byteLength;
        await new Promise((res, rej) => {
          fileStream.write(Buffer.from(value), (err) => (err ? rej(err) : res()));
        });
        const percent = totalBytes > 0 ? Math.min(100, Math.round((receivedBytes / totalBytes) * 100)) : null;
        sendUpdateProgress({ percent, receivedBytes, totalBytes });
      }
    }
    await new Promise((res) => fileStream.end(res));
  } catch (err) {
    fileStream.destroy();
    throw err;
  }

  const openErr = await shell.openPath(destPath);
  if (openErr) {
    shell.showItemInFolder(destPath);
  }
  return { ok: true, mode: 'installer', filePath: destPath };
});

function getCredentialsFilePath() {
  return path.join(app.getPath('userData'), 'desktop-credentials.dat');
}

ipcMain.handle('bb:save-credentials', async (_event, creds) => {
  const email = typeof creds?.email === 'string' ? creds.email.trim() : '';
  const password = typeof creds?.password === 'string' ? creds.password : '';
  if (!email || !password) return { ok: false };
  const payload = JSON.stringify({ email, password, savedAt: new Date().toISOString() });
  const encoded = safeStorage.isEncryptionAvailable()
    ? Buffer.concat([Buffer.from('ENC1:'), safeStorage.encryptString(payload)])
    : Buffer.concat([Buffer.from('B641:'), Buffer.from(payload, 'utf8')]);
  await fs.writeFile(getCredentialsFilePath(), encoded, { mode: 0o600 });
  return { ok: true };
});

ipcMain.handle('bb:load-credentials', async () => {
  try {
    const raw = await fs.readFile(getCredentialsFilePath());
    const prefix = raw.subarray(0, 5).toString('utf8');
    const body = raw.subarray(5);
    let jsonText = '';
    if (prefix === 'ENC1:') {
      if (!safeStorage.isEncryptionAvailable()) return null;
      jsonText = safeStorage.decryptString(body);
    } else if (prefix === 'B641:') {
      jsonText = body.toString('utf8');
    } else {
      return null;
    }
    const parsed = JSON.parse(jsonText);
    if (typeof parsed?.email === 'string' && typeof parsed?.password === 'string') {
      return { email: parsed.email, password: parsed.password };
    }
    return null;
  } catch {
    return null;
  }
});

ipcMain.handle('bb:clear-credentials', async () => {
  try {
    await fs.unlink(getCredentialsFilePath());
  } catch {
    // Ignore when file does not exist
  }
  return { ok: true };
});

ipcMain.handle('bb:send-tcp-printer', async (_event, options) => {
  const host = typeof options?.host === 'string' ? options.host.trim() : '';
  const port = Number.isFinite(Number(options?.port)) ? Math.round(Number(options.port)) : 9100;
  const dataBase64 = typeof options?.dataBase64 === 'string' ? options.dataBase64 : '';
  if (!host) throw new Error('Missing printer IP address or host.');
  if (port < 1 || port > 65535) throw new Error('Invalid printer TCP port.');
  if (!dataBase64) throw new Error('Missing print payload.');
  const buffer = Buffer.from(dataBase64, 'base64');
  return sendTcpRaw(host, port, buffer);
});

ipcMain.handle('bb:list-printers', async () => {
  if (!mainWindow || mainWindow.isDestroyed()) return [];
  return mainWindow.webContents.getPrintersAsync();
});

ipcMain.handle('bb:print-html', async (_event, options) => {
  const html = typeof options?.html === 'string' ? options.html : '';
  if (!html) throw new Error('Empty HTML print payload.');
  const deviceName = typeof options?.deviceName === 'string' ? options.deviceName : undefined;
  const silent = options?.silent !== false;

  const printWin = new BrowserWindow({
    show: false,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  try {
    await printWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    return await new Promise((resolve) => {
      printWin.webContents.print(
        {
          silent,
          printBackground: true,
          ...(deviceName ? { deviceName } : {}),
        },
        (success, failureReason) => {
          resolve({ ok: success, reason: failureReason || null });
        }
      );
    });
  } finally {
    if (!printWin.isDestroyed()) {
      printWin.close();
    }
  }
});

function buildAppMenu() {
  const isMac = process.platform === 'darwin';
  const template = [
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [
              { role: 'about' },
              { type: 'separator' },
              { role: 'services' },
              { type: 'separator' },
              { role: 'hide' },
              { role: 'hideOthers' },
              { role: 'unhide' },
              { type: 'separator' },
              { role: 'quit' },
            ],
          },
        ]
      : []),
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Window',
      submenu: [{ role: 'minimize' }, { role: 'zoom' }, { role: 'close' }],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

async function createMainWindow() {
  const devUrl = process.env.ELECTRON_START_URL;
  let startUrl = devUrl;

  if (!startUrl) {
    const started = await createSpaStaticServer();
    localServer = started.server;
    startUrl = `http://127.0.0.1:${started.port}`;
  }

  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    title: 'Business Buddy POS',
    backgroundColor: '#020617',
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  const localOrigin = new URL(startUrl).origin;
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (!url.startsWith(localOrigin)) {
      void shell.openExternal(url);
      return { action: 'deny' };
    }
    return { action: 'allow' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(localOrigin)) {
      event.preventDefault();
      void shell.openExternal(url);
    }
  });

  await mainWindow.loadURL(startUrl);
}

app.setName('Business Buddy POS');

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    buildAppMenu();
    await createMainWindow();

    app.on('activate', async () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        await createMainWindow();
      }
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  app.on('will-quit', () => {
    if (localServer) {
      localServer.close();
      localServer = null;
    }
  });
}

