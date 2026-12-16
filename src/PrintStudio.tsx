import { Undo2, Move, Scissors, SquareDashedBottom, PenTool, CheckSquare, LayoutGrid, Trash2, ArrowUpToLine, ArrowDownToLine } from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import Konva from 'konva';
import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { SupabaseClient } from '@supabase/supabase-js';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

export interface StudioSourceFile {
  id: string;
  name: string;
  filePath?: string;
  url?: string;
  mimeType?: string;
  printType?: 'bw' | 'color' | string;
  sides?: 'single' | 'double' | string;
  copies?: number;
  pages?: number;
}

export type CutoutShape = 'none' | 'circle' | 'star' | 'freehand';

export interface StudioHole {
  type: 'rect' | 'poly';
  // Normalized 0..1 coordinates inside the uncropped source image
  nx?: number;
  ny?: number;
  nw?: number;
  nh?: number;
  nPoints?: number[];
}

export interface StudioPageItem {
  uid: string;
  mediaIndex: number;
  isMultiPagePdf: boolean;
  pdfDocIndex?: number;
  sourceId: string;
  fileName: string;
  pageNumber: number;
  totalSourcePages: number;
  dataUrl: string;
  originalDataUrl: string;
  width: number;
  height: number;
  pageId: string;
  printType: 'bw' | 'color';
  sides: 'single' | 'double';
  copies: number;
  skipPrint?: boolean;
  brightness?: number; // -0.5 to 0.5
  contrast?: number;   // -40 to 40
  holes?: StudioHole[];
  x: number;
  y: number;
  scale: number;
  rotation: number;
  cropTop: number;
  cropBottom: number;
  cropLeft: number;
  cropRight: number;
  cutoutShape: CutoutShape;
  shapeScale: number;
  freehandPoints?: number[];
}

export interface StudioPage {
  id: string;
  number: number;
  kind: 'image' | 'pdf';
  skipPrint?: boolean;
}

interface PrintStudioProps {
  supabase: SupabaseClient;
  orderId?: string;
  files: StudioSourceFile[];
  bwRate?: number;
  colorRate?: number;
  onApplyTotal?: (calculatedTotal: number) => void;
  onRequestMoreDocs?: () => Promise<void> | void;
  onRefreshFiles?: () => Promise<void> | void;
  onClose?: () => void;
}

type ToolMode = 'edit' | 'line-cut' | 'box-cut' | 'freehand-cut';
type PaperKey = 'A4' | 'Legal' | 'Letter' | '4x6';

interface PendingCut {
  x: number;
  y: number;
  width: number;
  height: number;
  dataUrl: string;
  sourceItem: StudioPageItem;
  hole: StudioHole;
}

interface Snapshot {
  pages: StudioPage[];
  items: StudioPageItem[];
}

const PAPER_SIZES: Record<PaperKey, { width: number; height: number; label: string }> = {
  A4: { width: 595, height: 842, label: 'A4' },
  Legal: { width: 612, height: 1008, label: 'Legal' },
  Letter: { width: 612, height: 792, label: 'Letter' },
  '4x6': { width: 420, height: 600, label: '4×6 Photo' },
};

export function hasStudioDraft(orderId?: string): boolean {
  if (!orderId) return false;
  try {
    return Boolean(localStorage.getItem(`printqr_studio_draft_${orderId}`));
  } catch {
    return false;
  }
}

export function clearStudioDraft(orderId?: string) {
  if (!orderId) return;
  try {
    localStorage.removeItem(`printqr_studio_draft_${orderId}`);
  } catch {}
}

function renderSheetToCanvas(
  sheetItems: StudioPageItem[],
  paper: { width: number; height: number }
): Promise<string> {
  return new Promise((resolve) => {
    const canvas = document.createElement('canvas');
    canvas.width = paper.width * 2;
    canvas.height = paper.height * 2;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      resolve('');
      return;
    }

    ctx.scale(2, 2);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, paper.width, paper.height);

    const printableItems = sheetItems.filter((it) => !it.skipPrint);
    let pending = printableItems.length;
    if (pending === 0) {
      resolve(canvas.toDataURL('image/png'));
      return;
    }

    const finishOne = () => {
      pending -= 1;
      if (pending <= 0) {
        resolve(canvas.toDataURL('image/png'));
      }
    };

    printableItems.forEach((it) => {
      const img = new Image();
      img.onload = () => {
        const sx = it.width * it.cropLeft;
        const sy = it.height * it.cropTop;
        const sw = Math.max(20, it.width * (1 - it.cropLeft - it.cropRight));
        const sh = Math.max(20, it.height * (1 - it.cropTop - it.cropBottom));
        const drawW = sw * it.scale;
        const drawH = sh * it.scale;

        ctx.save();
        const cx = it.x + drawW / 2;
        const cy = it.y + drawH / 2;
        ctx.translate(cx, cy);
        ctx.rotate((it.rotation * Math.PI) / 180);

        if (it.cutoutShape === 'circle') {
          const r = (Math.min(drawW, drawH) / 2) * it.shapeScale;
          ctx.beginPath();
          ctx.arc(0, 0, Math.max(12, r), 0, Math.PI * 2);
          ctx.clip();
        } else if (it.cutoutShape === 'star') {
          const outerR = (Math.min(drawW, drawH) / 2) * it.shapeScale;
          const innerR = outerR * 0.45;
          ctx.beginPath();
          for (let i = 0; i < 10; i++) {
            const rad = i % 2 === 0 ? outerR : innerR;
            const angle = (i * Math.PI) / 5 - Math.PI / 2;
            const px = Math.cos(angle) * rad;
            const py = Math.sin(angle) * rad;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.clip();
        }

        const bPct = Math.round(100 + (it.brightness ?? 0) * 100);
        const cPct = Math.round(100 + (it.contrast ?? 0) * 1.5);
        const filters: string[] = [];
        if (it.printType === 'bw') filters.push('grayscale(100%)');
        if (bPct !== 100) filters.push(`brightness(${bPct}%)`);
        if (cPct !== 100) filters.push(`contrast(${cPct}%)`);
        if (filters.length > 0) ctx.filter = filters.join(' ');

        ctx.drawImage(img, sx, sy, sw, sh, -drawW / 2, -drawH / 2, drawW, drawH);

        // Punch out any scissors cutout holes in the original sheet
        if (it.holes && it.holes.length > 0) {
          ctx.filter = 'none';
          ctx.fillStyle = '#ffffff';
          for (const h of it.holes) {
            if (h.type === 'rect' && h.nx !== undefined && h.ny !== undefined && h.nw !== undefined && h.nh !== undefined) {
              const hx = ((h.nx - it.cropLeft) / Math.max(0.05, 1 - it.cropLeft - it.cropRight)) * drawW - drawW / 2;
              const hy = ((h.ny - it.cropTop) / Math.max(0.05, 1 - it.cropTop - it.cropBottom)) * drawH - drawH / 2;
              const hw = (h.nw / Math.max(0.05, 1 - it.cropLeft - it.cropRight)) * drawW;
              const hh = (h.nh / Math.max(0.05, 1 - it.cropTop - it.cropBottom)) * drawH;
              ctx.fillRect(hx, hy, hw, hh);
            } else if (h.type === 'poly' && h.nPoints && h.nPoints.length >= 6) {
              ctx.beginPath();
              for (let i = 0; i < h.nPoints.length; i += 2) {
                const px = ((h.nPoints[i] - it.cropLeft) / Math.max(0.05, 1 - it.cropLeft - it.cropRight)) * drawW - drawW / 2;
                const py = ((h.nPoints[i + 1] - it.cropTop) / Math.max(0.05, 1 - it.cropTop - it.cropBottom)) * drawH - drawH / 2;
                if (i === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
              }
              ctx.closePath();
              ctx.fill();
            }
          }
        }

        ctx.restore();
        finishOne();
      };
      img.onerror = finishOne;
      img.src = it.dataUrl;
    });
  });
}

function extractSubRegionDataUrl(
  item: StudioPageItem,
  rectX: number,
  rectY: number,
  rectW: number,
  rectH: number,
  polyCanvasPoints?: number[]
): Promise<{ dataUrl: string; width: number; height: number; hole: StudioHole } | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const sx = item.width * item.cropLeft;
      const sy = item.height * item.cropTop;
      const sw = Math.max(20, item.width * (1 - item.cropLeft - item.cropRight));
      const sh = Math.max(20, item.height * (1 - item.cropTop - item.cropBottom));
      const drawW = sw * item.scale;
      const drawH = sh * item.scale;

      const relX = Math.max(0, Math.min(0.98, (rectX - item.x) / Math.max(1, drawW)));
      const relY = Math.max(0, Math.min(0.98, (rectY - item.y) / Math.max(1, drawH)));
      const relW = Math.max(0.02, Math.min(1 - relX, rectW / Math.max(1, drawW)));
      const relH = Math.max(0.02, Math.min(1 - relY, rectH / Math.max(1, drawH)));

      const outW = Math.max(24, Math.round(sw * relW));
      const outH = Math.max(24, Math.round(sh * relH));

      const c = document.createElement('canvas');
      c.width = outW;
      c.height = outH;
      const ctx = c.getContext('2d');
      if (!ctx) {
        resolve(null);
        return;
      }

      if (polyCanvasPoints && polyCanvasPoints.length >= 6) {
        ctx.save();
        ctx.beginPath();
        for (let i = 0; i < polyCanvasPoints.length; i += 2) {
          const itemNormX = (polyCanvasPoints[i] - item.x) / Math.max(1, drawW);
          const itemNormY = (polyCanvasPoints[i + 1] - item.y) / Math.max(1, drawH);
          const lx = ((itemNormX - relX) / Math.max(0.001, relW)) * outW;
          const ly = ((itemNormY - relY) / Math.max(0.001, relH)) * outH;
          if (i === 0) ctx.moveTo(lx, ly);
          else ctx.lineTo(lx, ly);
        }
        ctx.closePath();
        ctx.clip();
      }

      ctx.drawImage(
        img,
        sx + sw * relX,
        sy + sh * relY,
        sw * relW,
        sh * relH,
        0,
        0,
        outW,
        outH
      );

      if (polyCanvasPoints && polyCanvasPoints.length >= 6) {
        ctx.restore();
        const normPoly: number[] = [];
        for (let i = 0; i < polyCanvasPoints.length; i += 2) {
          const nx = item.cropLeft + ((polyCanvasPoints[i] - item.x) / Math.max(1, drawW)) * (1 - item.cropLeft - item.cropRight);
          const ny = item.cropTop + ((polyCanvasPoints[i + 1] - item.y) / Math.max(1, drawH)) * (1 - item.cropTop - item.cropBottom);
          normPoly.push(Math.max(0, Math.min(1, nx)), Math.max(0, Math.min(1, ny)));
        }
        resolve({
          dataUrl: c.toDataURL('image/png'),
          width: outW,
          height: outH,
          hole: { type: 'poly', nPoints: normPoly },
        });
        return;
      }

      resolve({
        dataUrl: c.toDataURL('image/png'),
        width: outW,
        height: outH,
        hole: {
          type: 'rect',
          nx: item.cropLeft + relX * (1 - item.cropLeft - item.cropRight),
          ny: item.cropTop + relY * (1 - item.cropTop - item.cropBottom),
          nw: relW * (1 - item.cropLeft - item.cropRight),
          nh: relH * (1 - item.cropTop - item.cropBottom),
        },
      });
    };
    img.onerror = () => resolve(null);
    img.src = item.dataUrl;
  });
}

