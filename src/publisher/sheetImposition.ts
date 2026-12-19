import type { DuplexMode, PaperSize } from '../core/printqrTypes';

export interface SheetSide {
  side: 'front' | 'back';
  itemIds: string[];
}

export interface PhysicalSheet {
  sheetNumber: number;
  paperSize: PaperSize;
  duplex: DuplexMode;
  front: SheetSide;
  back: SheetSide;
}

export function buildPhysicalSheets(
  itemIds: string[],
  duplex: DuplexMode,
  paperSize: PaperSize = 'A4'
): PhysicalSheet[] {
  const sheets: PhysicalSheet[] = [];
  if (itemIds.length === 0) return sheets;

  if (duplex === 'single') {
    itemIds.forEach((id, idx) => {
      sheets.push({
        sheetNumber: idx + 1,
        paperSize,
        duplex: 'single',
        front: { side: 'front', itemIds: [id] },
        back: { side: 'back', itemIds: [] },
      });
    });
    return sheets;
  }

  for (let i = 0; i < itemIds.length; i += 2) {
    sheets.push({
      sheetNumber: sheets.length + 1,
      paperSize,
      duplex: 'double',
      front: { side: 'front', itemIds: [itemIds[i]] },
      back: { side: 'back', itemIds: itemIds[i + 1] ? [itemIds[i + 1]] : [] },
    });
  }

  return sheets;
}
