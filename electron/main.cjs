const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('path');
const fs = require('fs');

const isDev = !app.isPackaged;

function getOrdersRoot() {
  const docsDir = app.getPath('documents');
  const root = path.join(docsDir, 'PrintQR-Orders');
  fs.mkdirSync(root, { recursive: true });
  return root;
}

function sanitizeFirstName(name) {
  if (!name || typeof name !== 'string') return 'Customer';
  const firstToken = name.trim().split(/\s+/)[0] || 'Customer';
  const cleaned = firstToken.replace(/[^a-zA-Z0-9_-]/g, '');
  return cleaned || 'Customer';
}

function findOrCreateOrderFolder(orderNumber, firstName) {
  const root = getOrdersRoot();
  const safeCode = String(orderNumber || 'PQ-UNKNOWN').trim();
  const safeFirst = sanitizeFirstName(firstName);

  const existing = fs
    .readdirSync(root, { withFileTypes: true })
    .find((entry) => entry.isDirectory() && entry.name.startsWith(`${safeCode}_`));

  const folderName = existing ? existing.name : `${safeCode}_${safeFirst}`;
  const orderDir = path.join(root, folderName);
  const originalsDir = path.join(orderDir, 'originals');
  const organizedDir = path.join(orderDir, 'organized');

  fs.mkdirSync(originalsDir, { recursive: true });
  fs.mkdirSync(organizedDir, { recursive: true });

  return {
    folderName,
    orderDir,
    originalsDir,
    organizedDir,
  };
}

function createWindow() {
  const mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1024,
    minHeight: 680,
    title: 'PichiQR',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (isDev) {
    const devUrl = process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173';
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }
}

ipcMain.handle('pichiqr:getOrdersRoot', () => getOrdersRoot());

ipcMain.handle('pichiqr:ensureOrderFolder', (_event, { orderNumber, firstName }) => {
  return findOrCreateOrderFolder(orderNumber, firstName);
});

ipcMain.handle('pichiqr:saveOriginalFile', (_event, { orderNumber, firstName, fileName, base64Data }) => {
  const paths = findOrCreateOrderFolder(orderNumber, firstName);
  const safeFile = path.basename(fileName || `file_${Date.now()}`);
  const targetPath = path.join(paths.originalsDir, safeFile);
  const buffer = Buffer.from(base64Data, 'base64');
  fs.writeFileSync(targetPath, buffer);
  return { ...paths, filePath: targetPath };
});

ipcMain.handle('pichiqr:saveOrganizedFile', (_event, { orderNumber, firstName, fileName, base64Data }) => {
  const paths = findOrCreateOrderFolder(orderNumber, firstName);
  const safeFile = path.basename(fileName || `organized_${Date.now()}.pdf`);
  const targetPath = path.join(paths.organizedDir, safeFile);
  const buffer = Buffer.from(base64Data, 'base64');
  fs.writeFileSync(targetPath, buffer);
  return { ...paths, filePath: targetPath };
});

ipcMain.handle('pichiqr:listOrderFiles', (_event, { orderNumber, firstName }) => {
  const paths = findOrCreateOrderFolder(orderNumber, firstName);
  const readDirSafe = (dir) => {
    if (!fs.existsSync(dir)) return [];
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isFile())
      .map((d) => {
        const fullPath = path.join(dir, d.name);
        const stat = fs.statSync(fullPath);
        return {
          name: d.name,
          fullPath,
          size: stat.size,
          modifiedAt: stat.mtimeMs,
        };
      });
  };

  return {
    ...paths,
    originals: readDirSafe(paths.originalsDir),
    organized: readDirSafe(paths.organizedDir),
  };
});

ipcMain.handle('pichiqr:openFolder', (_event, targetPath) => {
  if (targetPath && fs.existsSync(targetPath)) {
    return shell.openPath(targetPath);
  }
  return 'Path does not exist';
});

ipcMain.handle('pichiqr:deleteOrderFolder', (_event, { orderNumber, firstName }) => {
  const root = getOrdersRoot();
  const safeCode = String(orderNumber || '').trim();
  if (!safeCode) return { deleted: false, reason: 'Missing order number' };

  const existing = fs
    .readdirSync(root, { withFileTypes: true })
    .find((entry) => entry.isDirectory() && entry.name.startsWith(`${safeCode}_`));

  const targetDir = existing
    ? path.join(root, existing.name)
    : path.join(root, `${safeCode}_${sanitizeFirstName(firstName)}`);

  if (fs.existsSync(targetDir)) {
    fs.rmSync(targetDir, { recursive: true, force: true });
    return { deleted: true, deletedPath: targetDir };
  }

  return { deleted: false, reason: 'Folder not found' };
});

ipcMain.handle('pichiqr:readOriginalFile', (_event, { orderNumber, firstName, fileName }) => {
  const paths = findOrCreateOrderFolder(orderNumber, firstName);
  const safeFile = path.basename(fileName || '');
  if (!safeFile) return { ok: false, error: 'Invalid file name' };
  const targetPath = path.join(paths.originalsDir, safeFile);
  if (!fs.existsSync(targetPath)) return { ok: false, error: 'File not found in originals' };
  const ext = path.extname(safeFile).toLowerCase();
  const mimeMap = {
    '.pdf': 'application/pdf',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
  };
  const buffer = fs.readFileSync(targetPath);
  return {
    ok: true,
    fileName: safeFile,
    mimeType: mimeMap[ext] || 'application/octet-stream',
    base64Data: buffer.toString('base64'),
  };
});


if (process.defaultApp) {
    if (process.argv.length >= 2) {
      app.setAsDefaultProtocolClient('printqr', process.execPath, [path.resolve(process.argv[1])]);
    }
  } else {
    app.setAsDefaultProtocolClient('printqr');
  }

  const forwardProtocolUrl = (rawUrl) => {
    if (!rawUrl || !String(rawUrl).startsWith('printqr://')) return;
    const win = BrowserWindow.getAllWindows()[0];
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
    win.webContents.send('pichiqr:protocolUrl', String(rawUrl));
  };

  app.on('open-url', (event, url) => {
    event.preventDefault();
    forwardProtocolUrl(url);
  });

  app.on('second-instance', (_event, argv) => {
    const protoArg = argv.find((arg) => typeof arg === 'string' && arg.startsWith('printqr://'));
    if (protoArg) forwardProtocolUrl(protoArg);
    const win = BrowserWindow.getAllWindows()[0];
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