export const PrintStudio: React.FC<PrintStudioProps> = ({
  supabase,
  orderId,
  files,
  bwRate = 2,
  colorRate = 10,
  onApplyTotal,
  onRequestMoreDocs,
  onRefreshFiles,
  onClose,
}) => {
  const draftStorageKey = orderId ? `printqr_studio_draft_${orderId}` : '';

  const [pdfItems, setPdfItems] = useState<StudioPageItem[]>([]);
  const [otherItems, setOtherItems] = useState<StudioPageItem[]>([]);
  const [pages, setPages] = useState<StudioPage[]>([{ id: 'img-page-1', number: 1, kind: 'image' }]);
  const [items, setItems] = useState<StudioPageItem[]>([]);
  const [selectedPageIds, setSelectedPageIds] = useState<string[]>(['img-page-1']);
  const [activePageId, setActivePageId] = useState<string>('img-page-1');
  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [selectedUids, setSelectedUids] = useState<string[]>([]);
  const [multiSelectMode, setMultiSelectMode] = useState<boolean>(false);
  const [undoStack, setUndoStack] = useState<Snapshot[]>([]);
  const [draftRestored, setDraftRestored] = useState<boolean>(false);
  const [requestingDocs, setRequestingDocs] = useState<boolean>(false);
  const [requestDocsSent, setRequestDocsSent] = useState<boolean>(false);
  const [refreshingFiles, setRefreshingFiles] = useState<boolean>(false);

  const [binTab, setBinTab] = useState<'image' | 'pdf'>('image');
  const [pdfModalOpen, setPdfModalOpen] = useState<boolean>(false);
  const [selectedPdfDocIdx, setSelectedPdfDocIdx] = useState<number | 'all'>('all');
  const [hoveredDockPage, setHoveredDockPage] = useState<{
    page: StudioPage;
    topPx: number;
  } | null>(null);
  const [pinnedDockPageId, setPinnedDockPageId] = useState<string | null>(null);
  const [draggedPageId, setDraggedPageId] = useState<string | null>(null);
  const [draggedCanvasUid, setDraggedCanvasUid] = useState<string | null>(null);

  const [paperSize, setPaperSize] = useState<PaperKey>('A4');
  const [toolMode, setToolMode] = useState<ToolMode>('edit');
  const [zoom, setZoom] = useState<number>(0.54);
  const [bwPrice, setBwPrice] = useState<number>(bwRate);
  const [colorPrice, setColorPrice] = useState<number>(colorRate);
  const [loadingMsg, setLoadingMsg] = useState<string>('Loading media...');
  const [preparingPrint, setPreparingPrint] = useState<boolean>(false);
  const [pendingCut, setPendingCut] = useState<PendingCut | null>(null);
  const [draggedMediaUid, setDraggedMediaUid] = useState<string | null>(null);
  const [saveToast, setSaveToast] = useState<string>('');
  const [ribbonTab, setRibbonTab] = useState<'Home' | 'Insert' | 'Page Design' | 'Picture' | 'View'>('Home');
  const [landscapeMode, setLandscapeMode] = useState<boolean>(false);
  const [showGridOverlay, setShowGridOverlay] = useState<boolean>(false);
  const [showMarginGuides, setShowMarginGuides] = useState<boolean>(true);
  const [labelTextInput, setLabelTextInput] = useState<string>('VERIFIED');

  const stageHostRef = useRef<HTMLDivElement | null>(null);
  const drawStartRef = useRef<{ x: number; y: number } | null>(null);
  const freehandRef = useRef<number[]>([]);
  const loadedSourceIdsRef = useRef<Set<string>>(new Set());
  const [draftBox, setDraftBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [draftLine, setDraftLine] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const [draftPoly, setDraftPoly] = useState<number[]>([]);

  const activePaper = PAPER_SIZES[paperSize];

  function pushUndo() {
    setUndoStack((prev) => [...prev.slice(-24), { pages, items }]);
  }

  function handleSaveEdits(label = 'Saved all edited pages') {
    if (draftStorageKey) {
      try {
        localStorage.setItem(
          draftStorageKey,
          JSON.stringify({
            pages,
            items,
            activePageId,
            binTab,
            paperSize,
            bwPrice,
            colorPrice,
            savedAt: Date.now(),
          })
        );
      } catch {}
    }
    setSaveToast(label);
    window.setTimeout(() => setSaveToast(''), 2500);
  }

  function handleUndo() {
    setPendingCut(null);
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setPages(last.pages);
      setItems(last.items);
      if (last.pages[0]) {
        setActivePageId((curr) => (last.pages.some((p) => p.id === curr) ? curr : last.pages[0].id));
      }
      return prev.slice(0, -1);
    });
  }

  useEffect(() => {
    if (!draftStorageKey || loadingMsg || items.length === 0) return;
    try {
      localStorage.setItem(
        draftStorageKey,
        JSON.stringify({
          pages,
          items,
          activePageId,
          binTab,
          paperSize,
          bwPrice,
          colorPrice,
          savedAt: Date.now(),
        })
      );
    } catch {}
  }, [draftStorageKey, loadingMsg, pages, items, activePageId, binTab, paperSize, bwPrice, colorPrice]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleUndo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  useEffect(() => {
    let cancelled = false;

    async function resolveFileBlob(file: StudioSourceFile): Promise<Blob | null> {
      if (file.filePath) {
        const { data, error } = await supabase.storage
          .from('print-files')
          .createSignedUrl(file.filePath, 300);
        if (!error && data?.signedUrl) {
          const r = await fetch(data.signedUrl);
          if (r.ok) return await r.blob();
        }
      }
      if (file.url) {
        const r = await fetch(file.url);
        if (r.ok) return await r.blob();
      }
      return null;
    }

    async function loadAllFiles() {
      const isIncrementalRefresh = loadedSourceIdsRef.current.size > 0;
      if (!isIncrementalRefresh) setLoadingMsg('Loading order files...');

      const extractedMultiPdfs: StudioPageItem[] = [];
      const extractedSingleFiles: StudioPageItem[] = [];
      let mediaCounter = pdfItems.length + otherItems.length + 1;
      let pdfDocCounter = Math.max(0, ...pdfItems.map((x) => x.pdfDocIndex || 0));

      for (let fIdx = 0; fIdx < files.length; fIdx++) {
        const file = files[fIdx];
        if (isIncrementalRefresh && loadedSourceIdsRef.current.has(file.id)) continue;

        const defaultPrint: 'bw' | 'color' = file.printType === 'bw' ? 'bw' : 'color';
        const defaultSides: 'single' | 'double' = file.sides === 'double' ? 'double' : 'single';
        const defaultCopies = Math.max(1, file.copies ?? 1);

        try {
          const blob = await resolveFileBlob(file);
          if (!blob) continue;
          loadedSourceIdsRef.current.add(file.id);

          const isPdf =
            blob.type.includes('pdf') ||
            file.name.toLowerCase().endsWith('.pdf') ||
            (file.mimeType || '').toLowerCase().includes('pdf');

          if (isPdf) {
            const arrayBuffer = await blob.arrayBuffer();
            const pdfDoc = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
            const numPages = pdfDoc.numPages;

            if (numPages > 1) {
              pdfDocCounter += 1;
              const currentPdfIndex = pdfDocCounter;

              for (let p = 1; p <= numPages; p++) {
                if (cancelled) return;
                const page = await pdfDoc.getPage(p);
                const viewport = page.getViewport({ scale: 1.5 });
                const canvas = document.createElement('canvas');
                canvas.width = Math.round(viewport.width);
                canvas.height = Math.round(viewport.height);
                const ctx = canvas.getContext('2d');
                if (ctx) {
                  await page.render({ canvas, canvasContext: ctx, viewport }).promise;
                }

                const fitScale = Math.min(
                  (PAPER_SIZES.A4.width - 24) / Math.max(1, canvas.width),
                  (PAPER_SIZES.A4.height - 24) / Math.max(1, canvas.height)
                );
                const dataUrl = canvas.toDataURL('image/png');

                extractedMultiPdfs.push({
                  uid: `${file.id}-p${p}-${fIdx}`,
                  mediaIndex: mediaCounter++,
                  isMultiPagePdf: true,
                  pdfDocIndex: currentPdfIndex,
                  sourceId: file.id,
                  fileName: file.name,
                  pageNumber: p,
                  totalSourcePages: numPages,
                  dataUrl,
                  originalDataUrl: dataUrl,
                  width: canvas.width,
                  height: canvas.height,
                  pageId: '',
                  printType: defaultPrint,
                  sides: defaultSides,
                  copies: defaultCopies,
                  x: Math.round((PAPER_SIZES.A4.width - canvas.width * fitScale) / 2),
                  y: Math.round((PAPER_SIZES.A4.height - canvas.height * fitScale) / 2),
                  scale: Number(fitScale.toFixed(3)),
                  rotation: 0,
                  cropTop: 0,
                  cropBottom: 0,
                  cropLeft: 0,
                  cropRight: 0,
                  cutoutShape: 'none',
                  shapeScale: 0.85,
                });
              }
            } else {
              const page = await pdfDoc.getPage(1);
              const viewport = page.getViewport({ scale: 1.5 });
              const canvas = document.createElement('canvas');
              canvas.width = Math.round(viewport.width);
              canvas.height = Math.round(viewport.height);
              const ctx = canvas.getContext('2d');
              if (ctx) {
                await page.render({ canvas, canvasContext: ctx, viewport }).promise;
              }
              const fitScale = Math.min(
                (PAPER_SIZES.A4.width - 24) / Math.max(1, canvas.width),
                (PAPER_SIZES.A4.height - 24) / Math.max(1, canvas.height)
              );
              const dataUrl = canvas.toDataURL('image/png');

              extractedSingleFiles.push({
                uid: `${file.id}-singlepdf-${fIdx}`,
                mediaIndex: mediaCounter++,
                isMultiPagePdf: false,
                sourceId: file.id,
                fileName: file.name,
                pageNumber: 1,
                totalSourcePages: 1,
                dataUrl,
                originalDataUrl: dataUrl,
                width: canvas.width,
                height: canvas.height,
                pageId: '',
                printType: defaultPrint,
                sides: defaultSides,
                copies: defaultCopies,
                x: Math.round((PAPER_SIZES.A4.width - canvas.width * fitScale) / 2),
                y: Math.round((PAPER_SIZES.A4.height - canvas.height * fitScale) / 2),
                scale: Number(fitScale.toFixed(3)),
                rotation: 0,
                cropTop: 0,
                cropBottom: 0,
                cropLeft: 0,
                cropRight: 0,
                cutoutShape: 'none',
                shapeScale: 0.85,
              });
            }
          } else {
            const objectUrl = URL.createObjectURL(blob);
            const img = await new Promise<HTMLImageElement>((resolve, reject) => {
              const im = new Image();
              im.crossOrigin = 'anonymous';
              im.onload = () => resolve(im);
              im.onerror = reject;
              im.src = objectUrl;
            });

            const canvas = document.createElement('canvas');
            canvas.width = img.naturalWidth || 800;
            canvas.height = img.naturalHeight || 1000;
            const ctx = canvas.getContext('2d');
            if (ctx) ctx.drawImage(img, 0, 0);
            URL.revokeObjectURL(objectUrl);

            const fitScale = Math.min(
              (PAPER_SIZES.A4.width - 24) / Math.max(1, canvas.width),
              (PAPER_SIZES.A4.height - 24) / Math.max(1, canvas.height)
            );
            const dataUrl = canvas.toDataURL('image/png');

            extractedSingleFiles.push({
              uid: `${file.id}-img-${fIdx}`,
              mediaIndex: mediaCounter++,
              isMultiPagePdf: false,
              sourceId: file.id,
              fileName: file.name,
              pageNumber: 1,
              totalSourcePages: 1,
              dataUrl,
              originalDataUrl: dataUrl,
              width: canvas.width,
              height: canvas.height,
              pageId: '',
              printType: defaultPrint,
              sides: defaultSides,
              copies: defaultCopies,
              x: Math.round((PAPER_SIZES.A4.width - canvas.width * fitScale) / 2),
              y: Math.round((PAPER_SIZES.A4.height - canvas.height * fitScale) / 2),
              scale: Number(fitScale.toFixed(3)),
              rotation: 0,
              cropTop: 0,
              cropBottom: 0,
              cropLeft: 0,
              cropRight: 0,
              cutoutShape: 'none',
              shapeScale: 0.85,
            });
          }
        } catch (err) {
          console.error('Failed loading file in PrintStudio:', file.name, err);
        }
      }

      if (cancelled) return;

      // Incremental refresh: append new files without touching any existing pages or edits!
      if (isIncrementalRefresh) {
        if (extractedSingleFiles.length > 0 || extractedMultiPdfs.length > 0) {
          setOtherItems((prev) => [...prev, ...extractedSingleFiles]);
          setPdfItems((prev) => [...prev, ...extractedMultiPdfs]);
          setPages((prevPages) => {
            const nextPages = [...prevPages];
            const addedItems: StudioPageItem[] = [];

            let imgCount = nextPages.filter((p) => p.kind === 'image').length;
            for (const sItem of extractedSingleFiles) {
              imgCount += 1;
              const pid = `img-page-${Date.now()}-${imgCount}`;
              nextPages.push({ id: pid, number: imgCount, kind: 'image' });
              addedItems.push({ ...sItem, pageId: pid });
            }

            let pdfCount = nextPages.filter((p) => p.kind === 'pdf').length;
            for (const pItem of extractedMultiPdfs) {
              pdfCount += 1;
              const pid = `pdf-page-${Date.now()}-${pdfCount}`;
              nextPages.push({ id: pid, number: pdfCount, kind: 'pdf' });
              addedItems.push({ ...pItem, pageId: pid });
            }

            setItems((prevItems) => [...prevItems, ...addedItems]);
            return nextPages;
          });
          setSaveToast(`Added ${extractedSingleFiles.length + extractedMultiPdfs.length} new page(s) without changing edits`);
          window.setTimeout(() => setSaveToast(''), 3000);
        }
        setLoadingMsg('');
        return;
      }

      setPdfItems(extractedMultiPdfs);
      setOtherItems(extractedSingleFiles);

      let restored = false;
      if (draftStorageKey) {
        try {
          const raw = localStorage.getItem(draftStorageKey);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed.pages) && parsed.pages.length > 0 && Array.isArray(parsed.items)) {
              const normalizedPages: StudioPage[] = parsed.pages.map((p: any, idx: number) => ({
                id: p.id,
                number: p.number ?? idx + 1,
                kind: p.kind === 'pdf' ? 'pdf' : 'image',
                skipPrint: Boolean(p.skipPrint),
              }));
              setPages(normalizedPages);
              setItems(parsed.items);
              const restoredTab: 'image' | 'pdf' = parsed.binTab === 'pdf' ? 'pdf' : 'image';
              setBinTab(restoredTab);
              const tabPages = normalizedPages.filter((p) => p.kind === restoredTab);
              const validActive =
                tabPages.find((p) => p.id === parsed.activePageId)?.id ??
                tabPages[0]?.id ??
                normalizedPages[0].id;
              setActivePageId(validActive);
              setSelectedPageIds([validActive]);
              if (parsed.paperSize && PAPER_SIZES[parsed.paperSize as PaperKey]) {
                setPaperSize(parsed.paperSize as PaperKey);
              }
              if (typeof parsed.bwPrice === 'number') setBwPrice(parsed.bwPrice);
              if (typeof parsed.colorPrice === 'number') setColorPrice(parsed.colorPrice);
              setDraftRestored(true);
              restored = true;
            }
          }
        } catch {}
      }

      if (!restored) {
        // Pre-organize BOTH separate workspaces:
        // 1) Image pages: 1 full-fit page per uploaded image/single file
        // 2) PDF pages: 1 full-fit page per multi-page PDF sheet
        const imagePages: StudioPage[] =
          extractedSingleFiles.length > 0
            ? extractedSingleFiles.map((_, idx) => ({
                id: `img-page-${idx + 1}`,
                number: idx + 1,
                kind: 'image',
              }))
            : [{ id: 'img-page-1', number: 1, kind: 'image' }];

        const pdfPages: StudioPage[] =
          extractedMultiPdfs.length > 0
            ? extractedMultiPdfs.map((_, idx) => ({
                id: `pdf-page-${idx + 1}`,
                number: idx + 1,
                kind: 'pdf',
              }))
            : [{ id: 'pdf-page-1', number: 1, kind: 'pdf' }];

        const assignedImages = extractedSingleFiles.map((it, idx) => ({
          ...it,
          pageId: imagePages[idx].id,
        }));
        const assignedPdfs = extractedMultiPdfs.map((it, idx) => ({
          ...it,
          pageId: pdfPages[idx].id,
        }));

        const initialTab: 'image' | 'pdf' =
          extractedSingleFiles.length > 0 ? 'image' : 'pdf';
        const allPages = [...imagePages, ...pdfPages];
        const firstActive = initialTab === 'image' ? imagePages[0].id : pdfPages[0].id;

        setBinTab(initialTab);
        setPages(allPages);
        setItems([...assignedImages, ...assignedPdfs]);
        setActivePageId(firstActive);
        setSelectedPageIds([firstActive]);
        setSelectedUid(
          initialTab === 'image' ? assignedImages[0]?.uid ?? null : assignedPdfs[0]?.uid ?? null
        );
      }

      setUndoStack([]);
      setLoadingMsg('');
    }

    if (files.length > 0) {
      loadAllFiles();
    } else {
      setPdfItems([]);
      setOtherItems([]);
      setPages([{ id: 'img-page-1', number: 1, kind: 'image' }]);
      setItems([]);
      setLoadingMsg('No files attached to this order.');
    }

    return () => {
      cancelled = true;
    };
  }, [files, supabase, draftStorageKey]);

  // Separate pages list for current workspace ('image' vs 'pdf')
  const visiblePages = useMemo(
    () => pages.filter((p) => p.kind === binTab),
    [pages, binTab]
  );

  function switchWorkspaceTab(nextTab: 'image' | 'pdf') {
    setBinTab(nextTab);
    setHoveredDockPage(null);
    setPinnedDockPageId(null);
    const tabPages = pages.filter((p) => p.kind === nextTab);
    if (tabPages.length > 0 && !tabPages.some((p) => p.id === activePageId)) {
      setActivePageId(tabPages[0].id);
      setSelectedPageIds([tabPages[0].id]);
      const firstItem = items.find((it) => it.pageId === tabPages[0].id);
      setSelectedUid(firstItem?.uid ?? null);
    }
  }

  const pdfDocsList = useMemo(() => {
    const map = new Map<number, { pdfDocIndex: number; fileName: string; count: number }>();
    for (const p of pdfItems) {
      if (p.pdfDocIndex && !map.has(p.pdfDocIndex)) {
        map.set(p.pdfDocIndex, {
          pdfDocIndex: p.pdfDocIndex,
          fileName: p.fileName,
          count: p.totalSourcePages,
        });
      }
    }
    return Array.from(map.values());
  }, [pdfItems]);

  const filteredPdfItems = useMemo(() => {
    if (selectedPdfDocIdx === 'all') return pdfItems;
    return pdfItems.filter((p) => p.pdfDocIndex === selectedPdfDocIdx);
  }, [pdfItems, selectedPdfDocIdx]);

  function renumberWorkspacePages(allList: StudioPage[], kind: 'image' | 'pdf'): StudioPage[] {
    let counter = 0;
    return allList.map((p) => {
      if (p.kind !== kind) return p;
      counter += 1;
      return { ...p, number: counter };
    });
  }

  function handleAddPage() {
    pushUndo();
    const newPageId = `${binTab}-page-${Date.now()}`;
    const activeIdx = pages.findIndex((p) => p.id === activePageId);
    const insertAt = activeIdx >= 0 ? activeIdx + 1 : pages.length;

    const copy = [...pages];
    copy.splice(insertAt, 0, { id: newPageId, number: 1, kind: binTab });
    const renumbered = renumberWorkspacePages(copy, binTab);

    setPages(renumbered);
    setActivePageId(newPageId);
    setSelectedPageIds([newPageId]);
  }

  function handleMovePage(pageId: string, dir: -1 | 1) {
    const tabPages = pages.filter((p) => p.kind === binTab);
    const localIdx = tabPages.findIndex((p) => p.id === pageId);
    const targetLocalIdx = localIdx + dir;
    if (localIdx < 0 || targetLocalIdx < 0 || targetLocalIdx >= tabPages.length) return;
    handleReorderWorkspacePage(pageId, tabPages[targetLocalIdx].id);
  }

  function handleReorderWorkspacePage(fromId: string, toId: string) {
    if (fromId === toId) return;
    const tabPages = pages.filter((p) => p.kind === binTab);
    const fromIdx = tabPages.findIndex((p) => p.id === fromId);
    const toIdx = tabPages.findIndex((p) => p.id === toId);
    if (fromIdx < 0 || toIdx < 0) return;

    pushUndo();
    const reorderedTab = [...tabPages];
    const [moved] = reorderedTab.splice(fromIdx, 1);
    reorderedTab.splice(toIdx, 0, moved);
    const numberedTab = reorderedTab.map((p, i) => ({ ...p, number: i + 1 }));

    const otherKindPages = pages.filter((p) => p.kind !== binTab);
    setPages(binTab === 'image' ? [...numberedTab, ...otherKindPages] : [...otherKindPages, ...numberedTab]);
  }

  function handleDeleteSelectedPages() {
    const tabPages = pages.filter((p) => p.kind === binTab);
    const remainingTab = tabPages.filter((p) => !selectedPageIds.includes(p.id));
    if (remainingTab.length === 0) return;
    pushUndo();
    const numberedTab = remainingTab.map((p, i) => ({ ...p, number: i + 1 }));
    const otherKindPages = pages.filter((p) => p.kind !== binTab);
    setPages(binTab === 'image' ? [...numberedTab, ...otherKindPages] : [...otherKindPages, ...numberedTab]);
    setItems((prev) => prev.filter((it) => !selectedPageIds.includes(it.pageId)));
    setActivePageId(numberedTab[0].id);
    setSelectedPageIds([numberedTab[0].id]);
    setSelectedUid(null);
  }

  function togglePageSkipPrint(pageId: string) {
    pushUndo();
    setPages((prev) =>
      prev.map((p) => (p.id === pageId ? { ...p, skipPrint: !p.skipPrint } : p))
    );
  }

  function togglePageSelect(pageId: string, multi: boolean) {
    setActivePageId(pageId);
    if (!multi) {
      setSelectedPageIds([pageId]);
      return;
    }
    setSelectedPageIds((prev) =>
      prev.includes(pageId) ? (prev.length > 1 ? prev.filter((x) => x !== pageId) : prev) : [...prev, pageId]
    );
  }

  function handleDropMediaToPage(mediaUid: string, targetPageId: string, fillFullPage = true) {
    const source = [...otherItems, ...pdfItems].find((m) => m.uid === mediaUid);
    if (!source) return;
    pushUndo();

    const fitScale = fillFullPage
      ? Math.min(
          (activePaper.width - 24) / Math.max(1, source.width),
          (activePaper.height - 24) / Math.max(1, source.height)
        )
      : 0.36;

    const drawW = source.width * fitScale;
    const drawH = source.height * fitScale;
    const x = fillFullPage ? Math.round((activePaper.width - drawW) / 2) : 28;
    const y = fillFullPage ? Math.round((activePaper.height - drawH) / 2) : 28;

    const newPlacement: StudioPageItem = {
      ...source,
      uid: `${source.uid}-on-${targetPageId}-${Date.now().toString().slice(-4)}`,
      pageId: targetPageId,
      x,
      y,
      scale: Number(fitScale.toFixed(3)),
    };
    setItems((prev) => [...prev, newPlacement]);
    setActivePageId(targetPageId);
    setSelectedUid(newPlacement.uid);
  }

  function setAllPdfPrintType(nextType: 'bw' | 'color') {
    pushUndo();
    setPdfItems((prev) =>
      prev.map((p) =>
        selectedPdfDocIdx === 'all' || p.pdfDocIndex === selectedPdfDocIdx
          ? { ...p, printType: nextType }
          : p
      )
    );
    setItems((prev) =>
      prev.map((it) =>
        it.isMultiPagePdf && (selectedPdfDocIdx === 'all' || it.pdfDocIndex === selectedPdfDocIdx)
          ? { ...it, printType: nextType }
          : it
      )
    );
  }

  const activePage = useMemo(
    () => visiblePages.find((p) => p.id === activePageId) ?? visiblePages[0],
    [visiblePages, activePageId]
  );

  const currentPageItems = useMemo(
    () => items.filter((it) => it.pageId === activePage?.id),
    [items, activePage?.id]
  );

  const selectedItem = useMemo(
    () => items.find((it) => it.uid === selectedUid) ?? null,
    [items, selectedUid]
  );

  const calc = useMemo(() => {
    let totalPages = 0;
    let bwPages = 0;
    let colorPages = 0;
    let estimatedTotal = 0;

    const skippedPageIds = new Set(pages.filter((p) => p.skipPrint).map((p) => p.id));

    for (const it of items) {
      if (it.skipPrint || skippedPageIds.has(it.pageId)) continue;
      const copies = Math.max(1, it.copies || 1);
      totalPages += copies;
      if (it.printType === 'bw') bwPages += copies;
      else colorPages += copies;

      const rate = it.printType === 'bw' ? bwPrice : colorPrice;
      estimatedTotal += copies * rate;
    }

    const activeSheets = pages.filter((p) => !p.skipPrint).length;
    return { totalPages, bwPages, colorPages, sheetsNeeded: activeSheets, estimatedTotal };
  }, [items, pages, bwPrice, colorPrice]);

  useEffect(() => {
    const host = stageHostRef.current;
    if (!host) return;

    const stage = new Konva.Stage({
      container: host,
      width: activePaper.width * zoom,
      height: activePaper.height * zoom,
      scaleX: zoom,
      scaleY: zoom,
    });

    const layer = new Konva.Layer();
    stage.add(layer);

    layer.add(
      new Konva.Rect({
        x: 0,
        y: 0,
        width: activePaper.width,
        height: activePaper.height,
        fill: '#ffffff',
      })
    );

    const transformer = new Konva.Transformer({
      rotateEnabled: false,
      keepRatio: false,
      enabledAnchors: [
        'top-left',
        'top-center',
        'top-right',
        'middle-left',
        'middle-right',
        'bottom-left',
        'bottom-center',
        'bottom-right',
      ],
      borderStroke: '#2563eb',
      anchorStroke: '#2563eb',
      anchorFill: '#ffffff',
      anchorSize: 9,
      boundBoxFunc: (oldBox, newBox) => {
        if (newBox.width < 24 || newBox.height < 24) return oldBox;
        return newBox;
      },
    });

    currentPageItems.forEach((it) => {
      const imgObj = new Image();
      imgObj.src = it.dataUrl;

      const sx = it.width * it.cropLeft;
      const sy = it.height * it.cropTop;
      const sw = Math.max(20, it.width * (1 - it.cropLeft - it.cropRight));
      const sh = Math.max(20, it.height * (1 - it.cropTop - it.cropBottom));

      const drawW = sw * it.scale;
      const drawH = sh * it.scale;

      const group = new Konva.Group({
        x: it.x,
        y: it.y,
        rotation: it.rotation,
        opacity: it.skipPrint ? 0.32 : 1,
        draggable: toolMode === 'edit',
      });

      const konvaImg = new Konva.Image({
        image: imgObj,
        x: 0,
        y: 0,
        width: drawW,
        height: drawH,
        crop: { x: sx, y: sy, width: sw, height: sh },
      });

      const activeFilters: any[] = [];
      if (it.printType === 'bw') activeFilters.push(Konva.Filters.Grayscale);
      if (typeof it.brightness === 'number' && it.brightness !== 0) {
        activeFilters.push(Konva.Filters.Brighten);
        konvaImg.brightness(it.brightness);
      }
      if (typeof it.contrast === 'number' && it.contrast !== 0) {
        activeFilters.push(Konva.Filters.Contrast);
        konvaImg.contrast(it.contrast);
      }

      if (activeFilters.length > 0) {
        konvaImg.filters(activeFilters);
        konvaImg.cache();
      } else {
        konvaImg.clearCache();
        konvaImg.filters([]);
      }

      const isSelected = it.uid === selectedUid || selectedUids.includes(it.uid);
      const border = new Konva.Rect({
        x: 0,
        y: 0,
        width: drawW,
        height: drawH,
        stroke: it.skipPrint ? '#ef4444' : isSelected ? '#2563eb' : '#cbd5e1',
        strokeWidth: isSelected ? 2 : 1,
        dash: it.skipPrint || isSelected ? [5, 3] : undefined,
        listening: false,
      });

      group.add(konvaImg);

      // Render real punched-out scissors holes on the paper
      if (it.holes && it.holes.length > 0) {
        for (const h of it.holes) {
          if (h.type === 'rect' && h.nx !== undefined && h.ny !== undefined && h.nw !== undefined && h.nh !== undefined) {
            const hx = ((h.nx - it.cropLeft) / Math.max(0.05, 1 - it.cropLeft - it.cropRight)) * drawW;
            const hy = ((h.ny - it.cropTop) / Math.max(0.05, 1 - it.cropTop - it.cropBottom)) * drawH;
            const hw = (h.nw / Math.max(0.05, 1 - it.cropLeft - it.cropRight)) * drawW;
            const hh = (h.nh / Math.max(0.05, 1 - it.cropTop - it.cropBottom)) * drawH;
            group.add(
              new Konva.Rect({
                x: hx,
                y: hy,
                width: hw,
                height: hh,
                fill: '#ffffff',
                stroke: '#94a3b8',
                strokeWidth: 1,
                dash: [4, 3],
                listening: false,
              })
            );
          } else if (h.type === 'poly' && h.nPoints && h.nPoints.length >= 6) {
            const pts: number[] = [];
            for (let i = 0; i < h.nPoints.length; i += 2) {
              pts.push(
                ((h.nPoints[i] - it.cropLeft) / Math.max(0.05, 1 - it.cropLeft - it.cropRight)) * drawW,
                ((h.nPoints[i + 1] - it.cropTop) / Math.max(0.05, 1 - it.cropTop - it.cropBottom)) * drawH
              );
            }
            group.add(
              new Konva.Line({
                points: pts,
                closed: true,
                fill: '#ffffff',
                stroke: '#94a3b8',
                strokeWidth: 1,
                dash: [4, 3],
                listening: false,
              })
            );
          }
        }
      }

      group.add(border);

      if (it.cutoutShape === 'circle') {
        const r = (Math.min(drawW, drawH) / 2) * it.shapeScale;
        group.add(
          new Konva.Circle({
            x: drawW / 2,
            y: drawH / 2,
            radius: Math.max(12, r),
            stroke: '#7c3aed',
            strokeWidth: 2,
            dash: [5, 3],
            listening: false,
          })
        );
      } else if (it.cutoutShape === 'star') {
        const outerR = (Math.min(drawW, drawH) / 2) * it.shapeScale;
        group.add(
          new Konva.Star({
            x: drawW / 2,
            y: drawH / 2,
            numPoints: 5,
            innerRadius: outerR * 0.45,
            outerRadius: Math.max(14, outerR),
            stroke: '#7c3aed',
            strokeWidth: 2,
            dash: [5, 3],
            listening: false,
          })
        );
      }

      if (isSelected && toolMode === 'edit') {
        transformer.nodes([group]);
      }

      group.on('click tap', (e) => {
        const evt = e?.evt;
        if (multiSelectMode || evt?.shiftKey || evt?.ctrlKey || evt?.metaKey) {
          setSelectedUids((prev) => prev.includes(it.uid) ? prev.filter((id) => id !== it.uid) : [...prev, it.uid]);
          setSelectedUid(it.uid);
        } else {
          setSelectedUid(it.uid);
          setSelectedUids([it.uid]);
        }
      });

      group.on('dragstart', () => {
        setDraggedCanvasUid(it.uid);
      });

      group.on('dragend', () => {
        setDraggedCanvasUid(null);
        const nextX = Math.round(group.x());
        const nextY = Math.round(group.y());
        const dx = nextX - Math.round(it.x);
        const dy = nextY - Math.round(it.y);
        if (nextX < -70) {
          pushUndo();
          const idsToRemove = selectedUids.includes(it.uid) && selectedUids.length > 1 ? selectedUids : [it.uid];
          setItems((prev) => prev.filter((row) => !idsToRemove.includes(row.uid)));
          setSelectedUids((prev) => prev.filter((id) => !idsToRemove.includes(id)));
          if (idsToRemove.includes(selectedUid ?? '')) setSelectedUid(null);
          setSaveToast(`Removed ${idsToRemove.length} item(s) from Page #${activePage?.number ?? 1}`);
          window.setTimeout(() => setSaveToast(''), 2200);
          return;
        }
        pushUndo();
        const movingGroup = selectedUids.includes(it.uid) && selectedUids.length > 1;
        setItems((prev) =>
          prev.map((row) => {
            if (row.uid === it.uid) return { ...row, x: nextX, y: nextY };
            if (movingGroup && selectedUids.includes(row.uid)) {
              return { ...row, x: Math.round(row.x + dx), y: Math.round(row.y + dy) };
            }
            return row;
          })
        );
      });

      group.on('transformend', () => {
        const activeAnchor = transformer.getActiveAnchor() || '';
        const sxFactor = group.scaleX();
        const syFactor = group.scaleY();
        group.scaleX(1);
        group.scaleY(1);

        const isMiddleEdge =
          activeAnchor === 'top-center' ||
          activeAnchor === 'bottom-center' ||
          activeAnchor === 'middle-left' ||
          activeAnchor === 'middle-right';

        pushUndo();
        if (isMiddleEdge) {
          let nextTop = it.cropTop;
          let nextBottom = it.cropBottom;
          let nextLeft = it.cropLeft;
          let nextRight = it.cropRight;

          if (activeAnchor === 'top-center' && syFactor > 0) {
            nextTop = Math.min(0.75, Math.max(0, Number((1 - (1 - it.cropTop) * syFactor).toFixed(3))));
          } else if (activeAnchor === 'bottom-center' && syFactor > 0) {
            nextBottom = Math.min(0.75, Math.max(0, Number((1 - (1 - it.cropBottom) * syFactor).toFixed(3))));
          } else if (activeAnchor === 'middle-left' && sxFactor > 0) {
            nextLeft = Math.min(0.75, Math.max(0, Number((1 - (1 - it.cropLeft) * sxFactor).toFixed(3))));
          } else if (activeAnchor === 'middle-right' && sxFactor > 0) {
            nextRight = Math.min(0.75, Math.max(0, Number((1 - (1 - it.cropRight) * sxFactor).toFixed(3))));
          }

          setItems((prev) =>
            prev.map((row) =>
              row.uid === it.uid
                ? {
                    ...row,
                    x: Math.round(group.x()),
                    y: Math.round(group.y()),
                    cropTop: nextTop,
                    cropBottom: nextBottom,
                    cropLeft: nextLeft,
                    cropRight: nextRight,
                  }
                : row
            )
          );
        } else {
          const factor = Math.max(0.2, (sxFactor + syFactor) / 2);
          const nextScale = Math.max(0.08, Math.min(2.5, Number((it.scale * factor).toFixed(3))));
          setItems((prev) =>
            prev.map((row) =>
              row.uid === it.uid
                ? {
                    ...row,
                    x: Math.round(group.x()),
                    y: Math.round(group.y()),
                    scale: nextScale,
                  }
                : row
            )
          );
        }
      });

      imgObj.onload = () => {
        if (activeFilters.length > 0) {
          konvaImg.cache();
          konvaImg.filters(activeFilters);
        } else {
          konvaImg.clearCache();
          konvaImg.filters([]);
        }
        layer.batchDraw();
      };

      layer.add(group);
    });

    if (toolMode === 'edit' && transformer.nodes().length > 0) {
      layer.add(transformer);
    }

    stage.on('mousedown touchstart', (e) => {
      if (toolMode === 'edit') {
        if (e.target === stage) setSelectedUid(null);
        return;
      }
      const pos = stage.getPointerPosition();
      if (!pos) return;
      const x = pos.x / zoom;
      const y = pos.y / zoom;
      drawStartRef.current = { x, y };

      if (toolMode === 'box-cut') {
        setDraftBox({ x, y, w: 0, h: 0 });
      } else if (toolMode === 'line-cut') {
        setDraftLine({ x1: x, y1: y, x2: x, y2: y });
      } else if (toolMode === 'freehand-cut') {
        freehandRef.current = [x, y];
        setDraftPoly([x, y]);
      }
    });

    stage.on('mousemove touchmove', () => {
      if (!drawStartRef.current) return;
      const pos = stage.getPointerPosition();
      if (!pos) return;
      const cx = pos.x / zoom;
      const cy = pos.y / zoom;
      const sx = drawStartRef.current.x;
      const sy = drawStartRef.current.y;

      if (toolMode === 'box-cut') {
        setDraftBox({
          x: Math.min(sx, cx),
          y: Math.min(sy, cy),
          w: Math.abs(cx - sx),
          h: Math.abs(cy - sy),
        });
      } else if (toolMode === 'line-cut') {
        setDraftLine({ x1: sx, y1: sy, x2: cx, y2: cy });
      } else if (toolMode === 'freehand-cut') {
        const nextPts = [...freehandRef.current, cx, cy];
        freehandRef.current = nextPts;
        setDraftPoly(nextPts);
      }
    });

    stage.on('mouseup touchend', async () => {
      if (!drawStartRef.current) return;
      const start = drawStartRef.current;
      drawStartRef.current = null;
      const pos = stage.getPointerPosition();
      const endX = pos ? pos.x / zoom : start.x;
      const endY = pos ? pos.y / zoom : start.y;

      const targetItem = selectedItem ?? currentPageItems[0] ?? null;

      if (toolMode === 'box-cut') {
        const bx = Math.min(start.x, endX);
        const by = Math.min(start.y, endY);
        const bw = Math.abs(endX - start.x);
        const bh = Math.abs(endY - start.y);
        setDraftBox(null);

        if (bw > 14 && bh > 14 && targetItem) {
          const extracted = await extractSubRegionDataUrl(targetItem, bx, by, bw, bh);
          if (extracted) {
            setPendingCut({
              x: bx,
              y: by,
              width: bw,
              height: bh,
              dataUrl: extracted.dataUrl,
              sourceItem: targetItem,
              hole: extracted.hole,
            });
          }
        }
      } else if (toolMode === 'freehand-cut') {
        const pts = freehandRef.current;
        freehandRef.current = [];
        setDraftPoly([]);
        if (pts.length >= 6 && targetItem) {
          let minX = pts[0], maxX = pts[0], minY = pts[1], maxY = pts[1];
          for (let i = 0; i < pts.length; i += 2) {
            if (pts[i] < minX) minX = pts[i];
            if (pts[i] > maxX) maxX = pts[i];
            if (pts[i + 1] < minY) minY = pts[i + 1];
            if (pts[i + 1] > maxY) maxY = pts[i + 1];
          }
          const bw = Math.max(20, maxX - minX);
          const bh = Math.max(20, maxY - minY);
          const extracted = await extractSubRegionDataUrl(targetItem, minX, minY, bw, bh, pts);
          if (extracted) {
            setPendingCut({
              x: minX,
              y: minY,
              width: bw,
              height: bh,
              dataUrl: extracted.dataUrl,
              sourceItem: targetItem,
              hole: extracted.hole,
            });
          }
        }
      } else if (toolMode === 'line-cut') {
        setDraftLine(null);
        if (targetItem && Math.hypot(endX - start.x, endY - start.y) > 14) {
          const sw = Math.max(20, targetItem.width * (1 - targetItem.cropLeft - targetItem.cropRight));
          const sh = Math.max(20, targetItem.height * (1 - targetItem.cropTop - targetItem.cropBottom));
          const drawW = sw * targetItem.scale;
          const drawH = sh * targetItem.scale;

          const dx = Math.abs(endX - start.x);
          const dy = Math.abs(endY - start.y);

          pushUndo();
          if (dy > dx) {
            const cutX = endX;
            const ratio = Math.max(0.08, Math.min(0.92, (cutX - targetItem.x) / Math.max(1, drawW)));
            const rem = Math.max(0.1, 1 - targetItem.cropLeft - targetItem.cropRight);
            const leftPart: StudioPageItem = {
              ...targetItem,
              uid: `${targetItem.uid}-L-${Date.now().toString().slice(-4)}`,
              cropRight: Math.min(0.88, targetItem.cropRight + rem * (1 - ratio)),
              x: targetItem.x,
              y: targetItem.y,
            };
            const rightPart: StudioPageItem = {
              ...targetItem,
              uid: `${targetItem.uid}-R-${Date.now().toString().slice(-4)}`,
              cropLeft: Math.min(0.88, targetItem.cropLeft + rem * ratio),
              x: targetItem.x + drawW * ratio + 12,
              y: targetItem.y,
            };
            setItems((prev) => {
              const idx = prev.findIndex((r) => r.uid === targetItem.uid);
              if (idx === -1) return prev;
              const copy = [...prev];
              copy.splice(idx, 1, leftPart, rightPart);
              return copy;
            });
            setSelectedUid(leftPart.uid);
          } else {
            const cutY = endY;
            const ratio = Math.max(0.08, Math.min(0.92, (cutY - targetItem.y) / Math.max(1, drawH)));
            const rem = Math.max(0.1, 1 - targetItem.cropTop - targetItem.cropBottom);
            const topPart: StudioPageItem = {
              ...targetItem,
              uid: `${targetItem.uid}-T-${Date.now().toString().slice(-4)}`,
              cropBottom: Math.min(0.88, targetItem.cropBottom + rem * (1 - ratio)),
              x: targetItem.x,
              y: targetItem.y,
            };
            const bottomPart: StudioPageItem = {
              ...targetItem,
              uid: `${targetItem.uid}-B-${Date.now().toString().slice(-4)}`,
              cropTop: Math.min(0.88, targetItem.cropTop + rem * ratio),
              x: targetItem.x,
              y: targetItem.y + drawH * ratio + 12,
            };
            setItems((prev) => {
              const idx = prev.findIndex((r) => r.uid === targetItem.uid);
              if (idx === -1) return prev;
              const copy = [...prev];
              copy.splice(idx, 1, topPart, bottomPart);
              return copy;
            });
            setSelectedUid(topPart.uid);
          }
          setToolMode('edit');
        }
      }
    });

    layer.draw();
    return () => {
      stage.destroy();
    };
  }, [currentPageItems, selectedUid, activePaper, zoom, toolMode, selectedItem, activePage?.number]);

  function updateSelected(patch: Partial<StudioPageItem>) {
    if (!selectedUid) return;
    pushUndo();
    setItems((prev) =>
      prev.map((row) => (row.uid === selectedUid ? { ...row, ...patch } : row))
    );
  }

  function handleRemoveSelectedItem() {
    if (!selectedUid) return;
    pushUndo();
    setItems((prev) => prev.filter((row) => row.uid !== selectedUid));
    setSelectedUid(null);
  }

  function handleDuplicateSelected() {
    if (!selectedItem) return;
    pushUndo();
    const dup: StudioPageItem = {
      ...selectedItem,
      uid: `${selectedItem.uid}-dup-${Date.now().toString().slice(-4)}`,
      x: selectedItem.x + 24,
      y: selectedItem.y + 24,
    };
    setItems((prev) => {
      const idx = prev.findIndex((r) => r.uid === selectedItem.uid);
      const copy = [...prev];
      copy.splice(idx + 1, 0, dup);
      return copy;
    });
    setSelectedUid(dup.uid);
  }

  function handleArrangePageItems(mode: 'side' | 'stack') {
    if (!activePage || currentPageItems.length < 2) return;
    pushUndo();
    const pad = 22;
    const gap = 14;
    const pageList = currentPageItems;

    setItems((prev) =>
      prev.map((it) => {
        if (it.pageId !== activePage.id) return it;
        const idx = pageList.findIndex((x) => x.uid === it.uid);
        const sw = Math.max(20, it.width * (1 - it.cropLeft - it.cropRight));
        const sh = Math.max(20, it.height * (1 - it.cropTop - it.cropBottom));

        if (mode === 'side') {
          const cols = Math.min(2, pageList.length);
          const rows = Math.ceil(pageList.length / cols);
          const col = idx % cols;
          const row = Math.floor(idx / cols);
          const slotW = (activePaper.width - pad * 2 - gap * (cols - 1)) / cols;
          const slotH = (activePaper.height - pad * 2 - gap * (rows - 1)) / rows;
          const scale = Math.min(slotW / sw, slotH / sh);
          return {
            ...it,
            x: Math.round(pad + col * (slotW + gap) + (slotW - sw * scale) / 2),
            y: Math.round(pad + row * (slotH + gap) + (slotH - sh * scale) / 2),
            scale,
          };
        }

        const slotW = activePaper.width - pad * 2;
        const slotH = (activePaper.height - pad * 2 - gap * (pageList.length - 1)) / pageList.length;
        const scale = Math.min(slotW / sw, slotH / sh);
        return {
          ...it,
          x: Math.round(pad + (slotW - sw * scale) / 2),
          y: Math.round(pad + idx * (slotH + gap) + (slotH - sh * scale) / 2),
          scale,
        };
      })
    );
  }

  // Scissors cutout: punches a hole out of the original paper AND creates the movable cutout piece
  function handleConfirmCutKeep() {
    if (!pendingCut) return;
    pushUndo();
    const newPiece: StudioPageItem = {
      ...pendingCut.sourceItem,
      uid: `${pendingCut.sourceItem.uid}-cut-${Date.now().toString().slice(-4)}`,
      dataUrl: pendingCut.dataUrl,
      originalDataUrl: pendingCut.dataUrl,
      width: Math.max(24, Math.round(pendingCut.width)),
      height: Math.max(24, Math.round(pendingCut.height)),
      cropTop: 0,
      cropBottom: 0,
      cropLeft: 0,
      cropRight: 0,
      holes: [],
      cutoutShape: 'none',
      x: Math.round(pendingCut.x + 14),
      y: Math.round(pendingCut.y + 14),
      scale: 1,
    };

    setItems((prev) =>
      prev
        .map((row) =>
          row.uid === pendingCut.sourceItem.uid
            ? { ...row, holes: [...(row.holes ?? []), pendingCut.hole] }
            : row
        )
        .concat(newPiece)
    );
    setSelectedUid(newPiece.uid);
    setPendingCut(null);
    setToolMode('edit');
  }

  function handleConfirmCutDiscard() {
    if (!pendingCut) return;
    pushUndo();
    // Punch hole out of original paper and discard the cut scrap
    setItems((prev) =>
      prev.map((row) =>
        row.uid === pendingCut.sourceItem.uid
          ? { ...row, holes: [...(row.holes ?? []), pendingCut.hole] }
          : row
      )
    );
    setPendingCut(null);
    setToolMode('edit');
  }

  // Clean multi-page batch print in a dedicated borderless print window (zero URL headers, zero 2-page clipping)
  async function handlePrintWorkspace(scope: 'image' | 'pdf') {
    const targetPages = pages.filter((p) => p.kind === scope && !p.skipPrint);
    if (targetPages.length === 0) {
      setSaveToast('No printable pages in this tab.');
      window.setTimeout(() => setSaveToast(''), 2200);
      return;
    }

    handleSaveEdits(
      scope === 'pdf'
        ? `Saved ${targetPages.length} PDF page(s) before printing`
        : `Saved ${targetPages.length} Image page(s) before printing`
    );
    setPreparingPrint(true);
    try {
      const renderedUrls: string[] = [];
      for (const p of targetPages) {
        const pItems = items.filter((it) => it.pageId === p.id && !it.skipPrint);
        const url = await renderSheetToCanvas(pItems, activePaper);
        if (url) renderedUrls.push(url);
      }

      const printWin = window.open('', '_blank', 'width=900,height=1000');
      if (!printWin) {
        setSaveToast('Allow pop-ups to open the clean batch print sheet.');
        setPreparingPrint(false);
        return;
      }

      const imgsHtml = renderedUrls
        .map(
          (src, idx) =>
            `<div class="sheet"><img src="${src}" alt="Page ${idx + 1}" /></div>`
        )
        .join('');

      printWin.document.open();
      printWin.document.write(`<!doctype html>
<html>
<head>
  <title>PrintQR Batch (${renderedUrls.length} pages)</title>
  <style>
    @page { size: auto; margin: 0; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { background: #fff; }
    .sheet { width: 100vw; height: 100vh; display: flex; align-items: center; justify-content: center; page-break-after: always; break-after: page; }
    .sheet:last-child { page-break-after: auto; break-after: auto; }
    img { max-width: 100%; max-height: 100%; object-fit: contain; display: block; }
  </style>
</head>
<body>
  ${imgsHtml}
  <script>
    window.onload = function() {
      setTimeout(function() { window.print(); }, 180);
    };
  <\/script>
</body>
</html>`);
      printWin.document.close();
    } finally {
      setPreparingPrint(false);
    }
  }

  async function triggerRequestMoreDocs() {
    if (!onRequestMoreDocs) return;
    setRequestingDocs(true);
    try {
      await onRequestMoreDocs();
      setRequestDocsSent(true);
    } finally {
      setRequestingDocs(false);
    }
  }

  async function triggerRefreshFiles() {
    if (!onRefreshFiles) return;
    setRefreshingFiles(true);
    try {
      await onRefreshFiles();
    } finally {
      setRefreshingFiles(false);
    }
  }

  const chipStyle = (active: boolean, activeBg = '#2563eb'): React.CSSProperties => ({
    padding: '7px 12px',
    fontSize: '13.5px',
    fontWeight: 700,
    fontFamily: "'Manrope', 'DM Sans', sans-serif",
    borderRadius: '7px',
    border: active ? `1px solid ${activeBg}` : '1px solid #cbd5e1',
    background: active ? activeBg : '#ffffff',
    color: active ? '#ffffff' : '#1e293b',
    cursor: 'pointer',
    whiteSpace: 'nowrap',
  });

  const activeBinList = binTab === 'image' ? otherItems : filteredPdfItems;
  const activeDockPage =
    hoveredDockPage?.page ??
    (pinnedDockPageId ? visiblePages.find((p) => p.id === pinnedDockPageId) ?? null : null);
  const activeDockTopPx = hoveredDockPage?.topPx ?? 24;

  const dockPageItems = useMemo(
    () => (activeDockPage ? items.filter((x) => x.pageId === activeDockPage.id) : []),
    [activeDockPage, items]
  );

  // Floating popup coordinates right next to the currently selected item on canvas
  const floatingPopupPos = useMemo(() => {
    if (!selectedItem || toolMode !== 'edit') return null;
    const sw = Math.max(20, selectedItem.width * (1 - selectedItem.cropLeft - selectedItem.cropRight));
    const drawW = sw * selectedItem.scale;
    const leftPx = Math.max(8, Math.min(activePaper.width * zoom - 250, selectedItem.x * zoom + drawW * zoom + 10));
    const topPx = Math.max(8, Math.min(activePaper.height * zoom - 170, selectedItem.y * zoom));
    return { leftPx, topPx };
  }, [selectedItem, toolMode, zoom, activePaper.width, activePaper.height]);

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: 'calc(100vh - 74px)',
        minHeight: '560px',
        background: '#f1f5f9',
        border: '1px solid #cbd5e1',
        borderRadius: '12px',
        overflow: 'hidden',
      }}
    >
      <style>{`
        @keyframes printqrRopeSwing {
          0% { opacity: 0; transform: translateX(-10px) rotate(-2deg) scale(0.94); }
          100% { opacity: 1; transform: translateX(0) rotate(0deg) scale(1); }
        }
        .printqr-hanging-card {
          animation: printqrRopeSwing 180ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
          transform-origin: top left;
        }
      `}</style>

      {/* Separated Multi-Page PDF Sandbox Modal Window */}
      {pdfModalOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.55)',
            zIndex: 50,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '18px',
          }}
        >
          <div
            style={{
              width: 'min(940px, 95vw)',
              maxHeight: '85vh',
              background: '#ffffff',
              borderRadius: '12px',
              border: '1px solid #cbd5e1',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '10px 14px',
                background: '#0f172a',
                color: '#ffffff',
                gap: '8px',
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                <strong>PDF Pages ({filteredPdfItems.length})</strong>
                {pdfDocsList.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() => setSelectedPdfDocIdx('all')}
                      style={chipStyle(selectedPdfDocIdx === 'all', '#3b82f6')}
                    >
                      All PDFs ({pdfDocsList.length})
                    </button>
                    {pdfDocsList.map((doc) => (
                      <button
                        key={doc.pdfDocIndex}
                        type="button"
                        onClick={() => setSelectedPdfDocIdx(doc.pdfDocIndex)}
                        style={chipStyle(selectedPdfDocIdx === doc.pdfDocIndex, '#3b82f6')}
                      >
                        PDF {doc.pdfDocIndex} ({doc.count}p)
                      </button>
                    ))}
                  </>
                )}
              </div>

              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                <button type="button" onClick={() => setAllPdfPrintType('bw')} style={chipStyle(false)}>
                  PDF All B&amp;W
                </button>
                <button type="button" onClick={() => setAllPdfPrintType('color')} style={chipStyle(false)}>
                  PDF All Colour
                </button>
                <button
                  type="button"
                  onClick={() => handleSaveEdits('Saved PDF pages & edits')}
                  style={chipStyle(true, '#10b981')}
                >
                  💾 Save PDFs
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPdfModalOpen(false);
                    void handlePrintWorkspace('pdf');
                  }}
                  style={chipStyle(true, '#2563eb')}
                >
                  🖨 Print PDFs
                </button>
                <button
                  type="button"
                  onClick={() => setPdfModalOpen(false)}
                  style={chipStyle(true, '#ef4444')}
                >
                  ✕ Close
                </button>
              </div>
            </div>

            <div
              style={{
                padding: '12px',
                overflowY: 'auto',
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(155px, 1fr))',
                gap: '10px',
              }}
            >
              {filteredPdfItems.map((p) => (
                <div
                  key={p.uid}
                  style={{
                    border: '1px solid #e2e8f0',
                    borderRadius: '8px',
                    padding: '8px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '6px',
                  }}
                >
                  <div style={{ fontSize: '10px', fontWeight: 800, color: '#2563eb' }}>
                    PDF {p.pdfDocIndex} · Page {p.pageNumber}/{p.totalSourcePages}
                  </div>
                  <img
                    src={p.dataUrl}
                    alt={`PDF ${p.pdfDocIndex} P.${p.pageNumber}`}
                    style={{
                      width: '100%',
                      height: '130px',
                      objectFit: 'contain',
                      background: '#f8fafc',
                      borderRadius: '4px',
                      filter: p.printType === 'bw' ? 'grayscale(100%)' : 'none',
                    }}
                  />
                  <div
                    style={{
                      fontSize: '11px',
                      fontWeight: 600,
                      color: '#0f172a',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {p.fileName}
                  </div>
                  <div style={{ display: 'flex', gap: '4px' }}>
                    <button
                      type="button"
                      onClick={() => {
                        const next = p.printType === 'bw' ? 'color' : 'bw';
                        setPdfItems((prev) =>
                          prev.map((x) => (x.uid === p.uid ? { ...x, printType: next } : x))
                        );
                        setItems((prev) =>
                          prev.map((x) =>
                            x.sourceId === p.sourceId && x.pageNumber === p.pageNumber
                              ? { ...x, printType: next }
                              : x
                          )
                        );
                      }}
                      style={{ ...chipStyle(false), flex: 1, fontSize: '10px', padding: '4px' }}
                    >
                      {p.printType === 'bw' ? 'B&W' : 'Colour'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        handleDropMediaToPage(p.uid, activePageId, true);
                        setPdfModalOpen(false);
                      }}
                      style={{ ...chipStyle(true, '#2563eb'), fontSize: '12px', padding: '6px 9px' }}
                    >
                      To P{activePage?.number ?? 1}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Top Workspace Bar (Scoped to Active Tab: Images vs PDFs) */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          padding: '8px 12px',
          background: '#0f172a',
          color: '#f8fafc',
          flexShrink: 0,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
          <span
            style={{
              fontSize: '11px',
              fontWeight: 800,
              padding: '4px 8px',
              borderRadius: '6px',
              background: binTab === 'image' ? '#1e293b' : '#1d4ed8',
              color: '#93c5fd',
            }}
          >
            {binTab === 'image' ? 'Images Pages' : 'PDF Pages'}
          </span>

          <button
            type="button"
            onClick={handleAddPage}
            title={`Insert new ${binTab === 'image' ? 'Image' : 'PDF'} page below Page ${activePage?.number ?? 1}`}
            style={chipStyle(true, '#3b82f6')}
          >
            + Add Page
          </button>

          {visiblePages.map((p) => {
            const isActive = p.id === activePage?.id;
            const isMultiSelected = selectedPageIds.includes(p.id);
            return (
              <button
                key={p.id}
                type="button"
                onClick={(e) => togglePageSelect(p.id, e.shiftKey || e.ctrlKey)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (draggedMediaUid) {
                    handleDropMediaToPage(draggedMediaUid, p.id, true);
                    setDraggedMediaUid(null);
                  }
                }}
                style={{
                  ...chipStyle(isActive, p.skipPrint ? '#64748b' : '#2563eb'),
                  textDecoration: p.skipPrint ? 'line-through' : 'none',
                  opacity: p.skipPrint ? 0.65 : 1,
                  outline: isMultiSelected && !isActive ? '2px solid #93c5fd' : 'none',
                }}
              >
                Page {p.number}
              </button>
            );
          })}

          {activePage && (
            <button
              type="button"
              onClick={() => togglePageSkipPrint(activePage.id)}
              title="Skip or include this page during batch print"
              style={chipStyle(Boolean(activePage.skipPrint), '#b45309')}
            >
              {activePage.skipPrint ? '🚫 Skipped (Click to Print)' : '👁 Skip Print'}
            </button>
          )}

          {activePage && visiblePages.length > 1 && (
            <>
              <button
                type="button"
                onClick={() => handleMovePage(activePage.id, -1)}
                title="Move page earlier"
                style={chipStyle(false)}
              >
                ↑
              </button>
              <button
                type="button"
                onClick={() => handleMovePage(activePage.id, 1)}
                title="Move page later"
                style={chipStyle(false)}
              >
                ↓
              </button>
              <button
                type="button"
                onClick={handleDeleteSelectedPages}
                title="Delete selected page(s)"
                style={chipStyle(true, '#dc2626')}
              >
                ✕ Del
              </button>
            </>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
          {draftRestored && (
            <span
              style={{
                fontSize: '11px',
                background: '#1e293b',
                color: '#93c5fd',
                border: '1px solid #334155',
                padding: '4px 8px',
                borderRadius: '6px',
              }}
            >
              Saved Edits Loaded
            </span>
          )}

          {onRefreshFiles && (
            <button
              type="button"
              disabled={refreshingFiles}
              onClick={triggerRefreshFiles}
              title="Fetch newly uploaded customer documents without changing existing edits"
              style={chipStyle(false)}
            >
              {refreshingFiles ? 'Refreshing...' : '↻ Refresh Docs'}
            </button>
          )}

          {onRequestMoreDocs && (
            <button
              type="button"
              disabled={requestingDocs}
              onClick={triggerRequestMoreDocs}
              style={chipStyle(true, requestDocsSent ? '#059669' : '#d97706')}
            >
              {requestingDocs
                ? 'Sending...'
                : requestDocsSent
                ? '✓ Upload Box Sent'
                : '📩 Request Remaining Docs'}
            </button>
          )}

          <select
            value={paperSize}
            onChange={(e) => setPaperSize(e.target.value as PaperKey)}
            style={{
              padding: '5px 8px',
              fontSize: '12px',
              borderRadius: '7px',
              border: '1px solid #475569',
              background: '#1e293b',
              color: '#ffffff',
            }}
          >
            <option value="A4">A4 Sheet</option>
            <option value="Legal">Legal Sheet</option>
            <option value="Letter">Letter Sheet</option>
            <option value="4x6">4×6 Photo</option>
          </select>

          {onClose && (
            <button type="button" onClick={onClose} style={chipStyle(false)}>
              Done
            </button>
          )}
        </div>
      </div>

      {/* 3-Pane Editor Workspace */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '245px 1fr 270px',
          flex: 1,
          minHeight: 0,
          overflow: 'hidden',
        }}
      >
        {/* LEFT PANE: Separate Images Workspace vs PDFs Workspace + Drag-Back-To-Delete Drop Zone */}
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={() => {
            if (draggedCanvasUid) {
              pushUndo();
              setItems((prev) => prev.filter((x) => x.uid !== draggedCanvasUid));
              if (selectedUid === draggedCanvasUid) setSelectedUid(null);
              setDraggedCanvasUid(null);
              setSaveToast('Removed item from page');
              window.setTimeout(() => setSaveToast(''), 2000);
            }
          }}
          style={{
            background: draggedCanvasUid ? '#fef2f2' : '#ffffff',
            borderRight: '1px solid #cbd5e1',
            display: 'flex',
            flexDirection: 'column',
            minHeight: 0,
          }}
        >
          <div
            style={{
              padding: '7px 8px',
              borderBottom: '1px solid #e2e8f0',
              display: 'flex',
              gap: '4px',
              alignItems: 'center',
            }}
          >
            <button
              type="button"
              onClick={() => switchWorkspaceTab('image')}
              style={{ ...chipStyle(binTab === 'image', '#0f172a'), flex: 1, fontSize: '11px' }}
            >
              Images ({otherItems.length})
            </button>
            <button
              type="button"
              onClick={() => switchWorkspaceTab('pdf')}
              style={{ ...chipStyle(binTab === 'pdf', '#2563eb'), flex: 1, fontSize: '11px' }}
            >
              PDFs ({pdfDocsList.length})
            </button>
          </div>

          {/* Dedicated Save & Print in App buttons per active workspace */}
          <div
            style={{
              padding: '6px 8px',
              borderBottom: '1px solid #e2e8f0',
              background: '#f8fafc',
              display: 'flex',
              flexDirection: 'column',
              gap: '5px',
            }}
          >
            {binTab === 'image' ? (
              <div style={{ display: 'flex', gap: '5px' }}>
                <button
                  type="button"
                  onClick={() => handleSaveEdits('Saved Image pages & edits')}
                  style={{ ...chipStyle(true, '#10b981'), flex: 1, fontSize: '11px' }}
                >
                  💾 Save Images
                </button>
                <button
                  type="button"
                  disabled={preparingPrint}
                  onClick={() => void handlePrintWorkspace('image')}
                  style={{ ...chipStyle(true, '#2563eb'), flex: 1, fontSize: '11px' }}
                >
                  🖨 Print Images
                </button>
              </div>
            ) : (
              <>
                <div style={{ display: 'flex', gap: '5px' }}>
                  <button
                    type="button"
                    onClick={() => handleSaveEdits('Saved PDF pages & edits')}
                    style={{ ...chipStyle(true, '#10b981'), flex: 1, fontSize: '11px' }}
                  >
                    💾 Save PDFs
                  </button>
                  <button
                    type="button"
                    disabled={preparingPrint}
                    onClick={() => void handlePrintWorkspace('pdf')}
                    style={{ ...chipStyle(true, '#2563eb'), flex: 1, fontSize: '11px' }}
                  >
                    🖨 Print PDFs
                  </button>
                </div>
                {pdfItems.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setPdfModalOpen(true)}
                    style={{ ...chipStyle(false), width: '100%', fontSize: '11px' }}
                  >
                    Open PDF Pages Grid ({pdfItems.length}p)
                  </button>
                )}
              </>
            )}

            {saveToast && (
              <div
                style={{
                  fontSize: '11px',
                  fontWeight: 700,
                  color: '#047857',
                  background: '#ecfdf5',
                  border: '1px solid #a7f3d0',
                  padding: '4px 7px',
                  borderRadius: '6px',
                }}
              >
                ✓ {saveToast}
              </div>
            )}
          </div>

          <div
            style={{
              flex: 1,
              overflowY: 'auto',
              padding: '8px',
              display: 'flex',
              flexDirection: 'column',
              gap: '6px',
            }}
          >
            {loadingMsg && (
              <div style={{ fontSize: '12px', color: '#475569', padding: '8px' }}>{loadingMsg}</div>
            )}
            {!loadingMsg && activeBinList.length === 0 && (
              <div style={{ fontSize: '11px', color: '#64748b', padding: '8px' }}>
                No items in this tab.
              </div>
            )}
            {activeBinList.map((m) => (
              <div
                key={m.uid}
                draggable
                onDragStart={() => setDraggedMediaUid(m.uid)}
                onDragEnd={() => setDraggedMediaUid(null)}
                onClick={() => {
                  const targetPage = pages.find(
                    (p) => p.kind === binTab && items.some((it) => it.pageId === p.id && it.sourceId === m.sourceId && it.pageNumber === m.pageNumber)
                  );
                  if (targetPage) {
                    setActivePageId(targetPage.id);
                    setSelectedPageIds([targetPage.id]);
                  }
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '7px',
                  padding: '6px',
                  borderRadius: '8px',
                  border: '1px solid #e2e8f0',
                  background: '#ffffff',
                  cursor: 'grab',
                }}
              >
                <span
                  style={{
                    width: '22px',
                    height: '22px',
                    borderRadius: '6px',
                    background: '#0f172a',
                    color: '#ffffff',
                    fontSize: '11px',
                    fontWeight: 700,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  #{m.mediaIndex}
                </span>

                <img
                  src={m.dataUrl}
                  alt={m.fileName}
                  style={{
                    width: '36px',
                    height: '46px',
                    objectFit: 'cover',
                    borderRadius: '4px',
                    border: '1px solid #cbd5e1',
                    flexShrink: 0,
                    filter: m.printType === 'bw' ? 'grayscale(100%)' : 'none',
                  }}
                />

                <div style={{ minWidth: 0, flex: 1 }}>
                  <div
                    style={{
                      fontSize: '12px',
                      fontWeight: 600,
                      color: '#0f172a',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {m.fileName}
                  </div>
                  <div style={{ fontSize: '10px', color: '#64748b' }}>
                    {m.isMultiPagePdf
                      ? `PDF ${m.pdfDocIndex} · P.${m.pageNumber}/${m.totalSourcePages}`
                      : `Click to view · Drag to add`}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* CENTER PANE: Toolbar + Draggable Page Strip (with Change Order button on hover/select) + Canvas + Floating Selection Popup */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            minWidth: 0,
            minHeight: 0,
            background: '#e2e8f0',
            fontFamily: "'Segoe UI', system-ui, -apple-system, sans-serif",
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '6px',
              padding: '6px 10px',
              background: '#f8fafc',
              borderBottom: '1px solid #cbd5e1',
              flexWrap: 'wrap',
              flexShrink: 0,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' }}>
              <button
                type="button"
                disabled={undoStack.length === 0}
                onClick={handleUndo}
                style={{ ...chipStyle(false), opacity: undoStack.length > 0 ? 1 : 0.45 }}
              >
                ↶ Undo
              </button>

              <button
                type="button"
                onClick={() => {
                  setPendingCut(null);
                  setToolMode('edit');
                }}
                title="Corners resize, middle edges crop, drag left off sheet to remove"
                style={chipStyle(toolMode === 'edit', '#2563eb')}
              >
                ✥ Move / Crop
              </button>

              <button
                type="button"
                disabled={currentPageItems.length === 0}
                onClick={() => {
                  setPendingCut(null);
                  setToolMode('line-cut');
                }}
                style={{
                  ...chipStyle(toolMode === 'line-cut', '#d97706'),
                  opacity: currentPageItems.length > 0 ? 1 : 0.45,
                }}
              >
                ✂ Line Cut
              </button>

              <button
                type="button"
                disabled={currentPageItems.length === 0}
                onClick={() => {
                  setPendingCut(null);
                  setToolMode('box-cut');
                }}
                title="Scissors rectangle cut: punches a hole out of the paper and extracts the cutout"
                style={{
                  ...chipStyle(toolMode === 'box-cut', '#7c3aed'),
                  opacity: currentPageItems.length > 0 ? 1 : 0.45,
                }}
              >
                ⬚ Scissors Box
              </button>

              <button
                type="button"
                disabled={currentPageItems.length === 0}
                onClick={() => {
                  setPendingCut(null);
                  setToolMode((m) => (m === 'freehand-cut' ? 'edit' : 'freehand-cut'));
                }}
                title="Scissors freehand cut: draw any shape to cut it out of the paper"
                style={{
                  ...chipStyle(toolMode === 'freehand-cut', '#9333ea'),
                  opacity: currentPageItems.length > 0 ? 1 : 0.45,
                }}
              >
                ✎ Scissors Draw
              </button>

              <button
                type="button"
                disabled={currentPageItems.length === 0}
                onClick={() => {
                  const pageIds = currentPageItems.map((it) => it.uid);
                  const allSelected = pageIds.length > 0 && pageIds.every((id) => selectedUids.includes(id));
                  if (allSelected) {
                    setSelectedUids([]);
                    setSelectedUid(null);
                  } else {
                    setSelectedUids(pageIds);
                    setSelectedUid(pageIds[0] ?? null);
                  }
                }}
                title="Select or deselect all items on this sheet"
                style={{
                  ...chipStyle(currentPageItems.length > 0 && currentPageItems.every((it) => selectedUids.includes(it.uid)), '#0f766e'),
                  opacity: currentPageItems.length > 0 ? 1 : 0.45,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                }}
              >
                <CheckSquare size={13} /> Select All
              </button>

              <button
                type="button"
                disabled={currentPageItems.length < 2}
                onClick={() => {
                  if (currentPageItems.length < 2) return;
                  pushUndo();
                  const count = currentPageItems.length;
                  const cols = count <= 2 ? 1 : count <= 4 ? 2 : 3;
                  const rows = Math.ceil(count / cols);
                  const sheetW = 595;
                  const sheetH = 842;
                  const pad = 22;
                  const cellW = Math.floor((sheetW - pad * (cols + 1)) / cols);
                  const cellH = Math.floor((sheetH - pad * (rows + 1)) / rows);
                  const ordered = [...currentPageItems];
                  setItems((prev) =>
                    prev.map((row) => {
                      const idx = ordered.findIndex((o) => o.uid === row.uid);
                      if (idx === -1) return row;
                      const c = idx % cols;
                      const r = Math.floor(idx / cols);
                      const scale = Math.min(cellW / Math.max(1, row.width), cellH / Math.max(1, row.height));
                      const nextW = Math.max(24, Math.round(row.width * scale));
                      const nextH = Math.max(24, Math.round(row.height * scale));
                      const nextX = Math.round(pad + c * (cellW + pad) + (cellW - nextW) / 2);
                      const nextY = Math.round(pad + r * (cellH + pad) + (cellH - nextH) / 2);
                      return { ...row, x: nextX, y: nextH ? nextY : row.y, width: nextW, height: nextH };
                    })
                  );
                  setSaveToast(`Auto-arranged ${count} items into ${cols}x${rows} grid`);
                  window.setTimeout(() => setSaveToast(''), 2200);
                }}
                title="Auto-arrange all items on this page into a clean print grid"
                style={{
                  ...chipStyle(false),
                  opacity: currentPageItems.length >= 2 ? 1 : 0.45,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                }}
              >
                <LayoutGrid size={13} /> Auto-Grid
              </button>

              {selectedUid && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      pushUndo();
                      setItems((prev) => {
                        const target = prev.find((r) => r.uid === selectedUid);
                        if (!target) return prev;
                        return [...prev.filter((r) => r.uid !== selectedUid), target];
                      });
                    }}
                    title="Bring selected item to front"
                    style={{ ...chipStyle(false), display: 'inline-flex', alignItems: 'center', gap: '3px' }}
                  >
                    <ArrowUpToLine size={13} /> Front
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      pushUndo();
                      setItems((prev) => {
                        const target = prev.find((r) => r.uid === selectedUid);
                        if (!target) return prev;
                        return [target, ...prev.filter((r) => r.uid !== selectedUid)];
                      });
                    }}
                    title="Send selected item to back"
                    style={{ ...chipStyle(false), display: 'inline-flex', alignItems: 'center', gap: '3px' }}
                  >
                    <ArrowDownToLine size={13} /> Back
                  </button>
                </>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '12px' }}>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.35, Number((z - 0.08).toFixed(2))))}
                style={chipStyle(false)}
              >
                −
              </button>
              <button type="button" onClick={() => setZoom(0.54)} title="Reset to Fit view" style={{ background: 'transparent', border: 'none', fontWeight: 700, color: '#0f766e', cursor: 'pointer', padding: '0 3px' }}>{Math.round(zoom * 100)}%</button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(1.4, Number((z + 0.08).toFixed(2))))}
                style={chipStyle(false)}
              >
                +
              </button>
            </div>
          </div>

          <div
            style={{
              flex: 1,
              minHeight: 0,
              display: 'flex',
              alignItems: 'stretch',
              position: 'relative',
              overflow: 'hidden',
            }}
          >
            {/* Left Draggable Page Thumbnail Strip */}
            <div
              onMouseLeave={() => setHoveredDockPage(null)}
              style={{
                width: '62px',
                background: '#cbd5e1',
                borderRight: '1px solid #94a3b8',
                padding: '8px 4px',
                overflowY: 'auto',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '6px',
                flexShrink: 0,
              }}
            >
              {visiblePages.map((p) => {
                const pItem = items.find((x) => x.pageId === p.id);
                const isActive = p.id === activePage?.id;

                return (
                  <button
                    key={p.id}
                    type="button"
                    draggable
                    onDragStart={() => setDraggedPageId(p.id)}
                    onDragEnd={() => setDraggedPageId(null)}
                    onClick={() => {
                      togglePageSelect(p.id, false);
                      setPinnedDockPageId((curr) => (curr === p.id ? null : p.id));
                    }}
                    onMouseEnter={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const parentRect = e.currentTarget.parentElement?.getBoundingClientRect();
                      const relTop = parentRect ? Math.max(8, Math.min(rect.top - parentRect.top, 230)) : 16;
                      setHoveredDockPage({ page: p, topPx: relTop });
                    }}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (draggedPageId && draggedPageId !== p.id) {
                        handleReorderWorkspacePage(draggedPageId, p.id);
                        setDraggedPageId(null);
                        return;
                      }
                      if (draggedMediaUid) {
                        handleDropMediaToPage(draggedMediaUid, p.id, true);
                        setDraggedMediaUid(null);
                      }
                    }}
                    style={{
                      width: '40px',
                      height: '40px',
                      padding: '2px',
                      borderRadius: '7px',
                      border: isActive ? '2px solid #2563eb' : '1px solid #64748b',
                      background: p.skipPrint ? '#fee2e2' : '#ffffff',
                      opacity: p.skipPrint ? 0.65 : 1,
                      cursor: 'grab',
                      position: 'relative',
                      overflow: 'hidden',
                      flexShrink: 0,
                    }}
                  >
                    {pItem ? (
                      <img
                        src={pItem.dataUrl}
                        alt={`P${p.number}`}
                        style={{
                          width: '100%',
                          height: '100%',
                          objectFit: 'cover',
                          borderRadius: '4px',
                        }}
                      />
                    ) : (
                      <div
                        style={{
                          width: '100%',
                          height: '100%',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '11px',
                          fontWeight: 700,
                          color: '#334155',
                        }}
                      >
                        {p.number}
                      </div>
                    )}
                    <span
                      style={{
                        position: 'absolute',
                        bottom: '1px',
                        right: '2px',
                        fontSize: '9px',
                        fontWeight: 800,
                        background: 'rgba(15,23,42,0.82)',
                        color: '#ffffff',
                        padding: '0 3px',
                        borderRadius: '3px',
                      }}
                    >
                      {p.number}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Large Hanging Rope Preview + Change Order Controls */}
            {activeDockPage && (
              <div
                className="printqr-hanging-card"
                style={{
                  position: 'absolute',
                  left: '68px',
                  top: `${activeDockTopPx}px`,
                  zIndex: 35,
                  pointerEvents: 'auto',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                }}
              >
                <svg width="235" height="20" style={{ display: 'block', pointerEvents: 'none' }}>
                  <line x1="14" y1="0" x2="48" y2="20" stroke="#475569" strokeWidth="2.2" />
                  <line x1="14" y1="6" x2="186" y2="20" stroke="#475569" strokeWidth="2.2" />
                  <circle cx="48" cy="18" r="3" fill="#0f172a" />
                  <circle cx="186" cy="18" r="3" fill="#0f172a" />
                </svg>

                <div
                  style={{
                    width: '235px',
                    background: '#ffffff',
                    border: '2px solid #0f172a',
                    borderRadius: '10px',
                    padding: '8px',
                    boxShadow: '0 14px 32px rgba(15, 23, 42, 0.28)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '6px',
                  }}
                >
                  <div
                    style={{
                      fontSize: '11px',
                      fontWeight: 800,
                      color: '#0f172a',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <span>Page #{activeDockPage.number}</span>
                    <div style={{ display: 'flex', gap: '4px' }}>
                      <button
                        type="button"
                        onClick={() => handleMovePage(activeDockPage.id, -1)}
                        style={{ ...chipStyle(false), padding: '2px 6px', fontSize: '10px' }}
                      >
                        Change Order ↑
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMovePage(activeDockPage.id, 1)}
                        style={{ ...chipStyle(false), padding: '2px 6px', fontSize: '10px' }}
                      >
                        ↓
                      </button>
                      {pinnedDockPageId && (
                        <button
                          type="button"
                          onClick={() => setPinnedDockPageId(null)}
                          style={{ ...chipStyle(true, '#ef4444'), padding: '2px 5px', fontSize: '10px' }}
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  </div>

                  <div
                    style={{
                      width: '100%',
                      height: '255px',
                      background: '#f8fafc',
                      border: '1px solid #cbd5e1',
                      borderRadius: '6px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      overflow: 'hidden',
                    }}
                  >
                    {dockPageItems[0] ? (
                      <img
                        src={dockPageItems[0].dataUrl}
                        alt={`Page ${activeDockPage.number}`}
                        style={{
                          maxWidth: '100%',
                          maxHeight: '100%',
                          objectFit: 'contain',
                          filter: dockPageItems[0].printType === 'bw' ? 'grayscale(100%)' : 'none',
                        }}
                      />
                    ) : (
                      <span style={{ fontSize: '12px', color: '#64748b' }}>Empty Page</span>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Canvas Scroll Area */}
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (draggedMediaUid && activePage) {
                  handleDropMediaToPage(draggedMediaUid, activePage.id, true);
                  setDraggedMediaUid(null);
                }
              }}
              style={{
                flex: 1,
                overflow: 'auto',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'flex-start',
                padding: '28px 36px 42px',
                gap: '8px',
              }}
            >
              {pendingCut && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    fontSize: '12px',
                    background: '#ffffff',
                    border: '1px solid #7c3aed',
                    padding: '4px 10px',
                    borderRadius: '8px',
                    boxShadow: '0 2px 8px rgba(0,0,0,0.12)',
                  }}
                >
                  <span style={{ fontWeight: 600 }}>Scissors cutout:</span>
                  <button
                    type="button"
                    onClick={handleConfirmCutKeep}
                    style={chipStyle(true, '#10b981')}
                  >
                    ✓ Keep Cutout Piece
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmCutDiscard}
                    style={chipStyle(true, '#ef4444')}
                  >
                    ✕ Cut Hole &amp; Discard Scrap
                  </button>
                </div>
              )}

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  fontSize: '11px',
                  fontWeight: 700,
                  color: '#0f172a',
                  background: '#ffffff',
                  border: '1px solid #cbd5e1',
                  borderRadius: '999px',
                  padding: '3px 12px',
                }}
              >
                <span>
                  {binTab === 'image' ? 'Image' : 'PDF'} Page #{activePage?.number ?? 1}
                  {activePage?.skipPrint ? ' (Skipped from Print)' : ''}
                </span>
                <span style={{ color: '#64748b' }}>
                  · Items:{' '}
                  {currentPageItems.length > 0
                    ? currentPageItems.map((x) => `#${x.mediaIndex}`).join(', ')
                    : 'Empty page'}
                </span>
              </div>

              <div
                style={{
                  position: 'relative',
                  boxShadow: '0 8px 24px rgba(15,23,42,0.18)',
                  background: '#ffffff',
                }}
              >
                <div ref={stageHostRef} />

                {/* Floating Quick-Edit Popup Directly Beside Selected Item / Cutout */}
                {selectedItem && floatingPopupPos && (
                  <div
                    style={{
                      position: 'absolute',
                      left: `${floatingPopupPos.leftPx}px`,
                      top: `${floatingPopupPos.topPx}px`,
                      zIndex: 25,
                      width: '235px',
                      background: 'rgba(15, 23, 42, 0.94)',
                      color: '#f8fafc',
                      borderRadius: '10px',
                      padding: '8px',
                      boxShadow: '0 10px 25px rgba(15, 23, 42, 0.35)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '8px',
                      fontSize: '13px',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong>Item #{selectedItem.mediaIndex} Tools</strong>
                      <button
                        type="button"
                        onClick={() => setSelectedUid(null)}
                        style={{
                          background: 'transparent',
                          border: 'none',
                          color: '#cbd5e1',
                          cursor: 'pointer',
                          fontWeight: 700,
                        }}
                      >
                        ✕
                      </button>
                    </div>

                    <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        onClick={() =>
                          updateSelected({
                            printType: selectedItem.printType === 'bw' ? 'color' : 'bw',
                            dataUrl:
                              selectedItem.printType === 'bw'
                                ? selectedItem.originalDataUrl || selectedItem.dataUrl
                                : selectedItem.dataUrl,
                          })
                        }
                        style={{ ...chipStyle(true, '#2563eb'), fontSize: '12px', padding: '6px 9px' }}
                      >
                        {selectedItem.printType === 'bw' ? 'Restore Colour' : 'Set B&W'}
                      </button>

                      <button
                        type="button"
                        onClick={() => updateSelected({ skipPrint: !selectedItem.skipPrint })}
                        style={{
                          ...chipStyle(Boolean(selectedItem.skipPrint), '#d97706'),
                          fontSize: '10px',
                          padding: '4px 6px',
                        }}
                      >
                        {selectedItem.skipPrint ? 'Include Print' : "Don't Print"}
                      </button>

                      <button
                        type="button"
                        onClick={() => updateSelected({ rotation: (selectedItem.rotation + 90) % 360 })}
                        style={{ ...chipStyle(false), fontSize: '12px', padding: '6px 9px' }}
                      >
                        ↻ 90°
                      </button>

                      <button
                        type="button"
                        onClick={handleDuplicateSelected}
                        style={{ ...chipStyle(false), fontSize: '12px', padding: '6px 9px' }}
                      >
                        ⧉ Copy
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          if (selectedUids.length > 1) {
                            pushUndo();
                            setItems((prev) => prev.filter((row) => !selectedUids.includes(row.uid)));
                            setSelectedUids([]);
                            setSelectedUid(null);
                          } else {
                            handleRemoveSelectedItem();
                          }
                        }}
                        style={{ ...chipStyle(true, '#ef4444'), fontSize: '12px', padding: '6px 9px' }}
                      >
                        ↳ ✕ Delete{selectedUids.length > 1 ? ` (${selectedUids.length})` : ''}
                      </button>
                      <button
                        type="button"
                        onClick={() => setMultiSelectMode((m) => !m)}
                        style={{ ...chipStyle(multiSelectMode, '#0284c7'), fontSize: '12px', padding: '6px 9px' }}
                      >
                        {multiSelectMode ? 'Multi: ON' : 'Multi-Select'}
                      </button>
                    </div>

                    <label style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                      <span>Brightness: {Math.round((selectedItem.brightness ?? 0) * 100)}%</span>
                      <input
                        type="range"
                        min={-0.5}
                        max={0.5}
                        step={0.05}
                        value={selectedItem.brightness ?? 0}
                        onChange={(e) => updateSelected({ brightness: Number(e.target.value) })}
                      />
                    </label>

                    <label style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                      <span>Contrast: {selectedItem.contrast ?? 0}</span>
                      <input
                        type="range"
                        min={-40}
                        max={40}
                        step={5}
                        value={selectedItem.contrast ?? 0}
                        onChange={(e) => updateSelected({ contrast: Number(e.target.value) })}
                      />
                    </label>
                  </div>
                )}

                {draftBox && (
                  <div
                    style={{
                      position: 'absolute',
                      left: `${draftBox.x * zoom}px`,
                      top: `${draftBox.y * zoom}px`,
                      width: `${draftBox.w * zoom}px`,
                      height: `${draftBox.h * zoom}px`,
                      border: '2px dashed #7c3aed',
                      background: 'rgba(124, 58, 237, 0.14)',
                      pointerEvents: 'none',
                    }}
                  />
                )}

                {(draftLine || draftPoly.length >= 4) && (
                  <svg
                    style={{
                      position: 'absolute',
                      inset: 0,
                      width: `${activePaper.width * zoom}px`,
                      height: `${activePaper.height * zoom}px`,
                      pointerEvents: 'none',
                    }}
                  >
                    {draftLine && (
                      <line
                        x1={draftLine.x1 * zoom}
                        y1={draftLine.y1 * zoom}
                        x2={draftLine.x2 * zoom}
                        y2={draftLine.y2 * zoom}
                        stroke="#dc2626"
                        strokeWidth={2.5}
                        strokeDasharray="6 3"
                      />
                    )}
                    {draftPoly.length >= 4 && (
                      <polyline
                        fill="rgba(147, 51, 234, 0.14)"
                        stroke="#9333ea"
                        strokeWidth={2.5}
                        points={draftPoly
                          .map((v) => v * zoom)
                          .reduce<string[]>((acc, val, i, arr) => {
                            if (i % 2 === 0 && i + 1 < arr.length) {
                              acc.push(`${val},${arr[i + 1]}`);
                            }
                            return acc;
                          }, [])
                          .join(' ')}
                      />
                    )}
                  </svg>
                )}

                {pendingCut && (
                  <div
                    style={{
                      position: 'absolute',
                      left: `${pendingCut.x * zoom}px`,
                      top: `${pendingCut.y * zoom}px`,
                      width: `${pendingCut.width * zoom}px`,
                      height: `${pendingCut.height * zoom}px`,
                      border: '2px solid #7c3aed',
                      background: 'rgba(124, 58, 237, 0.12)',
                      pointerEvents: 'none',
                    }}
                  />
                )}
              </div>

              <button
                type="button"
                onClick={handleAddPage}
                style={chipStyle(true, '#3b82f6')}
              >
                + Add Page Below Page {activePage?.number ?? 1}
              </button>
            </div>
          </div>
        </div>

        {/* RIGHT PANE: Counter Calculator */}
        <div
          style={{
            background: '#ffffff',
            borderLeft: '1px solid #cbd5e1',
            padding: '10px 12px',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
            overflowY: 'auto',
          }}
        >
          <div
            style={{
              fontSize: '13px',
              fontWeight: 700,
              color: '#0f172a',
              borderBottom: '1px solid #e2e8f0',
              paddingBottom: '6px',
            }}
          >
            Counter Calculator ({activePaper.label})
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: '6px',
              background: '#f8fafc',
              padding: '8px',
              borderRadius: '8px',
              border: '1px solid #e2e8f0',
              fontSize: '12px',
            }}
          >
            <div>
              <div style={{ color: '#64748b', fontSize: '11px' }}>Items Counted</div>
              <div style={{ fontWeight: 700, fontSize: '15px', color: '#0f172a' }}>{calc.totalPages}</div>
            </div>
            <div>
              <div style={{ color: '#64748b', fontSize: '11px' }}>Active Pages</div>
              <div style={{ fontWeight: 700, fontSize: '15px', color: '#0f172a' }}>{calc.sheetsNeeded}</div>
            </div>
            <div>
              <div style={{ color: '#64748b', fontSize: '11px' }}>B&amp;W</div>
              <div style={{ fontWeight: 600, color: '#0f172a' }}>{calc.bwPages}</div>
            </div>
            <div>
              <div style={{ color: '#64748b', fontSize: '11px' }}>Colour</div>
              <div style={{ fontWeight: 600, color: '#0f172a' }}>{calc.colorPages}</div>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', fontSize: '12px' }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
              <span style={{ color: '#475569', fontSize: '11px' }}>B&amp;W ₹</span>
              <input
                type="number"
                min={0}
                step="0.5"
                value={bwPrice}
                onChange={(e) => setBwPrice(Math.max(0, Number(e.target.value) || 0))}
                style={{ width: '100%', padding: '5px 7px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
              />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
              <span style={{ color: '#475569', fontSize: '11px' }}>Colour ₹</span>
              <input
                type="number"
                min={0}
                step="0.5"
                value={colorPrice}
                onChange={(e) => setColorPrice(Math.max(0, Number(e.target.value) || 0))}
                style={{ width: '100%', padding: '5px 7px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
              />
            </label>
          </div>

<div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '8px', borderTop: '1px solid #e2e8f0', gap: '8px' }}><label style={{ fontWeight: 700, color: '#0f172a', fontSize: '14px' }}>Total (₹):</label><input type="number" min="0" step="1" defaultValue={Number(calc.estimatedTotal.toFixed(2))} key={calc.estimatedTotal.toFixed(2)} id="pq-editable-total-input" style={{ width: '110px', padding: '6px 8px', borderRadius: '6px', border: '1px solid #94a3b8', fontWeight: 800, fontSize: '15px', color: '#047857' }} /></div>

          {onApplyTotal && (
            <button
              type="button"
              onClick={() => { const el = document.getElementById('pq-editable-total-input') as HTMLInputElement | null; const val = el ? Number(el.value) : Number(calc.estimatedTotal.toFixed(2)); onApplyTotal(Number.isFinite(val) && val >= 0 ? Number(val.toFixed(2)) : Number(calc.estimatedTotal.toFixed(2))); }}
              style={{
                width: '100%',
                padding: '8px 10px',
                borderRadius: '8px',
                border: 'none',
                background: '#2563eb',
                color: '#ffffff',
                fontWeight: 700,
                fontSize: '12px',
                cursor: 'pointer',
              }}
            >
              Apply ₹{calc.estimatedTotal.toFixed(2)} to Order
            </button>
          )}

          {currentPageItems.length >= 2 && (
            <div
              style={{
                paddingTop: '8px',
                borderTop: '1px solid #e2e8f0',
                fontSize: '11px',
                display: 'flex',
                flexDirection: 'column',
                gap: '5px',
              }}
            >
              <div style={{ fontWeight: 700, color: '#0f172a' }}>
                Page #{activePage?.number} Items ({currentPageItems.length})
              </div>
              <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap' }}>
                <button type="button" onClick={() => handleArrangePageItems('side')} style={chipStyle(false)}>
                  Side-by-Side
                </button>
                <button type="button" onClick={() => handleArrangePageItems('stack')} style={chipStyle(false)}>
                  Top-Bottom
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
export default PrintStudio;
