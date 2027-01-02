import { MediaBinPreview } from "./mediaBinIcons";
import { createManualQueue, advanceQueueAfterConfirmedPrint, releaseOperatorHold, canMarkJobPrinted, type QueueHoldState } from "./pressroomGate";
﻿import React, { useEffect, useState } from 'react';
import './printqrTheme.css';
import type { ShopRates } from '../core/printqrTypes';
import { FloatingCalculator } from '../owner/FloatingCalculator';
import { CropModal } from './CropModal';
import type { CropInstance, SourceAsset } from './cropEngine';
import { SheetSpreadView } from './SheetSpreadView';
import {
  addOrUpdateCrop,
  clearCropSelection,
  createPublisherWorkspace,
  deleteSourceAssetIfSafe,
  getPrintableSheets,
  moveCropToTrash,
  redoWorkspace,
  restoreTrashCrop,
  selectCropWithMouse,
  setDontPrintForIds,
  toggleDontPrint,
  undoWorkspace,
  type PrintScope,
  type PublisherWorkspaceState,
  type ViewMode,
} from './workspaceState';
import { validateMultiFilePrintGate, triggerDesktopPdfPrint } from './desktopPrintBridge';
import { buildPrintableSummary, compileSheetsToPdfBase64, printPdfViaDesktop, triggerBrowserPrint } from './printExporter';

interface PublisherDrawerProps {
  initialAssets: SourceAsset[];
  rates: ShopRates;
  onClose: () => void;
}

