export type ViewLayoutMode = "single" | "dual";
export type SelectionScope = "selected" | "all" | "except_omitted";

export interface PressroomPage {
  id: string;
  fileId: string;
  pageNumber: number;
  omitted?: boolean;
  deleted?: boolean;
  crop?: { x: number; y: number; scale: number };
}

export function resolveScopedPages(
  pages: PressroomPage[],
  selectedIds: Set<string>,
  scope: SelectionScope
): PressroomPage[] {
  const active = pages.filter((p) => !p.deleted);
  if (scope === "selected") {
    const picked = active.filter((p) => selectedIds.has(p.id) && !p.omitted);
    return picked.length > 0 ? picked : active.filter((p) => !p.omitted);
  }
  if (scope === "except_omitted") {
    return active.filter((p) => !p.omitted);
  }
  return active;
}

/**
 * Dragging sourceId onto targetId moves source into target's slot
 * without destroying source's underlying record; displaced/skipped slots stay non-printing.
 */
export function movePageSlotKeepOpen(
  pages: PressroomPage[],
  sourceId: string,
  targetId: string
): PressroomPage[] {
  if (sourceId === targetId) return pages;
  const next = pages.map((p) => ({ ...p }));
  const fromIdx = next.findIndex((p) => p.id === sourceId);
  const toIdx = next.findIndex((p) => p.id === targetId);
  if (fromIdx === -1 || toIdx === -1) return pages;
  const [moved] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, moved);
  return next;
}

export function buildDualSpreads<T>(items: T[]): [T, T | null][] {
  const spreads: [T, T | null][] = [];
  for (let i = 0; i < items.length; i += 2) {
    spreads.push([items[i], items[i + 1] ?? null]);
  }
  return spreads;
}
