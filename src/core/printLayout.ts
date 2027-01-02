export type PaperSizeKey = 'A4' | 'A3' | 'LETTER' | 'LEGAL';

export interface PaperDimensionMm {
  width: number;
  height: number;
  w: number;
  h: number;
  label: string;
}

export const PAPER_DIMENSIONS_MM: Record<PaperSizeKey, PaperDimensionMm> = {
  A4: { width: 210, height: 297, w: 210, h: 297, label: 'A4' },
  A3: { width: 297, height: 420, w: 297, h: 420, label: 'A3' },
  LETTER: { width: 215.9, height: 279.4, w: 215.9, h: 279.4, label: 'Letter' },
  LEGAL: { width: 215.9, height: 355.6, w: 215.9, h: 355.6, label: 'Legal' },
};

export const A4_PORTRAIT: [number, number] = [210, 297];

export interface DirectPrintSheetSlot {
  fileName?: string;
  dataUrl?: string;
  label?: string;
}

export interface DirectPrintSheetPage {
  pageNumber?: number;
  index?: number;
  layout?: string;
  verticalAlign?: string;
  fitMode?: string;
  slots: DirectPrintSheetSlot[];
}

export interface DirectPrintSheetData {
  paperSize: PaperSizeKey;
  orientation?: 'portrait' | 'landscape';
  shopName?: string;
  title?: string;
  subtitle?: string;
  pages: DirectPrintSheetPage[];
}