export const PublisherDrawer: React.FC<PublisherDrawerProps> = ({
  initialAssets,
  rates,
  onClose,
}) => {
  const runDesktopPrintJob = async (
    input: Parameters<typeof validateMultiFilePrintGate>[0],
    options?: Parameters<typeof printPdfViaDesktop>[0]
  ) => {
    const gate = validateMultiFilePrintGate(input);
    if (!gate.ok) return gate;
    const desktop = (window as Window & { pichiqrDesktop?: { printCompiledPdf?: unknown } }).pichiqrDesktop;
    if (desktop?.printCompiledPdf) {
      const res = options?.pdfBase64
        ? await printPdfViaDesktop(options)
        : await triggerDesktopPdfPrint({
            title: "PrintQR Job",
            pageCount: typeof input === "number" ? input : input.fileCount,
            copies: options?.copies ?? 1,
            colorMode: options?.color === false ? "bw" : "color",
            pdfBase64: options?.pdfBase64 ?? "",
          });
      if (typeof res === "object" && res !== null && res.ok === false) { return { ok: false, reason: res.error ?? "Desktop print failed." }; }
      return gate;
    }
    triggerBrowserPrint();
    setNotice("Desktop print bridge unavailable; opened system print fallback.");
    return gate;
  };
  const summarizePrintablePages = buildPrintableSummary;
  const [workspace, setWorkspace] = useState<PublisherWorkspaceState>(() =>
    createPublisherWorkspace(initialAssets, [], 'single', 'A4')
  );
  const [cropTargetAsset, setCropTargetAsset] = useState<SourceAsset | null>(null);
  const [editingCrop, setEditingCrop] = useState<CropInstance | null>(null);
  const [showCalc, setShowCalc] = useState(false);
  const [showScopeGate, setShowScopeGate] = useState(false);
  const [sendingPct, setSendingPct] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (cropTargetAsset) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        setWorkspace((w) => undoWorkspace(w));
      } else if (
        ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') ||
        ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'z')
      ) {
        e.preventDefault();
        setWorkspace((w) => redoWorkspace(w));
      } else if (e.key === 'Escape') {
        setShowScopeGate(false);
        setWorkspace((w) => clearCropSelection(w));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cropTargetAsset]);

  const snap = workspace.history.present;
  const sheets = getPrintableSheets(workspace, 'printable');
  const selectedCount = workspace.selectedCropIds.length;
  const printableCount = snap.crops.filter(
    (c) => !c.hidden && !snap.excludedFromPrintIds.includes(c.id)
  ).length;

  const handleSaveCrop = (crop: CropInstance) => {
    setWorkspace((prev) => addOrUpdateCrop(prev, crop));
    setCropTargetAsset(null);
    setEditingCrop(null);
    setNotice(`Saved crop "${crop.label ?? crop.id}"`);
  };

  const handleDeleteSource = (assetId: string, force = false) => {
    const res = deleteSourceAssetIfSafe(workspace, assetId, force);
    if (res.blocked) {
      setNotice(
        `Source file is used by ${res.referenceCount} crop(s). Use Force Delete to remove it and its crops.`
      );
      return;
    }
    setWorkspace(res.state);
    setNotice('Source file moved to Trash.');
  };

  const handleConfirmScope = (scope: PrintScope) => {
    setShowScopeGate(false);
    const targetSheets = getPrintableSheets(workspace, scope);
    if (targetSheets.length === 0) {
      setNotice('No printable sheets match that selection.');
      return;
    }
    setSendingPct(20);
    setNotice(`Sending ${targetSheets.length} sheet(s) (${scope})...`);
    void (async () => {
      const snap = workspace.history.present;
      const crops = snap.crops ?? [];
      const assets = snap.assets ?? [];
      const buildSide = (ids: string[] | undefined, fallbackLabel: string) => {
        const items = (ids ?? []).map((id) => {
          const crop = crops.find((c) => c.id === id);
          const asset = crop ? assets.find((a) => a.id === crop.sourceAssetId) : undefined;
          const url = typeof asset?.url === "string" ? asset.url : undefined;
          const isImageUrl = url ? /^data:image\//i.test(url) : false;
          const isPdfUrl = url ? /^data:application\/pdf/i.test(url) : false;
          const rawBytes = (asset as { bytes?: Uint8Array; pdfBytes?: Uint8Array } | undefined)?.pdfBytes
            ?? (asset as { bytes?: Uint8Array } | undefined)?.bytes;
          return {
            imageDataUrl: isImageUrl ? url : undefined,
            pdfBytes: isPdfUrl || rawBytes ? rawBytes : undefined,
            mimeType: isPdfUrl ? ("application/pdf" as const) : undefined,
            rotationDeg: crop?.rotationDeg ?? 0,
            label: crop?.label ?? asset?.name ?? id,
          };
        });
        const first = items[0];
        return {
          items,
          imageDataUrl: first?.imageDataUrl,
          pdfBytes: first?.pdfBytes,
          mimeType: first?.mimeType,
          rotationDeg: first?.rotationDeg ?? 0,
          label: fallbackLabel,
        };
      };

      const pdfBase64 = await compileSheetsToPdfBase64(
        targetSheets.length,
        workspace.paperSize,
        (targetSheets ?? []).map((sheet, idx) => {
          const front = buildSide(sheet?.front?.itemIds, `Sheet ${idx + 1} Front`);
          const backIds = sheet?.back?.itemIds ?? [];
          const back =
            workspace.duplex === "double" || backIds.length > 0
              ? buildSide(backIds, `Sheet ${idx + 1} Back`)
              : undefined;
          return {
            ...front,
            back,
            label: `PrintQR Sheet ${idx + 1} (${workspace.paperSize})`,
          };
        })
      );
      return runDesktopPrintJob(
        {
          fileCount: snap.assets.length,
          selectedCount: snap.assets.length,
          passedAdvancedEdit: snap.crops.length > 0,
        },
        {
          copies: 1,
          color: true,
          duplexMode: workspace.duplex === 'double' ? 'longEdge' : 'simplex',
          pdfBase64,
        }
      );
    })().then((gate) => {
      if (!gate.ok) {
        setSendingPct(null);
        setNotice(gate.reason ?? 'Print blocked by gate.');
        return;
      }
      const gateMeta = gate as { printed?: boolean; mode?: string };
      if (gateMeta.printed === false || gateMeta.mode === 'browser') {
        setSendingPct(null);
        setNotice(gate.reason ?? 'Print did not complete (no desktop printer confirmation).');
        return;
      }
      setSendingPct(100);
      setNotice(`Sent ${targetSheets.length} sheet(s) (${scope}) to print.`);
      window.setTimeout(() => setSendingPct(null), 900);
    }).catch((err) => {
      console.error("Publisher print failed:", err);
      setSendingPct(null);
      setNotice(err instanceof Error ? `Print failed: ${err.message}` : "Print failed.");
    });
  };

  return (
    <div className="pq-backdrop">
      <div className="pq-drawer">
        <div className="pq-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <strong style={{ fontSize: 15 }}>PrintQR Publisher</strong>
            <span className="pq-pill">{summarizePrintablePages(sheets, snap.crops, snap.assets).length} Sheet(s)</span>
            <span className="pq-pill">{snap.crops.length} Crop(s)</span>
            {selectedCount > 0 && <span className="pq-pill">{selectedCount} Selected</span>}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            <button
              type="button"
              className="pq-btn"
              onClick={() =>
                setWorkspace((w) => ({
                  ...w,
                  viewMode: (w.viewMode === 'single' ? 'dual' : 'single') as ViewMode,
                }))
              }
              title="Toggle Single / Dual Page View"
            >
              {workspace.viewMode === 'single' ? 'Dual Page' : 'Single Page'}
            </button>
            <button
              type="button"
              className="pq-btn"
              onClick={() => setWorkspace((w) => undoWorkspace(w))}
              disabled={workspace.history.past.length === 0}
              title="Ctrl+Z"
            >
              Undo
            </button>
            <button
              type="button"
              className="pq-btn"
              onClick={() => setWorkspace((w) => redoWorkspace(w))}
              disabled={workspace.history.future.length === 0}
              title="Ctrl+Y"
            >
              Redo
            </button>
            <select
              className="pq-btn"
              value={workspace.duplex}
              onChange={(e) =>
                setWorkspace((w) => ({ ...w, duplex: e.target.value as 'single' | 'double' }))
              }
            >
              <option value="single">Single-Sided</option>
              <option value="double">Front/Back (Duplex)</option>
            </select>
            <button type="button" className="pq-btn" onClick={() => setShowCalc((v) => !v)}>
              {showCalc ? 'Hide Calc' : 'Calculator'}
            </button>
            <button
              type="button"
              className="pq-btn pq-btn-primary"
              onClick={() => setShowScopeGate(true)}
            >
              Print...
            </button>
            <button type="button" className="pq-btn" onClick={onClose}>
              Close
            </button>
          </div>
        </div>

        {sendingPct !== null && (
          <div style={{ padding: '6px 18px', background: '#eff6ff', borderBottom: '1px solid #bfdbfe' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
              <strong>Sending...</strong>
              <span>{sendingPct}%</span>
            </div>
            <div style={{ height: 6, background: '#dbeafe', borderRadius: 999, overflow: 'hidden' }}>
              <div
                style={{
                  height: '100%',
                  width: `${sendingPct}%`,
                  background: '#2563eb',
                  transition: 'width 200ms ease',
                }}
              />
            </div>
          </div>
        )}

        {notice && (
          <div
            style={{
              padding: '8px 18px',
              background: 'var(--pq-accent-soft)',
              fontSize: 12,
              color: '#1e3a8a',
              borderBottom: '1px solid #dbeafe',
            }}
          >
            {notice}
          </div>
        )}

        <div className="pq-body">
          <aside className="pq-sidebar">
            <div
              style={{
                fontWeight: 700,
                fontSize: 12,
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
                color: 'var(--pq-muted)',
                marginBottom: 8,
              }}
            >
              Asset Library ({snap.assets.length})
            </div>
            {snap.assets.map((asset) => (
              <div key={asset.id} className="pq-card">
                <div style={{ fontWeight: 600, fontSize: 12, wordBreak: 'break-all' }}>{asset.name}</div>
                <div style={{ display: 'flex', gap: 5, marginTop: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="pq-btn pq-btn-primary"
                    onClick={() => {
                      setEditingCrop(null);
                      setCropTargetAsset(asset);
                    }}
                  >
                    + Crop Copy
                  </button>
                  <button type="button" className="pq-btn" onClick={() => handleDeleteSource(asset.id, false)}>
                    Delete
                  </button>
                  <button type="button" className="pq-btn" onClick={() => handleDeleteSource(asset.id, true)}>
                    Force
                  </button>
                </div>
              </div>
            ))}

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginTop: 16,
                marginBottom: 8,
              }}
            >
              <span
                style={{
                  fontWeight: 700,
                  fontSize: 12,
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                  color: 'var(--pq-muted)',
                }}
              >
                Crops & Layers ({snap.crops.length})
              </span>
              {selectedCount > 1 && (
                <div style={{ display: 'flex', gap: 4 }}>
                  <button
                    type="button"
                    className="pq-btn"
                    style={{ fontSize: 11, padding: '2px 6px' }}
                    onClick={() =>
                      setWorkspace((w) => setDontPrintForIds(w, w.selectedCropIds, true))
                    }
                  >
                    Omit Selected
                  </button>
                </div>
              )}
            </div>
            <div style={{ fontSize: 11, color: 'var(--pq-muted)', marginBottom: 8 }}>
              Click to select • Ctrl/Cmd or Shift-click for multi-select
            </div>
            {snap.crops.map((crop) => {
              const excluded = snap.excludedFromPrintIds.includes(crop.id);
              const isSelected = workspace.selectedCropIds.includes(crop.id);
              return (
                <div
                  key={crop.id}
                  className="pq-card"
                  onClick={(e) =>
                    setWorkspace((w) =>
                      selectCropWithMouse(w, crop.id, {
                        shiftKey: e.shiftKey,
                        metaOrCtrlKey: e.metaKey || e.ctrlKey,
                      })
                    )
                  }
                  style={{
                    opacity: excluded ? 0.65 : 1,
                    cursor: 'pointer',
                    userSelect: 'none',
                    borderColor: isSelected ? '#2563eb' : undefined,
                    boxShadow: isSelected ? '0 0 0 2px rgba(37,99,235,0.22)' : undefined,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontWeight: 600, fontSize: 12 }}>{crop.label ?? crop.id}</span>
                    {excluded && <span className="pq-pill pq-pill-warn">Don't Print</span>}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--pq-muted)', marginTop: 2 }}>
                    Rotation: {crop.rotationDeg}°
                  </div>
                  <div
                    style={{ display: 'flex', gap: 5, marginTop: 8, flexWrap: 'wrap' }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      className="pq-btn"
                      onClick={() => {
                        const src = snap.assets.find((a) => a.id === crop.sourceAssetId);
                        if (src) {
                          setEditingCrop(crop);
                          setCropTargetAsset(src);
                        }
                      }}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="pq-btn"
                      onClick={() => setWorkspace((w) => toggleDontPrint(w, crop.id))}
                    >
                      {excluded ? 'Print' : "Don't Print"}
                    </button>
                    <button
                      type="button"
                      className="pq-btn"
                      onClick={() => setWorkspace((w) => moveCropToTrash(w, crop.id))}
                    >
                      Trash
                    </button>
                  </div>
                </div>
              );
            })}

            {snap.trash.length > 0 && (
              <>
                <div
                  style={{
                    fontWeight: 700,
                    fontSize: 12,
                    textTransform: 'uppercase',
                    letterSpacing: '0.04em',
                    color: 'var(--pq-muted)',
                    marginTop: 16,
                    marginBottom: 8,
                  }}
                >
                  Trash ({snap.trash.length})
                </div>
                {snap.trash.map((t) => (
                  <div
                    key={t.id}
                    className="pq-card"
                    style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}
                  >
                    <span>{t.kind}</span>
                    <button
                      type="button"
                      className="pq-btn"
                      onClick={() => setWorkspace((w) => restoreTrashCrop(w, t.id))}
                    >
                      Restore
                    </button>
                  </div>
                ))}
              </>
            )}
          </aside>

          <main className="pq-main">
            <SheetSpreadView sheets={sheets} />
          </main>
        </div>
      </div>

      {showScopeGate && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.45)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1200,
          }}
        >
          <div className="pq-card" style={{ width: 320, padding: 18 }}>
            <h3 style={{ margin: '0 0 12px', fontSize: 15 }}>Select Print Scope</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button
                type="button"
                className="pq-btn pq-btn-primary"
                disabled={selectedCount === 0}
                onClick={() => handleConfirmScope('selected')}
              >
                Selected ({selectedCount})
              </button>
              <button
                type="button"
                className="pq-btn"
                onClick={() => handleConfirmScope('all')}
              >
                All ({snap.crops.length})
              </button>
              <button
                type="button"
                className="pq-btn"
                onClick={() => handleConfirmScope('printable')}
              >
                All except omitted ({printableCount})
              </button>
              <button
                type="button"
                className="pq-btn"
                onClick={() => setShowScopeGate(false)}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {cropTargetAsset && (
        <CropModal
          source={cropTargetAsset}
          pageId={workspace.activePageId}
          existingCrop={editingCrop}
          onSaveCrop={handleSaveCrop}
          onClose={() => {
            setCropTargetAsset(null);
            setEditingCrop(null);
          }}
        />
      )}

      {showCalc && <FloatingCalculator rates={rates} onClose={() => setShowCalc(false)} />}
    </div>
  );
};
export function assertNativePrintOk(res: { ok?: boolean } | null | undefined): boolean {
  return res?.ok === true;
}

