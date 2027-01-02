const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('path');
const fs = require('fs');

function cleanupTempPdf(filePath) {
  if (!filePath) return;
  try {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {
    // Ignore transient lock/cleanup errors on Windows print spooler
  }
}
const os = require('os');

const isDev = !app.isPackaged;

function getOrdersRoot() {
  const docsDir = app.getPath('documents');
  const root = path.join(docsDir, 'PrintQR-Orders');
  fs.mkdirSync(root, { recursive: true });
  return root;
}

function isInsideRoot(targetPath, rootDir) {
  const resolvedRoot = path.resolve(rootDir);
  const resolvedTarget = path.resolve(targetPath);
  return resolvedTarget === resolvedRoot || resolvedTarget.startsWith(resolvedRoot + path.sep);
}

function sanitizeFirstName(name) {
  const cleaned = String(name ?? "")
    .normalize("NFC")
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, "")
    .replace(/\s+/g, "_")
    .replace(/^[._-]+|[._-]+$/g, "")
    .trim();
  if (!cleaned || cleaned === "." || cleaned === "..") return "Customer";
  return cleaned.slice(0, 48);
}
function findOrCreateOrderFolder(orderNumber, firstName) {
  const root = getOrdersRoot();
  const rawCode = String(orderNumber || 'PQ-UNKNOWN').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  const safeCode = rawCode || 'PQ-UNKNOWN';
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

  return { folderName, orderDir, originalsDir, organizedDir };
}

function createWindow() {
  const mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1024,
    minHeight: 680,
    title: 'PrintQR',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const distHtml = path.join(__dirname, '..', 'dist', 'index.html');
  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (isDev && devUrl) {
    mainWindow.loadURL(devUrl).catch(() => {
      mainWindow.loadFile(distHtml);
    });
  } else {
    mainWindow.loadFile(distHtml);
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
  if (typeof base64Data !== 'string' || !base64Data.trim()) return { ok: false, error: 'Missing file payload' };
  const buf = Buffer.from(base64Data, 'base64');
  if (!buf.length) return { ok: false, error: 'Invalid file payload' };
  fs.writeFileSync(targetPath, buf);
  return { ...paths, filePath: targetPath };
});

ipcMain.handle('pichiqr:saveOrganizedFile', (_event, { orderNumber, firstName, fileName, base64Data }) => {
  const paths = findOrCreateOrderFolder(orderNumber, firstName);
  const safeFile = path.basename(fileName || `organized_${Date.now()}.pdf`);
  const targetPath = path.join(paths.organizedDir, safeFile);
  if (typeof base64Data !== 'string' || !base64Data.trim()) return { ok: false, error: 'Missing file payload' };
  const buf = Buffer.from(base64Data, 'base64');
  if (!buf.length) return { ok: false, error: 'Invalid file payload' };
  fs.writeFileSync(targetPath, buf);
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
        return { name: d.name, fullPath, size: stat.size, modifiedAt: stat.mtimeMs };
      });
  };
  return {
    ...paths,
    originals: readDirSafe(paths.originalsDir),
    organized: readDirSafe(paths.organizedDir),
  };
});

ipcMain.handle('pichiqr:openFolder', (_event, targetPath) => {
  const root = getOrdersRoot();
  if (!targetPath || !fs.existsSync(targetPath) || !isInsideRoot(targetPath, root)) {
    return 'Invalid or disallowed path';
  }
  return shell.openPath(targetPath);
});

