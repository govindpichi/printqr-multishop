export type ColorMode = 'color' | 'bw';
export type DuplexMode = 'single' | 'double';
export type PaperSize = 'A4' | 'A3' | 'CUSTOM';
export type PaperType = 'plain' | 'glossy' | 'matte' | 'sticker';
export type PrintState = 'unprinted' | 'printed' | 'dont_print';
export type PaymentStatus = 'pending' | 'partial' | 'paid';
export type PaymentMethod = 'upi' | 'cash';

export interface ShopRates {
  bwSingle: number;
  bwDouble: number;
  colorSingle: number;
  colorDouble: number;
  paperMultipliers?: Partial<Record<PaperType, number>>;
}

export interface PrintLineItem {
  id: string;
  name: string;
  logicalPages: number;
  copies: number;
  colorMode: ColorMode;
  duplex: DuplexMode;
  paperSize: PaperSize;
  paperType: PaperType;
  imagesPerSheet?: number; // >1 when multiple photos are arranged on one sheet
  printState: PrintState;
}

export interface PricingBreakdown {
  totalLogicalPages: number;
  printableLogicalPages: number;
  bwSheetsSingle: number;
  bwSheetsDouble: number;
  colorSheetsSingle: number;
  colorSheetsDouble: number;
  totalPhysicalSheets: number;
  estimatedAmount: number;
  discountAmount: number;
  finalPayable: number;
  excludedCount: number;
  printedCount: number;
}
