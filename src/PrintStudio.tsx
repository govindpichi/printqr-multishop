import './publisher/printqrTheme.css';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { PublisherDrawer, type SourceAsset } from './publisher';

export interface StudioSourceFile {
  id: string;
  name: string;
  filePath?: string;
  url?: string;
  printType?: string;
  sides?: string;
  copies?: number;
  pages?: number;
}

export interface PrintStudioProps {
  supabase?: SupabaseClient;
  orderId?: string;
  files: StudioSourceFile[];
  bwRate?: number;
  colorRate?: number;
  onApplyTotal?: (total: number) => void | Promise<void>;
  onRequestMoreDocs?: () => void | Promise<void>;
  onRefreshFiles?: () => void | Promise<void>;
  onClose?: () => void | Promise<void>;
}

interface PlacedItem {
  uid: string;
  sourceId: string;
  name: string;
  pageNumber?: number;
  xPct: number;
  yPct: number;
  scale: number;
  rotation: number;
  colorMode: 'bw' | 'color';
  copies: number;
  sides: 'single' | 'double';
  printed: boolean;
  previewUrl?: string;
}

interface SheetPage {
  id: string;
  number: number;
  items: PlacedItem[];
}

type PaperKey = 'A4' | 'A3' | 'Letter' | 'Legal';

const PAPER_CONFIG: Record<PaperKey, { label: string; aspectRatio: string; rateMultiplier: number }> = {
  A4: { label: 'A4', aspectRatio: '210 / 297', rateMultiplier: 1 },
  A3: { label: 'A3', aspectRatio: '297 / 420', rateMultiplier: 2 },
  Letter: { label: 'Letter', aspectRatio: '8.5 / 11', rateMultiplier: 1 },
  Legal: { label: 'Legal', aspectRatio: '8.5 / 14', rateMultiplier: 1.5 },
};

const DRAFT_PREFIX = 'printqr_studio_draft_';

function getDraftKey(orderId?: string): string {
  return `${DRAFT_PREFIX}${orderId || 'default'}`;
}

export function clearStudioDraft(orderId?: string): void {
  try {
    localStorage.removeItem(getDraftKey(orderId));
  } catch {
    // ignore storage errors
  }
}

export function hasStudioDraft(orderId?: string): boolean {
  try {
    return Boolean(localStorage.getItem(getDraftKey(orderId)));
  } catch {
    return false;
  }
}

