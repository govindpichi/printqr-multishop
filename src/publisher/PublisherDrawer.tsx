import React, { useEffect, useState } from 'react';
import './printqrTheme.css';
import type { ShopRates } from '../core/printqrTypes';
import { FloatingCalculator } from '../owner/FloatingCalculator';
import { CropModal } from './CropModal';
import type { CropInstance, SourceAsset } from './cropEngine';
import { SheetSpreadView } from './SheetSpreadView';
import {
  addOrUpdateCrop,
  createPublisherWorkspace,
  deleteSourceAssetIfSafe,
  getPrintableSheets,
  moveCropToTrash,
  redoWorkspace,
  restoreTrashCrop,
  toggleDontPrint,
  undoWorkspace,
  type PublisherWorkspaceState,
} from './workspaceState';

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
  const [workspace, setWorkspace] = useState<PublisherWorkspaceState>(() =>
    createPublisherWorkspace(initialAssets, [], 'single', 'A4')
  );
  const [cropTargetAsset, setCropTargetAsset] = useState<SourceAsset | null>(null);
  const [editingCrop, setEditingCrop] = useState<CropInstance | null>(null);
  const [showCalc, setShowCalc] = useState(false);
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
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cropTargetAsset]);

  const snap = workspace.history.present;
  const sheets = getPrintableSheets(workspace);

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

  return (
    <div className="pq-backdrop">
      <div className="pq-drawer">
        <div className="pq-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <strong style={{ fontSize: 15 }}>PrintQR Publisher</strong>
            <span className="pq-pill">{sheets.length} Sheet(s)</span>
            <span className="pq-pill">{snap.crops.length} Crop(s)</span>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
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
            <button type="button" className="pq-btn pq-btn-primary" onClick={() => setShowCalc((v) => !v)}>
              {showCalc ? 'Hide Calc' : 'Calculator'}
            </button>
            <button type="button" className="pq-btn" onClick={onClose}>
              Close
            </button>
          </div>
        </div>

        {notice && (
          <div style={{ padding: '8px 18px', background: 'var(--pq-accent-soft)', fontSize: 12, color: '#1e3a8a', borderBottom: '1px solid #dbeafe' }}>
            {notice}
          </div>
        )}

        <div className="pq-body">
          <aside className="pq-sidebar">
            <div style={{ fontWeight: 700, fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--pq-muted)', marginBottom: 8 }}>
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

            <div style={{ fontWeight: 700, fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--pq-muted)', marginTop: 16, marginBottom: 8 }}>
              Crops & Layers ({snap.crops.length})
            </div>
            {snap.crops.map((crop) => {
              const excluded = snap.excludedFromPrintIds.includes(crop.id);
              return (
                <div key={crop.id} className="pq-card" style={{ opacity: excluded ? 0.65 : 1 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontWeight: 600, fontSize: 12 }}>{crop.label ?? crop.id}</span>
                    {excluded && <span className="pq-pill pq-pill-warn">Don’t Print</span>}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--pq-muted)', marginTop: 2 }}>
                    Rotation: {crop.rotationDeg}°
                  </div>
                  <div style={{ display: 'flex', gap: 5, marginTop: 8, flexWrap: 'wrap' }}>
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
                <div style={{ fontWeight: 700, fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--pq-muted)', marginTop: 16, marginBottom: 8 }}>
                  Trash ({snap.trash.length})
                </div>
                {snap.trash.map((t) => (
                  <div key={t.id} className="pq-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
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
