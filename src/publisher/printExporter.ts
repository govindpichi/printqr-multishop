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

export function triggerBrowserPrint(): void {
  if (typeof window !== 'undefined' && typeof window.print === 'function') {
    window.print();
  }
}
