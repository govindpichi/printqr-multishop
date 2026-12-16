export interface CardBatchConfig {
  sheetWidthMm: number;
  sheetHeightMm: number;
  cardWidthMm: number;
  cardHeightMm: number;
  bleedMm: number;
  gapMm: number;
  marginMm: number;
  showCropMarks: boolean;
}

export function computeCardGridPositions(cfg: CardBatchConfig): RectBox[] {
  const usableW = cfg.sheetWidthMm - cfg.marginMm * 2;
  const usableH = cfg.sheetHeightMm - cfg.marginMm * 2;
  const cellW = cfg.cardWidthMm + cfg.bleedMm * 2;
  const cellH = cfg.cardHeightMm + cfg.bleedMm * 2;

  const cols = Math.max(1, Math.floor((usableW + cfg.gapMm) / (cellW + cfg.gapMm)));
  const rows = Math.max(1, Math.floor((usableH + cfg.gapMm) / (cellH + cfg.gapMm)));

  const boxes: RectBox[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      boxes.push({
        x: cfg.marginMm + c * (cellW + cfg.gapMm),
        y: cfg.marginMm + r * (cellH + cfg.gapMm),
        width: cellW,
        height: cellH,
      });
    }
  }
  return boxes;
}

export function buildCropMarksForBox(box: RectBox, markLen = 4, offset = 2) {
  return [
    { x1: box.x - offset - markLen, y1: box.y, x2: box.x - offset, y2: box.y },
    { x1: box.x, y1: box.y - offset - markLen, x2: box.x, y2: box.y - offset },
    { x1: box.x + box.width + offset, y1: box.y, x2: box.x + box.width + offset + markLen, y2: box.y },
    { x1: box.x + box.width, y1: box.y - offset - markLen, x2: box.x + box.width, y2: box.y - offset },
    { x1: box.x - offset - markLen, y1: box.y + box.height, x2: box.x - offset, y2: box.y + box.height },
    { x1: box.x, y1: box.y + box.height + offset, x2: box.x, y2: box.y + box.height + offset + markLen },
    { x1: box.x + box.width + offset, y1: box.y + box.height, x2: box.x + box.width + offset + markLen, y2: box.y + box.height },
    { x1: box.x + box.width, y1: box.y + box.height + offset, x2: box.x + box.width, y2: box.y + box.height + offset + markLen },
  ];
}

export interface RectBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function boxesOverlap(a: RectBox, b: RectBox): boolean {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

export function isOutsideSafeMargin(
  box: RectBox,
  pageWidth: number,
  pageHeight: number,
  margin: number
): boolean {
  return (
    box.x < margin ||
    box.y < margin ||
    box.x + box.width > pageWidth - margin ||
    box.y + box.height > pageHeight - margin
  );
}

export function getCutoutOrMarginWarnings(
  items: Array<{ id: string; name?: string; x: number; y: number; width: number; height: number; scale?: number; holes?: Array<{ x: number; y: number; width: number; height: number }> }>,
  pageWidth: number,
  pageHeight: number,
  safeMargin = 12
): string[] {
  const warnings: string[] = [];
  for (const it of items) {
    const w = it.width * (it.scale ?? 1);
    const h = it.height * (it.scale ?? 1);
    const box: RectBox = { x: it.x, y: it.y, width: w, height: h };
    const label = it.name || it.id;
    if (isOutsideSafeMargin(box, pageWidth, pageHeight, safeMargin)) {
      warnings.push(`"${label}" extends outside the ${safeMargin}pt safe margin.`);
    }
    if (it.holes && it.holes.length > 0) {
      for (const hole of it.holes) {
        if (boxesOverlap(box, hole)) {
          warnings.push(`"${label}" overlaps a cutout region.`);
        }
      }
    }
  }
  return warnings;
}

