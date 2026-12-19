import type { CropInstance } from './cropEngine';

export interface TrashRecord<T> {
  id: string;
  kind: 'object' | 'crop' | 'page' | 'source_file';
  deletedAt: number;
  item: T;
}

export function findSourceReferences(sourceAssetId: string, crops: CropInstance[]): number {
  return crops.filter((c) => c.sourceAssetId === sourceAssetId).length;
}

export function canSafelyDeleteSource(sourceAssetId: string, crops: CropInstance[]): {
  safe: boolean;
  referenceCount: number;
} {
  const referenceCount = findSourceReferences(sourceAssetId, crops);
  return { safe: referenceCount === 0, referenceCount };
}

export function restoreFromTrash<T>(
  trash: TrashRecord<T>[],
  recordId: string
): { restored: TrashRecord<T> | null; remaining: TrashRecord<T>[] } {
  const target = trash.find((t) => t.id === recordId) ?? null;
  return {
    restored: target,
    remaining: trash.filter((t) => t.id !== recordId),
  };
}
