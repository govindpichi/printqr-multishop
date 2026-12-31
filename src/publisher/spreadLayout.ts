export interface SpreadPageItem {
  id: string;
  fileId?: string;
  pageIndex?: number;
  label?: string;
  omitted?: boolean;
  emptySlot?: boolean;
  crop?: { x: number; y: number; scale: number };
}

export type SpreadMode = "single" | "dual";
export type PrintScope = "selected" | "all" | "all_except_omitted";

export function resolveScopeIds(
  allIds: string[],
  selectedIds: string[],
  omittedIds: Set<string>,
  scope: PrintScope
): string[] {
  if (scope === "selected") {
    return selectedIds.filter((id) => !omittedIds.has(id));
  }
  if (scope === "all_except_omitted") {
    return allIds.filter((id) => !omittedIds.has(id));
  }
  return [...allIds];
}

export function buildSpreads(items: SpreadPageItem[], mode: SpreadMode): SpreadPageItem[][] {
  if (mode === "single") return items.map((item) => [item]);
  const spreads: SpreadPageItem[][] = [];
  for (let i = 0; i < items.length; i += 2) {
    spreads.push(items.slice(i, i + 2));
  }
  return spreads;
}

export function movePageLeavingPlaceholder(
  pages: SpreadPageItem[],
  fromIndex: number,
  toIndex: number
): SpreadPageItem[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= pages.length ||
    toIndex >= pages.length ||
    fromIndex === toIndex
  ) {
    return pages;
  }
  const next = pages.map((p) => ({ ...p }));
  const source = next[fromIndex];
  const moved: SpreadPageItem = {
    ...source,
    id: source.id + "-moved-" + Date.now(),
    emptySlot: false,
  };
  next[fromIndex] = {
    ...source,
    emptySlot: true,
    omitted: true,
  };
  next.splice(toIndex, 0, moved);
  return next;
}

export function getPrintablePages(pages: SpreadPageItem[]): SpreadPageItem[] {
  return pages.filter((p) => !p.emptySlot && !p.omitted);
}
