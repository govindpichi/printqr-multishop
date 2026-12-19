export interface NormalizedRect {
  x: number; // 0..1
  y: number; // 0..1
  width: number; // 0..1
  height: number; // 0..1
}

export interface SourceAsset {
  id: string;
  name: string;
  mimeType: string;
  width: number;
  height: number;
  url: string;
  isGrayscaleDerivative?: boolean;
}

export interface CropInstance {
  id: string;
  sourceAssetId: string;
  pageId: string;
  rect: NormalizedRect; // Non-destructive crop inside sourceAsset
  x: number; // Canvas position (px)
  y: number; // Canvas position (px)
  width: number; // Canvas width (px)
  height: number; // Canvas height (px)
  rotationDeg: number;
  flipX?: boolean;
  flipY?: boolean;
  locked?: boolean;
  hidden?: boolean;
  zIndex: number;
  label?: string;
}

export function clampRect(rect: NormalizedRect): NormalizedRect {
  const x = Math.max(0, Math.min(0.95, rect.x));
  const y = Math.max(0, Math.min(0.95, rect.y));
  const width = Math.max(0.05, Math.min(1 - x, rect.width));
  const height = Math.max(0.05, Math.min(1 - y, rect.height));
  return { x, y, width, height };
}

export function createCropFromSource(
  source: SourceAsset,
  pageId: string,
  rect: NormalizedRect = { x: 0, y: 0, width: 1, height: 1 },
  zIndex = 1,
  label?: string
): CropInstance {
  const safeRect = clampRect(rect);
  const baseWidth = 240;
  const aspect = (source.height * safeRect.height) / Math.max(1, source.width * safeRect.width);
  const baseHeight = Math.max(80, Math.min(360, Math.round(baseWidth * aspect)));

  return {
    id: `crop_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    sourceAssetId: source.id,
    pageId,
    rect: safeRect,
    x: 32,
    y: 32,
    width: baseWidth,
    height: baseHeight,
    rotationDeg: 0,
    locked: false,
    hidden: false,
    zIndex,
    label: label ?? source.name,
  };
}
