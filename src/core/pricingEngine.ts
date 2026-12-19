import type { PricingBreakdown, PrintLineItem, ShopRates } from './printqrTypes';

export function calculateSheetsForItem(item: PrintLineItem): number {
  if (item.printState === 'dont_print') return 0;
  const pages = Math.max(0, Math.floor(item.logicalPages));
  const copies = Math.max(0, Math.floor(item.copies));
  if (pages === 0 || copies === 0) return 0;

  const perSheet = Math.max(1, Math.floor(item.imagesPerSheet ?? 1));
  const groupedPages = perSheet > 1 ? Math.ceil(pages / perSheet) : pages;

  if (item.duplex === 'double') {
    return Math.ceil(groupedPages / 2) * copies;
  }
  return groupedPages * copies;
}

export function calculateOrderPricing(
  items: PrintLineItem[],
  rates: ShopRates,
  ownerAdjustment = 0
): PricingBreakdown {
  let totalLogicalPages = 0;
  let printableLogicalPages = 0;
  let bwSheetsSingle = 0;
  let bwSheetsDouble = 0;
  let colorSheetsSingle = 0;
  let colorSheetsDouble = 0;
  let estimatedAmount = 0;
  let excludedCount = 0;
  let printedCount = 0;

  for (const item of items) {
    const pages = Math.max(0, Math.floor(item.logicalPages));
    const copies = Math.max(0, Math.floor(item.copies));
    totalLogicalPages += pages * copies;

    if (item.printState === 'dont_print') {
      excludedCount += 1;
      continue;
    }
    if (item.printState === 'printed') {
      printedCount += 1;
    }

    printableLogicalPages += pages * copies;
    const sheets = calculateSheetsForItem(item);
    const mult = rates.paperMultipliers?.[item.paperType] ?? 1;

    if (item.colorMode === 'bw') {
      if (item.duplex === 'double') {
        bwSheetsDouble += sheets;
        estimatedAmount += sheets * rates.bwDouble * mult;
      } else {
        bwSheetsSingle += sheets;
        estimatedAmount += sheets * rates.bwSingle * mult;
      }
    } else {
      if (item.duplex === 'double') {
        colorSheetsDouble += sheets;
        estimatedAmount += sheets * rates.colorDouble * mult;
      } else {
        colorSheetsSingle += sheets;
        estimatedAmount += sheets * rates.colorSingle * mult;
      }
    }
  }

  const roundedEstimate = Math.round(estimatedAmount * 100) / 100;
  const finalPayable = Math.max(0, Math.round((roundedEstimate + ownerAdjustment) * 100) / 100);
  const discountAmount = Math.round((roundedEstimate - finalPayable) * 100) / 100;

  return {
    totalLogicalPages,
    printableLogicalPages,
    bwSheetsSingle,
    bwSheetsDouble,
    colorSheetsSingle,
    colorSheetsDouble,
    totalPhysicalSheets: bwSheetsSingle + bwSheetsDouble + colorSheetsSingle + colorSheetsDouble,
    estimatedAmount: roundedEstimate,
    discountAmount,
    finalPayable,
    excludedCount,
    printedCount,
  };
}
