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
    window.print();
  }
}
export interface PrintableSheetItemInput {
  imageDataUrl?: string;
  imageBytes?: Uint8Array;
  pdfBytes?: Uint8Array;
  mimeType?: "image/jpeg" | "image/png" | "application/pdf";
  rotationDeg?: number;
  label?: string;
}

export interface PrintableSheetSideInput {
  items?: PrintableSheetItemInput[];
  imageDataUrl?: string;
  imageBytes?: Uint8Array;
  pdfBytes?: Uint8Array;
  mimeType?: "image/jpeg" | "image/png" | "application/pdf";
  rotationDeg?: number;
  label?: string;
}

export interface PrintableSheetInput extends PrintableSheetSideInput {
  back?: PrintableSheetSideInput;
}

function decodeDataUrl(dataUrl: string): { mime: "image/jpeg" | "image/png" | "application/pdf"; bytes: Uint8Array } | null {
  const match = /^data:(image\/(?:jpeg|jpg|png)|application\/pdf);base64,(.+)$/i.exec(dataUrl.trim());
  if (!match) return null;
  const rawMime = match[1].toLowerCase();
  const mime: "image/jpeg" | "image/png" | "application/pdf" =
    rawMime === "image/png"
      ? "image/png"
      : rawMime === "application/pdf"
        ? "application/pdf"
        : "image/jpeg";
  const binary = atob(match[2]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return { mime, bytes };
}

function normalizeQuarterTurn(deg?: number): 0 | 90 | 180 | 270 {
  const norm = (((Number(deg) || 0) % 360) + 360) % 360;
  if (norm >= 315 || norm < 45) return 0;
  if (norm < 135) return 90;
  if (norm < 225) return 180;
  return 270;
}

// Watermark-free export: only top-center page number is permitted.
export async function compileSheetsToPdfBase64(
  sheetCount: number,
  paperSize: string = "A4",
  sheets: PrintableSheetInput[] = []
): Promise<string> {
  try {
    const { PDFDocument, StandardFonts, degrees, rgb } = await import("pdf-lib");
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const dims: [number, number] =
      paperSize === "Letter" ? [612, 792] : [595.28, 841.89];
    const margin = 28;
    const totalSheets = Math.max(1, sheetCount, sheets.length);
    let pageNumber = 0;

    const drawSide = async (side: PrintableSheetSideInput | undefined, fallbackLabel: string) => {
      pageNumber += 1;
      const page = doc.addPage(dims);
      const [pageW, pageH] = dims;

      // Top-center page number only
      const headerText = formatTopCenterPageNumber(pageNumber);
      const headerWidth = font.widthOfTextAtSize(headerText, 9);
      page.drawText(headerText, {
        x: (pageW - headerWidth) / 2,
        y: pageH - 18,
        size: 9,
        font,
        color: rgb(0.35, 0.38, 0.44),
      });

      const rawItems: PrintableSheetItemInput[] =
        side?.items && side.items.length > 0
          ? side.items
          : side
            ? [side]
            : [];

      const cols = rawItems.length <= 1 ? 1 : rawItems.length <= 4 ? 2 : 3;
      const rows = rawItems.length <= 1 ? 1 : Math.ceil(rawItems.length / cols);
      const gap = 12;
      const usableW = pageW - margin * 2 - gap * (cols - 1);
      const usableH = pageH - margin * 2 - 16 - gap * (rows - 1);
      const cellW = usableW / cols;
      const cellH = usableH / rows;

      let drewAny = false;

      for (let idx = 0; idx < rawItems.length; idx += 1) {
        const item = rawItems[idx];
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const cellX = margin + col * (cellW + gap);
        const cellY = margin + (rows - 1 - row) * (cellH + gap);

        let bytes = item.imageBytes ?? item.pdfBytes;
        let mime = item.mimeType;

        if (!bytes && item.imageDataUrl) {
          const decoded = decodeDataUrl(item.imageDataUrl);
          if (decoded) {
            bytes = decoded.bytes;
            mime = decoded.mime;
          }
        }

        if (!bytes || bytes.length === 0) continue;

        const rot = normalizeQuarterTurn(item.rotationDeg);

        if (mime === "application/pdf") {
          try {
            const srcPdf = await PDFDocument.load(bytes, { ignoreEncryption: true });
            const srcPages = srcPdf.getPages();
            if (srcPages.length > 0) {
              const [embeddedPage] = await doc.embedPdf(srcPdf, [0]);
              const scale = Math.min(cellW / embeddedPage.width, cellH / embeddedPage.height, 1);
              const drawW = embeddedPage.width * scale;
              const drawH = embeddedPage.height * scale;
              page.drawPage(embeddedPage, {
                x: cellX + (cellW - drawW) / 2,
                y: cellY + (cellH - drawH) / 2,
                width: drawW,
                height: drawH,
                rotate: degrees(rot),
              });
              drewAny = true;
            }
          } catch {
            // Fall through to label fallback for this item
          }
        } else {
          const img =
            mime === "image/png"
              ? await doc.embedPng(bytes)
              : await doc.embedJpg(bytes);
          const isSwapped = rot === 90 || rot === 270;
          const effW = isSwapped ? img.height : img.width;
          const effH = isSwapped ? img.width : img.height;
          const scale = Math.min(cellW / effW, cellH / effH, 1);
          const drawW = img.width * scale;
          const drawH = img.height * scale;
          page.drawImage(img, {
            x: cellX + (cellW - drawW) / 2 + (rot === 90 ? drawH : rot === 180 ? drawW : 0),
            y: cellY + (cellH - drawH) / 2 + (rot === 180 ? drawH : rot === 270 ? drawW : 0),
            width: drawW,
            height: drawH,
            rotate: degrees(rot),
          });
          drewAny = true;
        }
      }

      if (!drewAny) {
        const title = side?.label ?? fallbackLabel;
        page.drawText(title, {
          x: 48,
          y: pageH - 64,
          size: 14,
          font,
          color: rgb(0.15, 0.15, 0.18),
        });
      }
    };

    for (let i = 0; i < totalSheets; i += 1) {
      const sheet = sheets[i];
      await drawSide(sheet, `PrintQR Sheet ${i + 1} Front (${paperSize})`);
      if (sheet?.back) {
        await drawSide(sheet.back, `PrintQR Sheet ${i + 1} Back (${paperSize})`);
      }
    }

    const bytes = await doc.save();
    let binary = "";
    for (let i = 0; i < bytes.length; i += 1) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
  } catch (err) {
    console.error("compileSheetsToPdfBase64 failed:", err);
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