function makeUid(): string {
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function isImageFile(name: string): boolean {
  return /\.(png|jpe?g|webp|gif|bmp|svg)$/i.test(name);
}

function isPdfFile(name: string): boolean {
  return /\.pdf$/i.test(name);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export const PrintStudio: React.FC<PrintStudioProps> = ({
  supabase,
  orderId,
  files,
  bwRate = 2,
  colorRate = 8,
  onApplyTotal,
  onRequestMoreDocs,
  onRefreshFiles,
  onClose,
}) => {
  const [paperSize, setPaperSize] = useState<PaperKey>('A4');
  const [activeTab, setActiveTab] = useState<'all' | 'pdf' | 'images'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [pages, setPages] = useState<SheetPage[]>(() => [
    { id: 'page_1', number: 1, items: [] },
  ]);
  const [activePageId, setActivePageId] = useState<string>('page_1');
  const [selectedItemUid, setSelectedItemUid] = useState<string | null>(null);
  const [checkedSourceIds, setCheckedSourceIds] = useState<string[]>([]);
  const [checkedItemUids, setCheckedItemUids] = useState<string[]>([]);
  const [dragOverPageId, setDragOverPageId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [previewUrls, setPreviewUrls] = useState<Record<string, string>>({});
  const [inspectFileId, setInspectFileId] = useState<string | null>(null);
  const [twoPagePreview, setTwoPagePreview] = useState<boolean>(false);

  // PDF Page Modal state
  const [pdfModalFile, setPdfModalFile] = useState<StudioSourceFile | null>(null);
  const [selectedPdfPages, setSelectedPdfPages] = useState<number[]>([1]);
  const [pdfTargetPageNum, setPdfTargetPageNum] = useState<number>(1);

  const showNotice = useCallback((msg: string) => {
    setStatusMessage(msg);
  }, []);

  const canvasRefs = useRef<Record<string, HTMLDivElement | null>>({});

  // Bounded in-memory history for safe editing. The existing draft autosave
  // remains the recovery source; history is intentionally session-local.
  const undoStackRef = useRef<SheetPage[][]>([]);
  const redoStackRef = useRef<SheetPage[][]>([]);
  const previousPagesRef = useRef<SheetPage[]>(pages);
  const skipHistoryRef = useRef(false);

  useEffect(() => {
    if (skipHistoryRef.current) {
      skipHistoryRef.current = false;
      previousPagesRef.current = pages;
      return;
    }
    const before = previousPagesRef.current;
    if (JSON.stringify(before) !== JSON.stringify(pages)) {
      undoStackRef.current = [...undoStackRef.current, before].slice(-60);
      redoStackRef.current = [];
      previousPagesRef.current = pages;
    }
  }, [pages]);

  const undoEdit = useCallback(() => {
    const previous = undoStackRef.current.pop();
    if (!previous) return;
    redoStackRef.current.push(pages);
    skipHistoryRef.current = true;
    setPages(previous);
    setActivePageId(previous.find((page) => page.id === activePageId)?.id || previous[0]?.id || 'page_1');
    showNotice('Undo');
  }, [pages, activePageId, showNotice]);

  const redoEdit = useCallback(() => {
    const next = redoStackRef.current.pop();
    if (!next) return;
    undoStackRef.current.push(pages);
    skipHistoryRef.current = true;
    setPages(next);
    setActivePageId(next.find((page) => page.id === activePageId)?.id || next[0]?.id || 'page_1');
    showNotice('Redo');
  }, [pages, activePageId, showNotice]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = target && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
      if (typing || !(event.ctrlKey || event.metaKey)) return;
      if (event.key.toLowerCase() === 'z' && !event.shiftKey) {
        event.preventDefault(); undoEdit();
      } else if (event.key.toLowerCase() === 'y' || (event.key.toLowerCase() === 'z' && event.shiftKey)) {
        event.preventDefault(); redoEdit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [undoEdit, redoEdit]);

  const [selectedUids, setSelectedUids] = useState<string[]>([]);
  const [selectedPageIds, setSelectedPageIds] = useState<string[]>([]);
  const [skippedPageIds, setSkippedPageIds] = useState<string[]>([]);
  const [multiSelectMode, setMultiSelectMode] = useState<boolean>(false);
  const [draggedMediaUid, setDraggedMediaUid] = useState<string | null>(null);

  const togglePageSelect = useCallback((pageId: string, multi = false) => {
    setActivePageId(pageId);
    setSelectedPageIds((prev) => {
      if (!multi) return [pageId];
      return prev.includes(pageId) ? prev.filter((id) => id !== pageId) : [...prev, pageId];
    });
  }, []);

  const togglePageSkipPrint = useCallback((pageId: string) => {
    setSkippedPageIds((prev) =>
      prev.includes(pageId) ? prev.filter((id) => id !== pageId) : [...prev, pageId]
    );
  }, []);


  const handleDuplicateSelected = useCallback(() => {
    const targets = selectedUids.length > 0 ? selectedUids : selectedItemUid ? [selectedItemUid] : [];
    if (targets.length === 0) return;
    setPages((prev) =>
      prev.map((pg) => {
        const toClone = pg.items.filter((it) => targets.includes(it.uid));
        if (toClone.length === 0) return pg;
        const clones = toClone.map((it) => ({
          ...it,
          uid: makeUid(),
          xPct: Math.min(82, it.xPct + 4),
          yPct: Math.min(82, it.yPct + 4),
          printed: false,
        }));
        return { ...pg, items: [...pg.items, ...clones] };
      })
    );
  }, [selectedUids, selectedItemUid]);


  // Resolve preview URLs (signed first for private bucket, then public fallback)
  useEffect(() => {
    let cancelled = false;
    async function loadPreviews() {
      const nextMap: Record<string, string> = {};
      for (const file of files) {
        if (file.url) {
          nextMap[file.id] = file.url;
          continue;
        }
        if (supabase && file.filePath) {
          const cleanPath = file.filePath.replace(/^print-files\//, '');
          try {
            const { data: signed } = await supabase.storage
              .from('print-files')
              .createSignedUrl(cleanPath, 3600);
            if (signed?.signedUrl) {
              nextMap[file.id] = signed.signedUrl;
              continue;
            }
          } catch {
            // fallback to public URL
          }
          try {
            const { data: pub } = supabase.storage
              .from('print-files')
              .getPublicUrl(cleanPath);
            if (pub?.publicUrl) {
              nextMap[file.id] = pub.publicUrl;
            }
          } catch {
            // ignore
          }
        }
      }
      if (!cancelled) {
        setPreviewUrls(nextMap);
      }
    }
    loadPreviews();
    return () => {
      cancelled = true;
    };
  }, [files, supabase]);

  // Load saved draft if present
  useEffect(() => {
    try {
      const raw = localStorage.getItem(getDraftKey(orderId));
      if (!raw) return;
      const parsed = JSON.parse(raw) as {
        paperSize?: PaperKey;
        pages?: SheetPage[];
        activePageId?: string;
      };
      if (parsed.paperSize && PAPER_CONFIG[parsed.paperSize]) {
        setPaperSize(parsed.paperSize);
      }
      if (Array.isArray(parsed.pages) && parsed.pages.length > 0) {
        const normalizedPages: SheetPage[] = parsed.pages.map((pg, idx) => ({
          ...pg,
          number: pg.number || idx + 1,
          items: Array.isArray(pg.items)
            ? pg.items.map((it) => ({
                ...it,
                copies: Math.max(1, it.copies || 1),
                sides: it.sides === 'double' ? 'double' : 'single',
                printed: Boolean(it.printed),
              }))
            : [],
        }));
        setPages(normalizedPages);
        setActivePageId(parsed.activePageId || normalizedPages[0].id);
      }
    } catch {
      // ignore malformed draft
    }
  }, [orderId]);

  // Persist draft automatically
  useEffect(() => {
    try {
      localStorage.setItem(
        getDraftKey(orderId),
        JSON.stringify({ paperSize, pages, activePageId })
      );
    } catch {
      // ignore storage quota errors
    }
  }, [orderId, paperSize, pages, activePageId]);

  const activePage = useMemo(
    () => pages.find((p) => p.id === activePageId) ?? pages[0],
    [pages, activePageId]
  );

  const filteredFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return files.filter((f) => {
      const pdf = isPdfFile(f.name);
      if (activeTab === 'pdf' && !pdf) return false;
      if (activeTab === 'images' && pdf) return false;
      if (!q) return true;
      return f.name.toLowerCase().includes(q);
    });
  }, [files, activeTab, searchQuery]);

  const unprintedCount = useMemo(() => {
    let count = 0;
    for (const pg of pages) {
      for (const it of pg.items) {
        if (!it.printed) count += 1;
      }
    }
    return count;
  }, [pages]);

  const addPlacedItemToPage = useCallback(
    (
      targetPageId: string,
      file: StudioSourceFile,
      opts?: { pageNumber?: number; xPct?: number; yPct?: number }
    ) => {
      const defaultColor: 'bw' | 'color' =
        file.printType && /color/i.test(file.printType) ? 'color' : 'bw';
      const defaultSides: 'single' | 'double' =
        file.sides && /double|duplex|2/i.test(file.sides) ? 'double' : 'single';
      const defaultCopies = Math.max(1, file.copies || 1);

      const newItem: PlacedItem = {
        uid: makeUid(),
        sourceId: file.id,
        name: file.name,
        pageNumber: opts?.pageNumber,
        xPct: Math.min(76, Math.max(4, opts?.xPct ?? 12)),
        yPct: Math.min(76, Math.max(4, opts?.yPct ?? 12)),
        scale: 1,
        rotation: 0,
        colorMode: defaultColor,
        copies: defaultCopies,
        sides: defaultSides,
        printed: false,
        previewUrl: previewUrls[file.id] || file.url,
      };

      setPages((prev) =>
        prev.map((pg) =>
          pg.id === targetPageId ? { ...pg, items: [...pg.items, newItem] } : pg
        )
      );
      setActivePageId(targetPageId);
      setSelectedItemUid(newItem.uid);
      showNotice(
        `Placed ${file.name}${opts?.pageNumber ? ` (P.${opts.pageNumber})` : ''} on sheet`
      );
    },
    [previewUrls, showNotice]
  );

const handleDropMediaToPage = useCallback(
    (sourceOrItemId: string, targetPageId: string, _replaceOrAppend = true) => {
      const file = files.find((f) => f.id === sourceOrItemId);
      if (file) {
        addPlacedItemToPage(targetPageId, file);
        return;
      }
      setPages((prev) => {
        let moved: PlacedItem | undefined;
        const stripped = prev.map((pg) => {
          const found = pg.items.find((it) => it.uid === sourceOrItemId);
          if (found) moved = found;
          return { ...pg, items: pg.items.filter((it) => it.uid !== sourceOrItemId) };
        });
        if (!moved) return prev;
        return stripped.map((pg) =>
          pg.id === targetPageId ? { ...pg, items: [...pg.items, { ...moved!, printed: false }] } : pg
        );
      });
      setActivePageId(targetPageId);
    },
    [files, addPlacedItemToPage]
  );

  const handleBatchPlaceCheckedSources = () => {
    if (!activePage || checkedSourceIds.length === 0) return;
    checkedSourceIds.forEach((id, idx) => {
      const f = files.find((item) => item.id === id);
      if (f) {
        addPlacedItemToPage(activePage.id, f, {
          xPct: 8 + (idx % 2) * 44,
          yPct: 8 + Math.floor(idx / 2) * 34,
        });
      }
    });
    setCheckedSourceIds([]);
  };

  const toggleSourceCheck = (id: string) => {
    setCheckedSourceIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleItemCheck = (uid: string) => {
    setCheckedItemUids((prev) =>
      prev.includes(uid) ? prev.filter((x) => x !== uid) : [...prev, uid]
    );
  };

  const setPrintedForUids = (uids: string[], printed: boolean) => {
    const uidSet = new Set(uids);
    setPages((prev) =>
      prev.map((pg) => ({
        ...pg,
        items: pg.items.map((it) =>
          uidSet.has(it.uid) ? { ...it, printed } : it
        ),
      }))
    );
    showNotice(
      printed
        ? `Marked ${uids.length} item(s) as Printed`
        : `Marked ${uids.length} item(s) as Unprinted`
    );
  };

  const handleBatchDeleteCheckedItems = () => {
    if (checkedItemUids.length === 0) return;
    const uidSet = new Set(checkedItemUids);
    setPages((prev) =>
      prev.map((pg) => ({
        ...pg,
        items: pg.items.filter((it) => !uidSet.has(it.uid)),
      }))
    );
    if (selectedItemUid && uidSet.has(selectedItemUid)) {
      setSelectedItemUid(null);
    }
    setCheckedItemUids([]);
    showNotice(`Removed ${uidSet.size} selected item(s)`);
  };

  const handleFileDragStart = (
    e: React.DragEvent<HTMLElement>,
    file: StudioSourceFile,
    pageNumber?: number
  ) => {
    e.dataTransfer.setData(
      'application/json',
      JSON.stringify({ sourceId: file.id, pageNumber })
    );
    e.dataTransfer.effectAllowed = 'copy';
  };

  const handleExistingItemDragStart = (
    e: React.DragEvent<HTMLElement>,
    itemUid: string,
    fromPageId: string
  ) => {
    e.dataTransfer.setData(
      'application/x-printstudio-move',
      JSON.stringify({ itemUid, fromPageId })
    );
    e.dataTransfer.effectAllowed = 'move';
  };

  const handlePageDrop = (e: React.DragEvent<HTMLElement>, targetPageId: string) => {
    e.preventDefault();
    setDragOverPageId(null);

    const rect = canvasRefs.current[targetPageId]?.getBoundingClientRect();
    const xPct = rect
      ? ((e.clientX - rect.left) / rect.width) * 100 - 14
      : 14;
    const yPct = rect
      ? ((e.clientY - rect.top) / rect.height) * 100 - 10
      : 14;

    const moveRaw = e.dataTransfer.getData('application/x-printstudio-move');
    if (moveRaw) {
      try {
        const { itemUid, fromPageId } = JSON.parse(moveRaw) as {
          itemUid: string;
          fromPageId: string;
        };
        let movingItem: PlacedItem | undefined;
        const withoutOld = pages.map((pg) => {
          if (pg.id !== fromPageId) return pg;
          movingItem = pg.items.find((it) => it.uid === itemUid);
          return { ...pg, items: pg.items.filter((it) => it.uid !== itemUid) };
        });

        if (movingItem) {
          const updated: PlacedItem = {
            ...movingItem,
            xPct: Math.min(80, Math.max(2, xPct)),
            yPct: Math.min(80, Math.max(2, yPct)),
          };
          setPages(
            withoutOld.map((pg) =>
              pg.id === targetPageId
                ? { ...pg, items: [...pg.items, updated] }
                : pg
            )
          );
          setActivePageId(targetPageId);
          setSelectedItemUid(updated.uid);
          return;
        }
      } catch {
        // fallback below
      }
    }

    const fileRaw = e.dataTransfer.getData('application/json');
    if (fileRaw) {
      try {
        const { sourceId, pageNumber } = JSON.parse(fileRaw) as {
          sourceId: string;
          pageNumber?: number;
        };
        const file = files.find((f) => f.id === sourceId);
        if (file) {
          addPlacedItemToPage(targetPageId, file, { pageNumber, xPct, yPct });
        }
      } catch {
        // ignore invalid payload
      }
    }
  };

  // Quick Print ONLY sheets (never the shop dashboard)
  const handleQuickPrint = (mode: 'active' | 'all' | 'unprinted') => {
    const sheetsToPrint =
      mode === 'active'
        ? activePage
          ? [activePage]
          : []
        : mode === 'unprinted'
          ? pages
              .map((pg) => ({
                ...pg,
                items: pg.items.filter((it) => !it.printed),
              }))
              .filter((pg) => pg.items.length > 0)
          : pages.filter((pg) => pg.items.length > 0);

    if (sheetsToPrint.length === 0) {
      showNotice('No sheet items to quick-print');
      return;
    }

    const printWin = window.open('', '_blank', 'width=900,height=700');
    if (!printWin) {
      showNotice('Popup blocked ? allow popups for Quick Print');
      return;
    }

    const printedUids: string[] = [];
    const sheetsHtml = sheetsToPrint
      .map((pg) => {
        const itemsHtml = pg.items
          .map((it) => {
            printedUids.push(it.uid);
            const imgTag =
              it.previewUrl && isImageFile(it.name)
                ? `<img src="${escapeHtml(it.previewUrl)}" style="max-width:100%;max-height:110px;object-fit:contain;display:block;margin-bottom:4px;" />`
                : '';
            return `<div style="position:absolute;left:${it.xPct}%;top:${it.yPct}%;width:${28 * it.scale}%;transform:rotate(${it.rotation}deg);transform-origin:center;border:1px solid #cbd5e1;padding:6px;border-radius:4px;background:#fff;font-size:11px;">
              ${imgTag}
              <div style="font-weight:600;">${escapeHtml(it.name)}</div>
              <div>${it.pageNumber ? `Page ${it.pageNumber} ? ` : ''}${it.colorMode.toUpperCase()} ? ${it.copies}x ? ${it.sides === 'double' ? '2-Sided' : '1-Sided'}</div>
            </div>`;
          })
          .join('');

        return `<section class="sheet">
          <div class="sheet-meta">Sheet ${pg.number} (${paperSize})</div>
          <div class="canvas">${itemsHtml}</div>
        </section>`;
      })
      .join('');

    printWin.document.write(`<!doctype html>
<html>
<head>
  <title>Quick Print ? ${escapeHtml(orderId || 'Sheets')}</title>
  <style>
    @page { size: ${paperSize}; margin: 12mm; }
    body { margin: 0; font-family: system-ui, sans-serif; background: #fff; color: #0f172a; }
    .sheet { page-break-after: always; padding: 8px 0; }
    .sheet:last-child { page-break-after: auto; }
    .sheet-meta { font-size: 11px; color: #64748b; margin-bottom: 6px; }
    .canvas { position: relative; width: 100%; aspect-ratio: ${PAPER_CONFIG[paperSize].aspectRatio}; border: 1px solid #cbd5e1; overflow: hidden; }
  </style>
</head>
<body>
  ${sheetsHtml}
  <script>window.onload = function () { setTimeout(function () { window.print(); }, 150); };</script>
</body>
</html>`);
    printWin.document.close();

    setPrintedForUids(printedUids, true);
    showNotice(`Sent ${sheetsToPrint.length} sheet(s) to Quick Print`);
  };

  const handleAddPage = () => {
    const nextNum = pages.length + 1;
    const id = `page_${nextNum}_${Date.now().toString(36)}`;
    setPages((prev) => [...prev, { id, number: nextNum, items: [] }]);
    setActivePageId(id);
  };

  const handleDuplicateActivePage = () => {
    if (!activePage) return;
    const nextNum = pages.length + 1;
    const id = `page_${nextNum}_${Date.now().toString(36)}`;
    const clonedItems = activePage.items.map((it) => ({
      ...it,
      uid: makeUid(),
      printed: false,
    }));
    setPages((prev) => [
      ...prev,
      { id, number: nextNum, items: clonedItems },
    ]);
    setActivePageId(id);
    showNotice(`Duplicated Sheet ${activePage.number} into Sheet ${nextNum}`);
  };


  const handleOrganizeTwoPages = useCallback(() => {
    setPages((prev) => {
      const next = prev.length >= 2 ? [...prev] : [
        prev[0] || { id: 'page_1', number: 1, items: [] },
        { id: `page_2_${Date.now().toString(36)}`, number: 2, items: [] },
      ];
      const p1 = next[0];
      const p2 = next[1];
      const allItems = next.flatMap((pg) => pg.items);
      const half = Math.ceil(allItems.length / 2);

      const firstItems = allItems.slice(0, half).map((it, idx) => ({
        ...it,
        xPct: 8 + (idx % 2) * 44,
        yPct: 8 + Math.floor(idx / 2) * 34,
      }));
      const secondItems = allItems.slice(half).map((it, idx) => ({
        ...it,
        xPct: 8 + (idx % 2) * 44,
        yPct: 8 + Math.floor(idx / 2) * 34,
      }));

      return [
        { ...p1, number: 1, items: firstItems },
        { ...p2, number: 2, items: secondItems },
        ...next.slice(2).map((pg, idx) => ({ ...pg, number: idx + 3 })),
      ];
    });
    setTwoPagePreview(true);
    showNotice('Organized items across 2 pages in Two-Page Preview');
  }, [showNotice]);

  const handleAutoFitActivePage = () => {
    if (!activePage || activePage.items.length === 0) return;
    const count = activePage.items.length;
    const cols = Math.ceil(Math.sqrt(count));
    const rows = Math.ceil(count / cols);
    const cellW = 84 / cols;
    const cellH = 84 / rows;

    setPages((prev) =>
      prev.map((pg) => {
        if (pg.id !== activePage.id) return pg;
        return {
          ...pg,
          items: pg.items.map((it, idx) => {
            const r = Math.floor(idx / cols);
            const c = idx % cols;
            return {
              ...it,
              xPct: 8 + c * cellW,
              yPct: 8 + r * cellH,
              scale: Math.max(0.55, Math.min(1, 0.92 / Math.max(cols, rows))),
            };
          }),
        };
      })
    );
    showNotice(`Auto-fitted ${count} item(s) on Sheet ${activePage.number}`);
  };

  const updateSelectedItem = (patch: Partial<PlacedItem>) => {
    if (!selectedItemUid) return;
    setPages((prev) =>
      prev.map((pg) => ({
        ...pg,
        items: pg.items.map((it) =>
          it.uid === selectedItemUid ? { ...it, ...patch } : it
        ),
      }))
    );
  };

  const deleteSelectedItem = () => {
    if (!selectedItemUid) return;
    setPages((prev) =>
      prev.map((pg) => ({
        ...pg,
        items: pg.items.filter((it) => it.uid !== selectedItemUid),
      }))
    );
    setSelectedItemUid(null);
  };

  const openPdfModal = (file: StudioSourceFile) => {
    const totalPages = Math.max(1, file.pages || 1);
    setPdfModalFile(file);
    setSelectedPdfPages(Array.from({ length: Math.min(totalPages, 4) }, (_, i) => i + 1));
    setPdfTargetPageNum(activePage?.number ?? 1);
  };

  const togglePdfPageSelection = (pageNum: number) => {
    setSelectedPdfPages((prev) =>
      prev.includes(pageNum)
        ? prev.filter((p) => p !== pageNum)
        : [...prev, pageNum].sort((a, b) => a - b)
    );
  };

  const applySelectedPdfPages = () => {
    if (!pdfModalFile || selectedPdfPages.length === 0) return;
    let workingPages = [...pages];
    let targetPg = workingPages.find((p) => p.number === pdfTargetPageNum);

    if (!targetPg) {
      const newNum = workingPages.length + 1;
      targetPg = { id: `page_${newNum}_${makeUid()}`, number: newNum, items: [] };
      workingPages = [...workingPages, targetPg];
    }

    const targetId = targetPg.id;
    const defaultColor: 'bw' | 'color' =
      pdfModalFile.printType && /color/i.test(pdfModalFile.printType) ? 'color' : 'bw';
    const defaultSides: 'single' | 'double' =
      pdfModalFile.sides && /double|duplex|2/i.test(pdfModalFile.sides) ? 'double' : 'single';
    const defaultCopies = Math.max(1, pdfModalFile.copies || 1);

    const added: PlacedItem[] = selectedPdfPages.map((pgNum, idx) => ({
      uid: makeUid(),
      sourceId: pdfModalFile.id,
      name: pdfModalFile.name,
      pageNumber: pgNum,
      xPct: 8 + (idx % 2) * 44,
      yPct: 8 + Math.floor(idx / 2) * 42,
      scale: 0.85,
      rotation: 0,
      colorMode: defaultColor,
      copies: defaultCopies,
      sides: defaultSides,
      printed: false,
      previewUrl: previewUrls[pdfModalFile.id] || pdfModalFile.url,
    }));

    setPages(
      workingPages.map((pg) =>
        pg.id === targetId ? { ...pg, items: [...pg.items, ...added] } : pg
      )
    );
    setActivePageId(targetId);
    setPdfModalFile(null);
    showNotice(`Placed ${added.length} PDF page(s) onto Sheet ${pdfTargetPageNum}`);
  };

  const estimatedTotal = useMemo(() => {
    const mult = PAPER_CONFIG[paperSize].rateMultiplier;
    const rawTotal = pages.reduce((sum, pg) => {
      const pageSum = pg.items.reduce((itemAcc, item) => {
        const unitRate = item.colorMode === 'color' ? colorRate : bwRate;
        const sidesFactor = item.sides === 'double' ? 1.8 : 1;
        return itemAcc + unitRate * sidesFactor * Math.max(1, item.copies) * mult;
      }, 0);
      return sum + pageSum;
    }, 0);
    return Math.round(rawTotal * 100) / 100;
  }, [pages, paperSize, bwRate, colorRate]);

  const selectedItem = useMemo(() => {
    for (const pg of pages) {
      const found = pg.items.find((i) => i.uid === selectedItemUid);
      if (found) return found;
    }
    return null;
  }, [pages, selectedItemUid]);

  const inspectedFile = useMemo(
    () => files.find((f) => f.id === inspectFileId) ?? null,
    [files, inspectFileId]
  );

  const runAsyncAction = async (key: string, label: string, fn?: () => void | Promise<void>) => {
    if (!fn) return;
    try {
      setBusyAction(key);
      await fn();
      showNotice(label);
    } catch {
      showNotice(`Could not complete: ${label}`);
    } finally {
      setBusyAction(null);
    }
  };

  const sheetSpec = PAPER_CONFIG[paperSize];

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '12px',
        padding: '14px',
        borderRadius: '14px',
        border: '1px solid rgba(148, 163, 184, 0.35)',
        background: '#f8fafc',
        color: '#0f172a',
        fontFamily: 'system-ui, -apple-system, sans-serif',
      }}
    >
      {/* Top Toolbar */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          padding: '10px 14px',
          borderRadius: '10px',
          background: '#ffffff',
          border: '1px solid #e2e8f0',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
          <strong style={{ fontSize: '15px' }}>Print Studio</strong>
          {orderId && (
            <span
              style={{
                fontSize: '12px',
                padding: '2px 8px',
                borderRadius: '999px',
                background: '#eef2ff',
                color: '#3730a3',
              }}
            >
              Order #{orderId}
            </span>
          )}
          <span style={{ fontSize: '11px', color: '#475569' }}>
            B&W: ₹{bwRate} · Color: ₹{colorRate} · Unprinted: {unprintedCount}
          </span>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px' }}>
          <button type="button" onClick={undoEdit} disabled={undoStackRef.current.length === 0} title="Undo (Ctrl+Z)" style={{ padding: '6px 10px', borderRadius: '8px', border: '1px solid #dbe2ea', background: '#fff', cursor: 'pointer', fontSize: '12px' }}>↶ Undo</button>
          <button type="button" onClick={redoEdit} disabled={redoStackRef.current.length === 0} title="Redo (Ctrl+Y)" style={{ padding: '6px 10px', borderRadius: '8px', border: '1px solid #dbe2ea', background: '#fff', cursor: 'pointer', fontSize: '12px' }}>↷ Redo</button>
          <label style={{ fontSize: '12px', color: '#475569' }}>
            Paper:{' '}
            <select
              value={paperSize}
              onChange={(e) => setPaperSize(e.target.value as PaperKey)}
              style={{
                padding: '5px 8px',
                borderRadius: '8px',
                border: '1px solid rgba(148, 163, 184, 0.35)',
                background: '#fff',
              }}
            >
              {Object.entries(PAPER_CONFIG).map(([key, cfg]) => (
                <option key={key} value={key}>
                  {cfg.label}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            onClick={() => handleQuickPrint('active')}
            style={{
              padding: '6px 10px',
              borderRadius: '8px',
              border: 'none',
              background: '#0f172a',
              color: '#ffffff',
              cursor: 'pointer',
              fontSize: '12px',
              fontWeight: 600,
            }}
          >
            Quick Print Sheet
          </button>

          <button
            type="button"
            onClick={() => handleQuickPrint('unprinted')}
            style={{
              padding: '6px 10px',
              borderRadius: '8px',
              border: '1px solid #f59e0b',
              background: '#fffbeb',
              color: '#92400e',
              cursor: 'pointer',
              fontSize: '12px',
              fontWeight: 600,
            }}
          >
            Print Unprinted ({unprintedCount})
          </button>

          {onRefreshFiles && (
            <button
              type="button"
              disabled={busyAction === 'refresh'}
              onClick={() => runAsyncAction('refresh', 'Refreshed order files', onRefreshFiles)}
              style={{
                padding: '6px 10px',
                borderRadius: '8px',
                border: '1px solid rgba(148, 163, 184, 0.35)',
                background: '#fff',
                cursor: 'pointer',
                fontSize: '12px',
              }}
            >
              {busyAction === 'refresh' ? 'Refreshing...' : 'Refresh'}
            </button>
          )}

          {onRequestMoreDocs && (
            <button
              type="button"
              disabled={busyAction === 'request'}
              onClick={() => runAsyncAction('request', 'Requested more docs', onRequestMoreDocs)}
              style={{
                padding: '6px 10px',
                borderRadius: '8px',
                border: '1px solid #bfdbfe',
                background: '#eff6ff',
                color: '#1d4ed8',
                cursor: 'pointer',
                fontSize: '12px',
              }}
            >
              Request Docs
            </button>
          )}

          <button
            type="button"
            onClick={handleAddPage}
            style={{
              padding: '6px 10px',
              borderRadius: '8px',
              border: '1px solid rgba(148, 163, 184, 0.35)',
              background: '#fff',
              cursor: 'pointer',
              fontSize: '12px',
            }}
          >
            + Sheet
          </button>

          <button
            type="button"
            onClick={handleAutoFitActivePage}
            style={{
              padding: '6px 10px',
              borderRadius: '8px',
              border: '1px solid rgba(148, 163, 184, 0.35)',
              background: '#fff',
              cursor: 'pointer',
              fontSize: '12px',
            }}
          >
            Auto-Fit
          </button>

          <button
            type="button"
            onClick={() => {
              clearStudioDraft(orderId);
              setPages([{ id: 'page_1', number: 1, items: [] }]);
              setActivePageId('page_1');
              setSelectedItemUid(null);
              showNotice('Cleared studio draft');
            }}
            style={{
              padding: '6px 10px',
              borderRadius: '8px',
              border: '1px solid #fecaca',
              background: '#fef2f2',
              color: '#b91c1c',
              cursor: 'pointer',
              fontSize: '12px',
            }}
          >
            Reset
          </button>

          {onApplyTotal && (
            <button
              type="button"
              disabled={busyAction === 'apply'}
              onClick={() =>
                runAsyncAction('apply', `Applied ?${estimatedTotal} total`, () =>
                  onApplyTotal(estimatedTotal)
                )
              }
              style={{
                padding: '6px 12px',
                borderRadius: '8px',
                border: 'none',
                background: '#2563eb',
                color: '#ffffff',
                cursor: 'pointer',
                fontSize: '12px',
                fontWeight: 600,
              }}
            >
              Apply Total (?{estimatedTotal})
            </button>
          )}

          {onClose && (
            <button
              type="button"
              onClick={() => runAsyncAction('close', 'Closed studio', onClose)}
              style={{
                padding: '6px 10px',
                borderRadius: '8px',
                border: '1px solid rgba(148, 163, 184, 0.35)',
                background: '#f1f5f9',
                cursor: 'pointer',
                fontSize: '12px',
              }}
            >
              Close
            </button>
          )}
        </div>
      </div>

      {statusMessage && (
        <div
          style={{
            fontSize: '12px',
            padding: '6px 12px',
            borderRadius: '8px',
            background: '#eff6ff',
            color: '#1d4ed8',
            border: '1px solid #bfdbfe',
          }}
        >
          {statusMessage}
        </div>
      )}

      {/* 3-Column Workspace */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '265px 1fr 265px',
          gap: '12px',
          alignItems: 'start',
        }}
      >
        {/* Left: Source Files with Checkboxes & Preview */}
        <div
          style={{
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: '10px',
            padding: '10px',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ fontSize: '13px' }}>Files ({filteredFiles.length})</strong>
            {checkedSourceIds.length > 0 && (
              <button
                type="button"
                onClick={handleBatchPlaceCheckedSources}
                style={{
                  padding: '3px 8px',
                  borderRadius: '5px',
                  border: 'none',
                  background: '#2563eb',
                  color: '#fff',
                  fontSize: '11px',
                  cursor: 'pointer',
                }}
              >
                Place ({checkedSourceIds.length})
              </button>
            )}
          </div>

          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter files..."
            style={{
              width: '100%',
              boxSizing: 'border-box',
              padding: '6px 8px',
              borderRadius: '8px',
              border: '1px solid rgba(148, 163, 184, 0.35)',
              fontSize: '12px',
            }}
          />

          <div style={{ display: 'flex', gap: '4px' }}>
            {(['all', 'pdf', 'images'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setActiveTab(t)}
                style={{
                  flex: 1,
                  padding: '4px 6px',
                  borderRadius: '8px',
                  border: '1px solid rgba(148, 163, 184, 0.35)',
                  background: activeTab === t ? '#0f172a' : '#f8fafc',
                  color: activeTab === t ? '#ffffff' : '#334155',
                  fontSize: '11px',
                  cursor: 'pointer',
                  textTransform: 'uppercase',
                }}
              >
                {t}
              </button>
            ))}
          </div>

          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '6px',
              maxHeight: '480px',
              overflowY: 'auto',
            }}
          >
            {filteredFiles.length === 0 ? (
              <div style={{ fontSize: '12px', color: '#64748b', padding: '12px 4px' }}>
                No matching files.
              </div>
            ) : (
              filteredFiles.map((file) => {
                const pdf = isPdfFile(file.name);
                const img = isImageFile(file.name);
                const previewUrl = previewUrls[file.id] || file.url;
                const isChecked = checkedSourceIds.includes(file.id);

                return (
                  <div
                    key={file.id}
                    draggable
                    onDragStart={(e) => handleFileDragStart(e, file)}
                    style={{
                      padding: '8px',
                      borderRadius: '8px',
                      border: '1px solid #e2e8f0',
                      background: '#f8fafc',
                      cursor: 'grab',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '6px',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '6px' }}>
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleSourceCheck(file.id)}
                        title="Select file for batch placement"
                        style={{ marginTop: '2px', cursor: 'pointer' }}
                      />
                      <div style={{ fontSize: '12px', fontWeight: 500, wordBreak: 'break-word' }}>
                        {file.name}
                      </div>
                    </div>

                    {img && previewUrl && (
                      <img
                        src={previewUrl}
                        alt={file.name}
                        style={{
                          width: '100%',
                          height: '74px',
                          objectFit: 'cover',
                          borderRadius: '8px',
                          border: '1px solid #e2e8f0',
                        }}
                      />
                    )}

                    <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        onClick={() =>
                          activePage && addPlacedItemToPage(activePage.id, file)
                        }
                        style={{
                          padding: '3px 7px',
                          borderRadius: '5px',
                          border: '1px solid rgba(148, 163, 184, 0.35)',
                          background: '#ffffff',
                          fontSize: '11px',
                          cursor: 'pointer',
                        }}
                      >
                        + Place
                      </button>

                      {previewUrl && (
                        <button
                          type="button"
                          onClick={() => setInspectFileId(file.id)}
                          style={{
                            padding: '3px 7px',
                            borderRadius: '5px',
                            border: '1px solid rgba(148, 163, 184, 0.35)',
                            background: '#ffffff',
                            color: '#0f172a',
                            fontSize: '11px',
                            cursor: 'pointer',
                          }}
                        >
                          Preview
                        </button>
                      )}

                      {pdf && (
                        <button
                          type="button"
                          onClick={() => openPdfModal(file)}
                          style={{
                            padding: '3px 7px',
                            borderRadius: '5px',
                            border: '1px solid #93c5fd',
                            background: '#eff6ff',
                            color: '#1d4ed8',
                            fontSize: '11px',
                            cursor: 'pointer',
                          }}
                        >
                          Pages ({file.pages || 1})
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Center: Sheet Canvas */}
        <div
          style={{
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: '10px',
            padding: '12px',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
          }}
        >
          {/* Sheet Tabs & Batch Item Actions */}
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '6px',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
              {pages.map((pg) => {
                const isActive = pg.id === activePage?.id;
                return (
                  <button
                    key={pg.id}
                    type="button"
                    onClick={() => setActivePageId(pg.id)}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOverPageId(pg.id);
                    }}
                    onDragLeave={() => setDragOverPageId(null)}
                    onDrop={(e) => handlePageDrop(e, pg.id)}
                    style={{
                      padding: '5px 10px',
                      borderRadius: '8px',
                      border: isActive ? '1px solid #2563eb' : '1px solid #cbd5e1',
                      background: isActive ? '#2563eb' : '#f8fafc',
                      color: isActive ? '#ffffff' : '#0f172a',
                      fontSize: '12px',
                      cursor: 'pointer',
                    }}
                  >
                    Sheet {pg.number} ({pg.items.length})
                  </button>
                );
              })}
            </div>

            {checkedItemUids.length > 0 && (
              <div style={{ display: 'flex', gap: '5px', alignItems: 'center' }}>
                <button
                  type="button"
                  onClick={() => setPrintedForUids(checkedItemUids, false)}
                  style={{
                    padding: '4px 8px',
                    borderRadius: '5px',
                    border: '1px solid #f59e0b',
                    background: '#fffbeb',
                    color: '#92400e',
                    fontSize: '11px',
                    cursor: 'pointer',
                  }}
                >
                  Mark Unprinted ({checkedItemUids.length})
                </button>
                <button
                  type="button"
                  onClick={handleBatchDeleteCheckedItems}
                  style={{
                    padding: '4px 8px',
                    borderRadius: '5px',
                    border: '1px solid #fecaca',
                    background: '#fef2f2',
                    color: '#b91c1c',
                    fontSize: '11px',
                    cursor: 'pointer',
                  }}
                >
                  Delete ({checkedItemUids.length})
                </button>
              </div>
            )}
          </div>

          {twoPagePreview && pages.length > 1 && (
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: '6px',
                alignItems: 'center',
                padding: '6px 8px',
                borderRadius: '8px',
                background: '#f1f5f9',
                border: '1px solid rgba(148, 163, 184, 0.35)',
                fontSize: '11px',
              }}
            >
              <strong style={{ color: '#0f172a' }}>Two-Page Spread:</strong>
              {Array.from({ length: Math.ceil(pages.length / 2) }, (_, idx) => {
                const leftPg = pages[idx * 2];
                const rightPg = pages[idx * 2 + 1];
                const isPairActive =
                  (leftPg && leftPg.id === activePage?.id) ||
                  (rightPg && rightPg.id === activePage?.id);
                return (
                  <button
                    key={`spread_${idx}`}
                    type="button"
                    onClick={() => leftPg && setActivePageId(leftPg.id)}
                    style={{
                      padding: '3px 8px',
                      borderRadius: '8px',
                      border: isPairActive ? '1px solid #2563eb' : '1px solid #cbd5e1',
                      background: isPairActive ? '#2563eb' : '#ffffff',
                      color: isPairActive ? '#ffffff' : '#0f172a',
                      cursor: 'pointer',
                      fontSize: '11px',
                    }}
                  >
                    Sheet {idx + 1}: P.{leftPg?.number ?? '-'} | {rightPg ? `P.${rightPg.number}` : 'Blank'}
                  </button>
                );
              })}
            </div>
          )}

          {activePage && twoPagePreview ? (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '10px',
                alignItems: 'start',
              }}
            >
              {[activePage, pages[pages.findIndex((p) => p.id === activePage.id) + 1] ?? null].map(
                (pg, slotIdx) => (
                  <div
                    key={pg ? pg.id : `blank_${slotIdx}`}
                    onClick={() => pg && setActivePageId(pg.id)}
                    style={{
                      aspectRatio: sheetSpec.aspectRatio,
                      background: pg ? '#ffffff' : '#f8fafc',
                      border:
                        pg && pg.id === activePage.id
                          ? '2px solid #2563eb'
                          : '1px dashed #94a3b8',
                      borderRadius: '8px',
                      padding: '8px',
                      position: 'relative',
                      overflow: 'hidden',
                      cursor: pg ? 'pointer' : 'default',
                    }}
                  >
                    <div style={{ fontSize: '10px', fontWeight: 600, color: '#64748b', marginBottom: '4px' }}>
                      {pg ? `Sheet ${pg.number} (${pg.items.length} items)` : 'Blank Next Sheet'}
                    </div>
                    {pg &&
                      pg.items.map((it) => (
                        <div
                          key={it.uid}
                          style={{
                            fontSize: '10px',
                            padding: '4px 6px',
                            marginBottom: '4px',
                            borderRadius: '4px',
                            background: '#f1f5f9',
                            border: '1px solid rgba(148, 163, 184, 0.35)',
                          }}
                        >
                          <strong>{it.name}</strong> ({it.colorMode.toUpperCase()}, {it.copies}x)
                        </div>
                      ))}
                  </div>
                )
              )}
            </div>
          ) : activePage ? (
            <div
              ref={(el) => {
                canvasRefs.current[activePage.id] = el;
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOverPageId(activePage.id);
              }}
              onDragLeave={() => setDragOverPageId(null)}
              onDrop={(e) => handlePageDrop(e, activePage.id)}
              style={{
                position: 'relative',
                width: '100%',
                maxWidth: '460px',
                margin: '0 auto',
                aspectRatio: sheetSpec.aspectRatio,
                background: '#ffffff',
                border:
                  dragOverPageId === activePage.id
                    ? '2px dashed #2563eb'
                    : '1px solid #94a3b8',
                borderRadius: '8px',
                boxShadow: '0 4px 16px rgba(15, 23, 42, 0.08)',
                overflow: 'hidden',
              }}
            >
              {activePage.items.length === 0 && (
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '20px',
                    textAlign: 'center',
                    fontSize: '13px',
                    color: '#94a3b8',
                    pointerEvents: 'none',
                  }}
                >
                  Drag files here or click &ldquo;+ Place&rdquo;
                </div>
              )}

              {activePage.items.map((item) => {
                const isSelected = item.uid === selectedItemUid;
                const isChecked = checkedItemUids.includes(item.uid);

                return (
                  <div
                    key={item.uid}
                    draggable
                    onDragStart={(e) =>
                      handleExistingItemDragStart(e, item.uid, activePage.id)
                    }
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedItemUid(item.uid);
                    }}
                    style={{
                      position: 'absolute',
                      left: `${item.xPct}%`,
                      top: `${item.yPct}%`,
                      width: `${29 * item.scale}%`,
                      minHeight: '62px',
                      padding: '6px',
                      borderRadius: '8px',
                      border: isSelected ? '2px solid #2563eb' : '1px solid #64748b',
                      background:
                        item.colorMode === 'color' ? '#fef9c3' : '#f1f5f9',
                      transform: `rotate(${item.rotation}deg)`,
                      transformOrigin: 'center center',
                      cursor: 'move',
                      fontSize: '11px',
                      boxSizing: 'border-box',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        marginBottom: '3px',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onClick={(e) => e.stopPropagation()}
                        onChange={() => toggleItemCheck(item.uid)}
                        title="Select item"
                        style={{ cursor: 'pointer' }}
                      />
                      <span
                        style={{
                          fontSize: '10px',
                          padding: '1px 5px',
                          borderRadius: '4px',
                          background: item.printed ? '#dcfce7' : '#fef3c7',
                          color: item.printed ? '#166534' : '#92400e',
                        }}
                      >
                        {item.printed ? 'Printed' : 'Unprinted'}
                      </span>
                    </div>

                    {item.previewUrl && isImageFile(item.name) && (
                      <img
                        src={item.previewUrl}
                        alt={item.name}
                        style={{
                          width: '100%',
                          height: '38px',
                          objectFit: 'cover',
                          borderRadius: '4px',
                          marginBottom: '4px',
                        }}
                      />
                    )}
                    <div style={{ fontWeight: 600, wordBreak: 'break-word' }}>
                      {item.name}
                    </div>
                    <div style={{ color: '#475569', marginTop: '2px' }}>
                      {item.pageNumber ? `P.${item.pageNumber} ? ` : ''}
                      {item.colorMode.toUpperCase()} ? {item.copies}x ?{' '}
                      {item.sides === 'double' ? '2-Sided' : '1-Sided'}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : null}
        </div>

        {/* Right: Editing Tools & Properties */}
        <div
          style={{
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: '10px',
            padding: '10px',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
          }}
        >
          <div style={{ fontWeight: 600, fontSize: '13px' }}>Editing Tools</div>

          {selectedItem ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '12px' }}>
              <div style={{ fontWeight: 500, wordBreak: 'break-word' }}>
                {selectedItem.name}
              </div>

              <div style={{ display: 'flex', gap: '6px' }}>
                <button
                  type="button"
                  onClick={() =>
                    updateSelectedItem({ printed: !selectedItem.printed })
                  }
                  style={{
                    flex: 1,
                    padding: '5px',
                    borderRadius: '8px',
                    border: '1px solid rgba(148, 163, 184, 0.35)',
                    background: selectedItem.printed ? '#dcfce7' : '#fef3c7',
                    color: selectedItem.printed ? '#166534' : '#92400e',
                    cursor: 'pointer',
                    fontSize: '11px',
                    fontWeight: 600,
                  }}
                >
                  {selectedItem.printed ? 'Printed (Click Unprint)' : 'Unprinted (Click Print)'}
                </button>
              </div>

              <label>
                Copies:{' '}
                <input
                  type="number"
                  min={1}
                  max={999}
                  value={selectedItem.copies}
                  onChange={(e) =>
                    updateSelectedItem({
                      copies: Math.max(1, parseInt(e.target.value, 10) || 1),
                    })
                  }
                  style={{
                    width: '68px',
                    padding: '4px 6px',
                    borderRadius: '8px',
                    border: '1px solid rgba(148, 163, 184, 0.35)',
                  }}
                />
              </label>

              <div style={{ display: 'flex', gap: '6px' }}>
                {(['single', 'double'] as const).map((side) => (
                  <button
                    key={side}
                    type="button"
                    onClick={() => updateSelectedItem({ sides: side })}
                    style={{
                      flex: 1,
                      padding: '5px',
                      borderRadius: '8px',
                      border: '1px solid rgba(148, 163, 184, 0.35)',
                      background: selectedItem.sides === side ? '#0f172a' : '#fff',
                      color: selectedItem.sides === side ? '#fff' : '#0f172a',
                      cursor: 'pointer',
                      fontSize: '11px',
                    }}
                  >
                    {side === 'double' ? '2-Sided' : '1-Sided'}
                  </button>
                ))}
              </div>

              <div style={{ display: 'flex', gap: '6px' }}>
                {(['bw', 'color'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => updateSelectedItem({ colorMode: mode })}
                    style={{
                      flex: 1,
                      padding: '5px',
                      borderRadius: '8px',
                      border: '1px solid rgba(148, 163, 184, 0.35)',
                      background: selectedItem.colorMode === mode ? '#0f172a' : '#fff',
                      color: selectedItem.colorMode === mode ? '#fff' : '#0f172a',
                      cursor: 'pointer',
                      textTransform: 'uppercase',
                      fontSize: '11px',
                    }}
                  >
                    {mode}
                  </button>
                ))}
              </div>

              <div style={{ display: 'flex', gap: '6px' }}>
                <button
                  type="button"
                  onClick={() =>
                    updateSelectedItem({ rotation: selectedItem.rotation - 90 })
                  }
                  style={{
                    flex: 1,
                    padding: '5px',
                    borderRadius: '8px',
                    border: '1px solid rgba(148, 163, 184, 0.35)',
                    background: '#f8fafc',
                    cursor: 'pointer',
                    fontSize: '11px',
                  }}
                >
                  ? -90?
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateSelectedItem({ rotation: selectedItem.rotation + 90 })
                  }
                  style={{
                    flex: 1,
                    padding: '5px',
                    borderRadius: '8px',
                    border: '1px solid rgba(148, 163, 184, 0.35)',
                    background: '#f8fafc',
                    cursor: 'pointer',
                    fontSize: '11px',
                  }}
                >
                  ? +90?
                </button>
              </div>

              <label>
                Scale: {Math.round(selectedItem.scale * 100)}%
                <input
                  type="range"
                  min={0.35}
                  max={1.5}
                  step={0.05}
                  value={selectedItem.scale}
                  onChange={(e) =>
                    updateSelectedItem({ scale: parseFloat(e.target.value) })
                  }
                  style={{ width: '100%' }}
                />
              </label>

              <label>
                Rotation: {selectedItem.rotation}?
                <input
                  type="range"
                  min={-180}
                  max={180}
                  step={15}
                  value={selectedItem.rotation}
                  onChange={(e) =>
                    updateSelectedItem({ rotation: parseInt(e.target.value, 10) })
                  }
                  style={{ width: '100%' }}
                />
              </label>

              <button
                type="button"
                onClick={deleteSelectedItem}
                style={{
                  padding: '6px',
                  borderRadius: '8px',
                  border: '1px solid #fecaca',
                  background: '#fef2f2',
                  color: '#b91c1c',
                  cursor: 'pointer',
                  fontSize: '12px',
                }}
              >
                Remove Item
              </button>
            </div>
          ) : (
            <div style={{ fontSize: '12px', color: '#64748b' }}>
              Select an item on a sheet to adjust print status, copies, sides, color, scale, or rotation.
            </div>
          )}

          <div
            style={{
              paddingTop: '8px',
              borderTop: '1px solid #e2e8f0',
              display: 'flex',
              flexDirection: 'column',
              gap: '6px',
            }}
          >
            <button
              type="button"
              onClick={handleDuplicateActivePage}
              style={{
                padding: '6px 8px',
                borderRadius: '8px',
                border: '1px solid rgba(148, 163, 184, 0.35)',
                background: '#f8fafc',
                cursor: 'pointer',
                fontSize: '12px',
              }}
            >
              Duplicate Sheet
            </button>
          </div>
        </div>
      </div>

      {/* macOS-Style Top Floating File Preview */}
      {inspectedFile && (
        <div
          style={{
            position: 'fixed',
            top: '14px',
            left: '50%',
            transform: 'translateX(-50%)',
            width: 'min(640px, calc(100vw - 28px))',
            background: 'rgba(255, 255, 255, 0.94)',
            backdropFilter: 'blur(12px)',
            borderRadius: '12px',
            border: '1px solid rgba(148, 163, 184, 0.35)',
            boxShadow: '0 18px 40px rgba(15, 23, 42, 0.22)',
            zIndex: 70,
            overflow: 'hidden',
          }}
        >
          {/* macOS Window Titlebar */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '8px 12px',
              background: '#f1f5f9',
              borderBottom: '1px solid #e2e8f0',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <button
                type="button"
                aria-label="Close preview"
                onClick={() => setInspectFileId(null)}
                style={{
                  width: '12px',
                  height: '12px',
                  borderRadius: '999px',
                  border: 'none',
                  background: '#ff5f56',
                  cursor: 'pointer',
                  padding: 0,
                }}
              />
              <span
                style={{
                  width: '12px',
                  height: '12px',
                  borderRadius: '999px',
                  background: '#ffbd2e',
                  display: 'inline-block',
                }}
              />
              <span
                style={{
                  width: '12px',
                  height: '12px',
                  borderRadius: '999px',
                  background: '#27c93f',
                  display: 'inline-block',
                }}
              />
              <strong style={{ marginLeft: '6px', fontSize: '12.5px', color: '#0f172a' }}>
                {inspectedFile.name}
              </strong>
            </div>

            <button
              type="button"
              onClick={() => setInspectFileId(null)}
              style={{
                padding: '2px 8px',
                borderRadius: '8px',
                border: '1px solid rgba(148, 163, 184, 0.35)',
                background: '#ffffff',
                fontSize: '11px',
                cursor: 'pointer',
              }}
            >
              Done
            </button>
          </div>

          <div style={{ padding: '10px 12px' }}>
            {isImageFile(inspectedFile.name) && (previewUrls[inspectedFile.id] || inspectedFile.url) ? (
              <img
                src={previewUrls[inspectedFile.id] || inspectedFile.url}
                alt={inspectedFile.name}
                style={{
                  maxHeight: '260px',
                  width: '100%',
                  objectFit: 'contain',
                  borderRadius: '8px',
                  background: '#f8fafc',
                }}
              />
            ) : isPdfFile(inspectedFile.name) && (previewUrls[inspectedFile.id] || inspectedFile.url) ? (
              <iframe
                src={previewUrls[inspectedFile.id] || inspectedFile.url}
                title={inspectedFile.name}
                style={{
                  width: '100%',
                  height: '260px',
                  border: '1px solid #e2e8f0',
                  borderRadius: '8px',
                }}
              />
            ) : (
              <div style={{ fontSize: '12px', color: '#475569', padding: '10px 4px' }}>
                No inline preview available for this file type.
              </div>
            )}
          </div>
        </div>
      )}

      {/* PDF Page Selector Modal */}
      {pdfModalFile && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.45)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 50,
            padding: '16px',
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: '420px',
              background: '#ffffff',
              borderRadius: '12px',
              padding: '16px',
              boxShadow: '0 20px 40px rgba(0, 0, 0, 0.2)',
              display: 'flex',
              flexDirection: 'column',
              gap: '12px',
            }}
          >
            <div style={{ fontWeight: 600, fontSize: '14px' }}>
              Select Pages ? {pdfModalFile.name}
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(4, 1fr)',
                gap: '6px',
                maxHeight: '220px',
                overflowY: 'auto',
              }}
            >
              {Array.from(
                { length: Math.max(1, pdfModalFile.pages || 1) },
                (_, idx) => idx + 1
              ).map((pgNum) => {
                const picked = selectedPdfPages.includes(pgNum);
                return (
                  <button
                    key={pgNum}
                    type="button"
                    onClick={() => togglePdfPageSelection(pgNum)}
                    style={{
                      padding: '8px 6px',
                      borderRadius: '8px',
                      border: picked ? '1px solid #2563eb' : '1px solid #cbd5e1',
                      background: picked ? '#eff6ff' : '#ffffff',
                      color: picked ? '#1d4ed8' : '#0f172a',
                      fontSize: '12px',
                      cursor: 'pointer',
                    }}
                  >
                    P. {pgNum}
                  </button>
                );
              })}
            </div>

            <label style={{ fontSize: '12px' }}>
              Target Sheet Number:{' '}
              <input
                type="number"
                min={1}
                value={pdfTargetPageNum}
                onChange={(e) =>
                  setPdfTargetPageNum(Math.max(1, parseInt(e.target.value, 10) || 1))
                }
                style={{
                  width: '70px',
                  padding: '4px 6px',
                  borderRadius: '8px',
                  border: '1px solid rgba(148, 163, 184, 0.35)',
                }}
              />
            </label>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button
                type="button"
                onClick={() => setPdfModalFile(null)}
                style={{
                  padding: '6px 12px',
                  borderRadius: '8px',
                  border: '1px solid rgba(148, 163, 184, 0.35)',
                  background: '#f8fafc',
                  cursor: 'pointer',
                  fontSize: '12px',
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={applySelectedPdfPages}
                disabled={selectedPdfPages.length === 0}
                style={{
                  padding: '6px 12px',
                  borderRadius: '8px',
                  border: 'none',
                  background: '#2563eb',
                  color: '#ffffff',
                  cursor: 'pointer',
                  fontSize: '12px',
                  fontWeight: 600,
                }}
              >
                Place {selectedPdfPages.length} Page(s)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default PrintStudio;




