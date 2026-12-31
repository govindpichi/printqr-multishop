import { contextBridge, ipcRenderer } from "electron";

export interface CompiledPrintPayload {
  title: string;
  pageCount: number;
  copies: number;
  colorMode: "color" | "bw";
  pdfBase64?: string;
}

contextBridge.exposeInMainWorld("pichiqrDesktop", {
  printCompiledPdf: (payload: CompiledPrintPayload): Promise<{ ok: boolean; error?: string }> =>
    ipcRenderer.invoke("printqr:print-compiled-pdf", payload),
});
