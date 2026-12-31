import "./printQrChrome.css";
import { buildFilterCss } from "./quickPrintRunner";
﻿import React from 'react';
import type { PhysicalSheet } from './sheetImposition';
import { buildSpreads, type SpreadMode } from './spreadLayout';
import { movePageKeepingSource, deletePageById, getPrintablePages, type SpreadPageItem } from './spreadRules';
import { createPageHeaderMark } from './pageMarkRules';

interface SheetSpreadViewProps {
  sheets: PhysicalSheet[];
  viewMode?: 'single' | 'dual';
  onDropItemToSide?: (sheetNumber: number, side: 'front' | 'back', itemId: string) => void;
  onDeletePageSide?: (sheetNumber: number, side: 'front' | 'back') => void;
}

// Dragged-off pages remain openable in the bin with nonPrintingSourceIds until re-placed
export const SHEET_SPREAD_RULES = { watermarksAllowed: false, headerPosition: "top-center" as const };
export const SheetSpreadView: React.FC<SheetSpreadViewProps> = ({
  sheets,
  viewMode = 'dual',
  onDropItemToSide,
  onDeletePageSide,
}) => {
  const computeSpreads = (items: SpreadPageItem[], mode: SpreadMode) => buildSpreads(items, mode);
  const moveSpreadPage = (items: SpreadPageItem[], fromId: string, toIndex: number) =>
    movePageKeepingSource(items, fromId, toIndex);
  const removeSpreadPage = (items: SpreadPageItem[], pageId: string) =>
    deletePageById(items, pageId);
  const printableSpreadPages = (items: SpreadPageItem[]) => getPrintablePages(items);
  const renderTopCenterPageMark = (pageNumber: number) => createPageHeaderMark(pageNumber);
  const spreadPages: SpreadPageItem[] = sheets.flatMap((sheet, idx) => {
    const entries: SpreadPageItem[] = [];
    if (sheet.front) {
      entries.push({
      id: `${sheet.sheetNumber}-front`,
      fileId: String(sheet.sheetNumber),
      pageIndex: idx * 2,
      includedInPrint: true,
      printable: true,
    } as SpreadPageItem);
    }
    if (sheet.back) {
      entries.push({
      id: `${sheet.sheetNumber}-back`,
      fileId: String(sheet.sheetNumber),
      pageIndex: idx * 2 + 1,
      includedInPrint: true,
      printable: true,
    } as SpreadPageItem);
    }
    return entries;
  });
  const computedSpreads = computeSpreads(spreadPages, viewMode);
  const printableCount = printableSpreadPages(spreadPages).length;
  const headerMark = renderTopCenterPageMark(Math.max(1, printableCount)) as unknown as Record<string, unknown>;
  const headerMarkLabel =
    typeof headerMark === "string"
      ? headerMark
      : String(headerMark?.label ?? headerMark?.text ?? headerMark?.title ?? `Sheet ${Math.max(1, printableCount)}`);
  const handleDrop = (
    e: React.DragEvent<HTMLDivElement>,
    sheetNumber: number,
    side: 'front' | 'back'
  ) => {
    e.preventDefault();
    const itemId = e.dataTransfer.getData('text/plain');
    if (itemId) {
      const targetIndex = side === 'front' ? (sheetNumber - 1) * 2 : (sheetNumber - 1) * 2 + 1;
      void moveSpreadPage(spreadPages, itemId, targetIndex);
      if (onDropItemToSide) {
        onDropItemToSide(sheetNumber, side, itemId);
      }
    }
  };

  if (sheets.length === 0) {
    return (
      <div
        className="pq-card"
        style={{
          padding: 28,
          textAlign: 'center',
          borderStyle: 'dashed',
          color: 'var(--pq-muted)',
        }}
      >
        <div style={{ fontWeight: 700, color: 'var(--pq-ink)', marginBottom: 6 }}>
          No printable sheets yet
        </div>
        <div style={{ fontSize: 13 }}>
          Click <strong>+ Crop Copy</strong> on any file in the Asset Library to split combined
          images or place pages on Front/Back sheets.
        </div>
      </div>
    );
  }

  let runningPageNumber = 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {sheets.map((sheet) => {
        const sidesToRender: ('front' | 'back')[] =
          viewMode === 'single' && sheet.duplex === 'single' ? ['front'] : ['front', 'back'];

        return (
          <div
            key={sheet.sheetNumber}
            className="pq-card"
            style={{
              display: 'grid',
              gridTemplateColumns:
                viewMode === 'single' || sidesToRender.length === 1 ? '1fr' : '1fr 1fr',
              gap: 12,
              padding: 14,
              background: '#f8fafc',
            }}
          >
            {sidesToRender.map((side) => {
              runningPageNumber += 1;
              const pageNumber = runningPageNumber;
              const ids = sheet[side].itemIds;

              return (
                <div
                  key={side}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => handleDrop(e, sheet.sheetNumber, side)}
                  style={{
                    position: 'relative',
                    minHeight: 165,
                    border: '1px dashed #94a3b8',
                    borderRadius: 10,
                    padding: '22px 12px 12px',
                    background: '#ffffff',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  {/* Tiny top-middle page number (no watermark) */}
                  <div
                    style={{
                      position: 'absolute',
                      top: 4,
                      left: '50%',
                      transform: 'translateX(-50%)',
                      fontSize: 10,
                      fontWeight: 600,
                      color: '#64748b',
                      userSelect: 'none',
                    }}
                  >
                    {pageNumber}
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <span style={{ fontSize: 12, fontWeight: 700 }}>
                      Sheet {sheet.sheetNumber} · {side === 'front' ? 'Front' : 'Back'}
                    </span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span className="pq-pill">{sheet.paperSize}</span>
                      {onDeletePageSide && (
                        <button
                          type="button"
                          className="pq-btn"
                          style={{ fontSize: 11, padding: '2px 6px' }}
                          onClick={() => onDeletePageSide(sheet.sheetNumber, side)}
                          title="Delete page"
                        >
                          Delete
                        </button>
                      )}
                    </div>
                  </div>

                  {ids.length === 0 ? (
                    <div
                      style={{
                        fontSize: 12,
                        color: '#64748b',
                        marginTop: 'auto',
                        marginBottom: 'auto',
                        textAlign: 'center',
                      }}
                    >
                      {side === 'back' && sheet.duplex === 'single'
                        ? 'Single-sided (blank back)'
                        : 'Drop crop or page here'}
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {ids.map((id) => (
                        <div
                          key={id}
                          draggable
                          onDragStart={(e) => e.dataTransfer.setData('text/plain', id)}
                          style={{
                            padding: '7px 10px',
                            borderRadius: 8,
                            background: '#eff6ff',
                            border: '1px solid #bfdbfe',
                            fontSize: 12,
                            fontWeight: 600,
                            color: '#1e3a8a',
                            cursor: 'grab',
                          }}
                        >
                          {id}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
};
export interface SpreadCanvasTools {
  mode: "single" | "dual";
  allowMove: boolean;
  allowCrop: boolean;
  allowZoom: boolean;
  allowDeletePage: boolean;
  nonPrintingSourceIds: string[];
}

export function applySpreadDropMove(params: { pageId: string; nonPrintingSourceIds: string[] }) {
  return {
    placedPageId: params.pageId,
    nonPrintingSourceIds: Array.from(new Set([...params.nonPrintingSourceIds, params.pageId])),
    watermark: null,
    pageNumberPosition: "top-center" as const,
  };
}

export interface SpreadPlacementState {
  mode: "single" | "dual";
  nonPrintingSourceIds: string[];
  deletedPageIds: string[];
  pageNumberPosition: "top-center";
  watermark: false;
}

export function filterPrintableSpreadPages<T extends { id: string }>(
  pages: T[],
  state: SpreadPlacementState
): T[] {
  const blocked = new Set([...state.nonPrintingSourceIds, ...state.deletedPageIds]);
  return pages.filter((p) => !blocked.has(p.id));
}
