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