ipcMain.handle('pichiqr:deleteOrderFolder', (_event, { orderNumber, firstName }) => {
  const root = getOrdersRoot();
  const safeCode = String(orderNumber || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeCode) return { deleted: false, reason: 'Missing order number' };

  const existing = fs
    .readdirSync(root, { withFileTypes: true })
    .find((entry) => entry.isDirectory() && entry.name.startsWith(`${safeCode}_`));

  const targetDir = existing
    ? path.join(root, existing.name)
    : path.join(root, `${safeCode}_${sanitizeFirstName(firstName)}`);

  if (!isInsideRoot(targetDir, root)) {
    return { deleted: false, reason: 'Disallowed path' };
  }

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
  if (!isInsideRoot(targetPath, paths.originalsDir) || !fs.existsSync(targetPath)) {
    return { ok: false, error: 'File not found in originals' };
  }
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

ipcMain.handle('pichiqr:listPrinters', async (event) => {
  const printers = await event.sender.getPrintersAsync();
  return printers.map((p) => ({
    name: p.name,
    displayName: p.displayName,
    isDefault: p.isDefault,
    status: p.status,
  }));
});

ipcMain.handle(
  'pichiqr:printCompiledPdf',
  async (_event, { pdfBase64, deviceName, copies = 1, color, colorMode, duplexMode = 'simplex', saveCopyOrder }) => {
    const nonce = `${process.pid}_${Math.random().toString(36).slice(2, 8)}`;
    const tmpPdf = path.join(os.tmpdir(), `printqr_${Date.now()}_${nonce}.pdf`);
  let cleaned = false;
  const cleanupOnce = () => { if (!cleaned) { cleaned = true; cleanupTempPdf(tmpPdf); } };
    const rawBase64 = typeof pdfBase64 === "string" ? pdfBase64.trim() : "";
    if (!rawBase64) {
      return { ok: false, error: "Missing PDF payload" };
    }
    const pdfBuffer = Buffer.from(rawBase64, 'base64');
    if (pdfBuffer.length === 0) {
      return { ok: false, error: "Invalid PDF payload" };
    }
    fs.writeFileSync(tmpPdf, pdfBuffer);

    try {
      if (saveCopyOrder?.orderNumber) {
      const paths = findOrCreateOrderFolder(saveCopyOrder.orderNumber, saveCopyOrder.firstName);
      const outName = path.basename(saveCopyOrder.fileName || `print_${Date.now()}.pdf`);
      fs.writeFileSync(path.join(paths.organizedDir, outName), pdfBuffer);
    }

    const printWin = new BrowserWindow({
      show: false,
      webPreferences: { sandbox: true },
    });
    } catch (copyErr) {
      cleanupOnce();
      throw copyErr;
    }

    try {
      await printWin.loadFile(tmpPdf);
      await new Promise((resolve, reject) => {
        printWin.webContents.print(
          {
            silent: true,
            printBackground: true,
            deviceName: deviceName || undefined,
            copies: Math.max(1, Number(copies) || 1),
            color:
              colorMode === 'bw' || colorMode === false
                ? false
                : colorMode === 'color' || colorMode === true
                  ? true
                  : color !== undefined
                    ? Boolean(color)
                    : true,
            duplexMode,
          },
          (success, failureReason) => {
            if (success) resolve();
            else reject(new Error(failureReason || 'Print failed'));
          }
        );
      });
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    } finally {
      printWin.destroy();
      try {
        cleanupOnce();
      } catch {
        // Ignore temp cleanup error
      }
    }
  }
);

ipcMain.handle('pichiqr:printImages', async (_event, { images, deviceName, copies, color, colorMode, duplexMode }) => {
  if (!Array.isArray(images) || !images.length || !images.every((u) => /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(u))) {
    return { ok: false, error: 'Nothing to print' };
  }
  const file = path.join(os.tmpdir(), `printqr_${Date.now()}.html`);
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
  try {
    const body = images.map((u) => `<img src="${u}">`).join('');
    fs.writeFileSync(file, `<style>@page{size:A4;margin:0}body{margin:0}img{display:block;width:210mm;height:296mm;break-after:page}img:last-child{break-after:auto}</style>${body}`);
    await win.loadFile(file);
    await new Promise((resolve, reject) => win.webContents.print(
      { silent: true, printBackground: true, deviceName: deviceName || undefined, copies: Math.max(1, Number(copies) || 1), color: Boolean(color), duplexMode },
      (ok, reason) => (ok ? resolve() : reject(new Error(reason || 'Print failed')))
    ));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  } finally {
    win.destroy();
    cleanupTempPdf(file);
  }
});

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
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
}