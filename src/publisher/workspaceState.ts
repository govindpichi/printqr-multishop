import type { CropInstance, SourceAsset } from './cropEngine';
import { createHistory, pushHistory, redoHistory, undoHistory, type HistoryState } from './historyEngine';
import { buildPhysicalSheets, type PhysicalSheet } from './sheetImposition';
import { canSafelyDeleteSource, restoreFromTrash, type TrashRecord } from './trashEngine';
import type { DuplexMode, PaperSize } from '../core/printqrTypes';

export interface PublisherSnapshot {
  assets: SourceAsset[];
  crops: CropInstance[];
  excludedFromPrintIds: string[];
  trash: TrashRecord<CropInstance | SourceAsset>[];
}

export interface PublisherWorkspaceState {
  history: HistoryState<PublisherSnapshot>;
  activePageId: string;
  selectedCropId: string | null;
  duplex: DuplexMode;
  paperSize: PaperSize;
}

export function createPublisherWorkspace(
  assets: SourceAsset[] = [],
  crops: CropInstance[] = [],
  duplex: DuplexMode = 'single',
  paperSize: PaperSize = 'A4'
): PublisherWorkspaceState {
  return {
    history: createHistory<PublisherSnapshot>({
      assets,
      crops,
      excludedFromPrintIds: [],
      trash: [],
    }),
    activePageId: 'page-1',
    selectedCropId: crops[0]?.id ?? null,
    duplex,
    paperSize,
  };
}

export function addOrUpdateCrop(
  state: PublisherWorkspaceState,
  crop: CropInstance
): PublisherWorkspaceState {
  const snap = state.history.present;
  const exists = snap.crops.some((c) => c.id === crop.id);
  const nextCrops = exists
    ? snap.crops.map((c) => (c.id === crop.id ? crop : c))
    : [...snap.crops, crop];

  return {
    ...state,
    selectedCropId: crop.id,
    history: pushHistory(state.history, { ...snap, crops: nextCrops }),
  };
}

export function moveCropToTrash(
  state: PublisherWorkspaceState,
  cropId: string
): PublisherWorkspaceState {
  const snap = state.history.present;
  const target = snap.crops.find((c) => c.id === cropId);
  if (!target) return state;

  const trashRecord: TrashRecord<CropInstance> = {
    id: `trash_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    kind: 'crop',
    deletedAt: Date.now(),
    item: target,
  };

  return {
    ...state,
    selectedCropId: state.selectedCropId === cropId ? null : state.selectedCropId,
    history: pushHistory(state.history, {
      ...snap,
      crops: snap.crops.filter((c) => c.id !== cropId),
      trash: [trashRecord, ...snap.trash],
    }),
  };
}

export function toggleDontPrint(
  state: PublisherWorkspaceState,
  cropId: string
): PublisherWorkspaceState {
  const snap = state.history.present;
  const exists = snap.excludedFromPrintIds.includes(cropId);
  const nextExcluded = exists
    ? snap.excludedFromPrintIds.filter((id) => id !== cropId)
    : [...snap.excludedFromPrintIds, cropId];

  return {
    ...state,
    history: pushHistory(state.history, { ...snap, excludedFromPrintIds: nextExcluded }),
  };
}

export function deleteSourceAssetIfSafe(
  state: PublisherWorkspaceState,
  sourceAssetId: string,
  force = false
): { state: PublisherWorkspaceState; blocked: boolean; referenceCount: number } {
  const snap = state.history.present;
  const check = canSafelyDeleteSource(sourceAssetId, snap.crops);
  if (!check.safe && !force) {
    return { state, blocked: true, referenceCount: check.referenceCount };
  }

  const asset = snap.assets.find((a) => a.id === sourceAssetId);
  const nextAssets = snap.assets.filter((a) => a.id !== sourceAssetId);
  const nextCrops = force
    ? snap.crops.filter((c) => c.sourceAssetId !== sourceAssetId)
    : snap.crops;

  const nextTrash = asset
    ? [
        {
          id: `trash_src_${Date.now()}`,
          kind: 'source_file' as const,
          deletedAt: Date.now(),
          item: asset,
        },
        ...snap.trash,
      ]
    : snap.trash;

  return {
    blocked: false,
    referenceCount: check.referenceCount,
    state: {
      ...state,
      history: pushHistory(state.history, {
        ...snap,
        assets: nextAssets,
        crops: nextCrops,
        trash: nextTrash,
      }),
    },
  };
}

export function restoreTrashCrop(
  state: PublisherWorkspaceState,
  trashId: string
): PublisherWorkspaceState {
  const snap = state.history.present;
  const { restored, remaining } = restoreFromTrash(snap.trash, trashId);
  if (!restored) return state;

  const nextSnapshot: PublisherSnapshot =
    restored.kind === 'source_file'
      ? {
          ...snap,
          assets: [restored.item as SourceAsset, ...snap.assets],
          trash: remaining,
        }
      : {
          ...snap,
          crops: [...snap.crops, restored.item as CropInstance],
          trash: remaining,
        };

  return {
    ...state,
    history: pushHistory(state.history, nextSnapshot),
  };
}

export function undoWorkspace(state: PublisherWorkspaceState): PublisherWorkspaceState {
  return { ...state, history: undoHistory(state.history) };
}

export function redoWorkspace(state: PublisherWorkspaceState): PublisherWorkspaceState {
  return { ...state, history: redoHistory(state.history) };
}

export function getPrintableSheets(state: PublisherWorkspaceState): PhysicalSheet[] {
  const snap = state.history.present;
  const printableIds = snap.crops
    .filter((c) => !c.hidden && !snap.excludedFromPrintIds.includes(c.id))
    .map((c) => c.id);
  return buildPhysicalSheets(printableIds, state.duplex, state.paperSize);
}
