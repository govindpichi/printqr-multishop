export interface SpreadPageItem {
  id: string;
  fileId: string;
  pageIndex: number;
  includedInPrint: boolean;
  movedToPage?: number;
  deleted?: boolean;
}

export function movePageKeepingSource(
  pages: SpreadPageItem[],
  sourceId: string,
  targetPageNumber: number
): SpreadPageItem[] {
  return pages.map((p) => {
    if (p.id === sourceId) {
      return { ...p, includedInPrint: false, movedToPage: targetPageNumber };
    }
    return p;
  });
}

export function deletePageById(pages: SpreadPageItem[], pageId: string): SpreadPageItem[] {
  return pages.map((p) => (p.id === pageId ? { ...p, deleted: true, includedInPrint: false } : p));
}

export function getPrintablePages(pages: SpreadPageItem[]): SpreadPageItem[] {
  return pages.filter((p) => !p.deleted && p.includedInPrint);
}