export async function runGatedMultiFilePrint<T extends { id: string }>(
  items: T[],
  printOne: (item: T) => Promise<{ ok?: boolean } | null | undefined>
): Promise<{ state: QueueHoldState; status: "Printed" | "Needs Confirmation"; completedIds: string[]; failedId?: string }> {
  let queue = createManualQueue(items.map((i) => i.id));
  const completedIds: string[] = [];
  for (const item of items) {
    const res = await printOne(item);
    const ok = canMarkJobPrinted(res);
    if (!ok) {
      return { state: { ...queue, waitingForOperator: true }, status: "Needs Confirmation", completedIds, failedId: item.id };
    }
    completedIds.push(item.id);
    queue = advanceQueueAfterConfirmedPrint(queue, ok);
  }
  return { state: releaseOperatorHold(queue), status: "Printed", completedIds };
}

export function renderMediaBinThumbnail(file: { name: string; mime?: string; previewUrl?: string | null }) {
  return <MediaBinPreview name={file.name} mime={file.mime} previewUrl={file.previewUrl} />;
}

export async function printCompiledPdfGated(
  payload: unknown,
  bridge?: { printCompiledPdf?: (p: unknown) => Promise<{ ok?: boolean } | null | undefined> }
): Promise<{ ok: boolean; status: "Printed" | "Needs Confirmation" }> {
  const fn = bridge?.printCompiledPdf ?? (window as any)?.pichiqrDesktop?.printCompiledPdf;
  if (typeof fn !== "function") return { ok: false, status: "Needs Confirmation" };
  const res = await fn(payload);
  const ok = canMarkJobPrinted(res);
  return { ok, status: ok ? "Printed" : "Needs Confirmation" };
}



