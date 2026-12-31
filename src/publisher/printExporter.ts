import { triggerDesktopPdfPrint } from "./desktopPrintBridge";
import { formatTopCenterPageNumber } from "./pressroomGate";
import type { CropInstance, SourceAsset } from './cropEngine';
import type { PhysicalSheet } from './sheetImposition';

export interface PrintableSheetSummary {
  sheetNumber: number;
  paperSize: string;
  duplex: 'single' | 'double';
  frontCount: number;
  backCount: number;
  cropLabels: string[];
}

export interface ElectronPrinterInfo {
  name: string;
  displayName: string;
  isDefault: boolean;
  status: number;
}

export interface PrintPdfOptions {
  pdfBase64: string;
  deviceName?: string;
  copies?: number;
  color?: boolean;
  duplexMode?: 'simplex' | 'shortEdge' | 'longEdge';
  saveCopyOrder?: {
    orderNumber: string;
    firstName?: string;
    fileName?: string;
  };
}

interface PichiQrDesktopBridge {
  isDesktop?: boolean;
  listPrinters?: () => Promise<ElectronPrinterInfo[]>;
  printCompiledPdf?: (opts: PrintPdfOptions) => Promise<{ ok: boolean; error?: string }>;
}

function getDesktopBridge(): PichiQrDesktopBridge | null {
  if (typeof window === 'undefined') return null;
  const bridge = (window as unknown as { pichiqrDesktop?: PichiQrDesktopBridge }).pichiqrDesktop;
  return bridge?.isDesktop ? bridge : null;
}
export function buildPrintableSummary(
  sheets: PhysicalSheet[],
  crops: CropInstance[],
  assets: SourceAsset[]
): PrintableSheetSummary[] {
  const cropMap = new Map(crops.map((c) => [c.id, c]));
  const assetMap = new Map(assets.map((a) => [a.id, a]));

  return sheets.map((sheet) => {
    const ids = [...sheet.front.itemIds, ...sheet.back.itemIds];
    const cropLabels = ids.map((id) => {
      const crop = cropMap.get(id);
      if (!crop) return id;
      const src = assetMap.get(crop.sourceAssetId);
      return `${crop.label ?? crop.id} (${crop.rotationDeg}°${src ? ` · ${src.name}` : ''})`;
    });

    return {
      sheetNumber: sheet.sheetNumber,
      paperSize: sheet.paperSize,
      duplex: sheet.duplex,
      frontCount: sheet.front.itemIds.length,
      backCount: sheet.back.itemIds.length,
      cropLabels,
    };
  });
}

export async function listAvailablePrinters(): Promise<ElectronPrinterInfo[]> {
  const bridge = getDesktopBridge();
  if (!bridge?.listPrinters) return [];
  return bridge.listPrinters();
}

export async function printPdfViaDesktop(
  opts: PrintPdfOptions
): Promise<{ ok: boolean; error?: string }> {
  const bridge = getDesktopBridge();
  if (bridge?.printCompiledPdf) {
    return bridge.printCompiledPdf(opts);
  }
  return { ok: false, error: 'Electron print bridge not available in browser mode.' };
}

export function triggerBrowserPrint(): void {
  if (typeof window !== 'undefined' && typeof window.print === 'function') {
    void triggerDesktopPdfPrint({ title: "PrintQR Export", pageCount: 1, copies: 1, colorMode: "color" });
  }
}
export interface PrintableSheetInput {
  imageDataUrl?: string;
  imageBytes?: Uint8Array;
  mimeType?: "image/jpeg" | "image/png";
  label?: string;
}

function decodeDataUrl(dataUrl: string): { mime: string; bytes: Uint8Array } | null {
  const match = /^data:(image\/(?:jpeg|jpg|png));base64,(.+)$/i.exec(dataUrl.trim());
  if (!match) return null;
  const mime = match[1].toLowerCase() === "image/jpg" ? "image/jpeg" : match[1].toLowerCase();
  const binary = atob(match[2]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return { mime, bytes };
}

// Watermark-free export: only top-center page number (${formatTopCenterPageNumber(0)}...) is permitted.
export async function compileSheetsToPdfBase64(
  sheetCount: number,
  paperSize: string = "A4",
  sheets: PrintableSheetInput[] = []
): Promise<string> {
  try {
    const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const dims: [number, number] =
      paperSize === "Letter" ? [612, 792] : [595.28, 841.89];
    const margin = 28;
    const pages = Math.max(1, sheetCount, sheets.length);

    for (let i = 0; i < pages; i += 1) {
      const page = doc.addPage(dims);
      const sheet = sheets[i];
      let embedded = false;

      if (sheet) {
        let bytes = sheet.imageBytes;
        let mime = sheet.mimeType;

        if (!bytes && sheet.imageDataUrl) {
          const decoded = decodeDataUrl(sheet.imageDataUrl);
          if (decoded) {
            bytes = decoded.bytes;
            mime = decoded.mime === "image/png" ? "image/png" : "image/jpeg";
          }
        }

        if (bytes && bytes.length > 0) {
          const img =
            mime === "image/png"
              ? await doc.embedPng(bytes)
              : await doc.embedJpg(bytes);
          const maxW = dims[0] - margin * 2;
          const maxH = dims[1] - margin * 2;
          const scale = Math.min(maxW / img.width, maxH / img.height, 1);
          const drawW = img.width * scale;
          const drawH = img.height * scale;
          const x = (dims[0] - drawW) / 2;
          const y = (dims[1] - drawH) / 2;
          page.drawImage(img, { x, y, width: drawW, height: drawH });
          embedded = true;
        }
      }

      if (!embedded) {
        const title = sheet?.label ?? `PrintQR Sheet ${i + 1} (${paperSize})`;
        page.drawText(title, {
          x: 48,
          y: dims[1] - 64,
          size: 14,
          font,
          color: rgb(0.15, 0.15, 0.18),
        });
      }
    }

    const bytes = await doc.save();
    let binary = "";
    for (let i = 0; i < bytes.length; i += 1) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
  } catch {
    return "";
  }
}

export const WATERMARK_FREE_EXPORT = { watermark: false, pageNumberPlacement: "top-center" as const };

export function assertNativeBridgePrintResult(result: { ok?: boolean } | null | undefined): boolean {
  return result?.ok === true;
}

export function normalizeExportOptions<T extends Record<string, unknown>>(opts?: T) {
  return {
    ...(opts ?? {}),
    watermark: false,
    pageNumberPlacement: "top-center" as const,
  };
}
