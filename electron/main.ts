import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { app, BrowserWindow, ipcMain } from "electron";

ipcMain.handle("printqr:print-compiled-pdf", async (_event, payload) => {
  let tmpFile: string | null = null;
  const worker = new BrowserWindow({
    show: false,
    webPreferences: { sandbox: true },
  });

  try {
    if (payload?.pdfBase64) {
      tmpFile = path.join(os.tmpdir(), `printqr-${Date.now()}.pdf`);
      fs.writeFileSync(tmpFile, Buffer.from(String(payload.pdfBase64), "base64"));
      await worker.loadFile(tmpFile);
    }
    await new Promise<void>((resolve, reject) => {
      worker.webContents.print(
        {
          silent: false,
          copies: Math.max(1, Number(payload?.copies) || 1),
          color: payload?.colorMode !== "bw",
        },
        (success, failureReason) => {
          if (!success && failureReason !== "Print job canceled") {
            reject(new Error(failureReason || "Desktop print failed"));
          } else {
            resolve();
          }
        }
      );
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  } finally {
    worker.destroy();
    if (tmpFile && fs.existsSync(tmpFile)) {
      try { fs.unlinkSync(tmpFile); } catch {}
    }
  }
});

app.whenReady().then(() => {
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  const distIndex = path.join(__dirname, "../dist/index.html");
  if (fs.existsSync(distIndex)) {
    void win.loadFile(distIndex);
  }
});
