import React from 'react';

export type OverlayShapeKind = 'rect' | 'rounded' | 'circle' | 'line';

export interface PublisherOverlay {
  id: string;
  pageId: string;
  kind: 'text' | 'shape';
  shapeKind?: OverlayShapeKind;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation?: number;
  locked?: boolean;
  zIndex?: number;
  text?: string;
  fontSize?: number;
  bold?: boolean;
  italic?: boolean;
  align?: 'left' | 'center' | 'right';
  color?: string;
  fillColor?: string;
  strokeColor?: string;
  strokeWidth?: number;
  opacity?: number;
}

interface PublisherOverlaysPanelProps {
  pageId: string;
  overlays: PublisherOverlay[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onAddOverlay: (overlay: PublisherOverlay) => void;
  onUpdateOverlay: (id: string, patch: Partial<PublisherOverlay>) => void;
  onRemoveOverlay: (id: string) => void;
  onReorderOverlay: (id: string, dir: 'front' | 'back' | 'forward' | 'backward') => void;
}

export const PublisherOverlaysPanel: React.FC<PublisherOverlaysPanelProps> = ({
  pageId,
  overlays,
  selectedId,
  onSelect,
  onAddOverlay,
  onUpdateOverlay,
  onRemoveOverlay,
  onReorderOverlay,
}) => {
  const pageOverlays = overlays.filter((o) => o.pageId === pageId);
  const selected = pageOverlays.find((o) => o.id === selectedId) || null;

  const makeId = (prefix: string) =>
    `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

  const addTextBox = () => {
    const id = makeId('txt');
    const nextZ = pageOverlays.reduce((m, o) => Math.max(m, o.zIndex ?? 1), 1) + 1;
    onAddOverlay({
      id,
      pageId,
      kind: 'text',
      x: 48,
      y: 48,
      width: 220,
      height: 54,
      rotation: 0,
      locked: false,
      zIndex: nextZ,
      text: 'Double-click or edit note',
      fontSize: 16,
      bold: false,
      italic: false,
      align: 'left',
      color: '#0f172a',
      fillColor: 'transparent',
      strokeColor: '#cbd5e1',
      strokeWidth: 0,
      opacity: 1,
    });
    onSelect(id);
  };

  const addShape = (shapeKind: OverlayShapeKind) => {
    const id = makeId('shp');
    const nextZ = pageOverlays.reduce((m, o) => Math.max(m, o.zIndex ?? 1), 1) + 1;
    onAddOverlay({
      id,
      pageId,
      kind: 'shape',
      shapeKind,
      x: 72,
      y: 72,
      width: shapeKind === 'line' ? 180 : 140,
      height: shapeKind === 'line' ? 12 : 90,
      rotation: 0,
      locked: false,
      zIndex: nextZ,
      fillColor: shapeKind === 'line' ? 'transparent' : 'rgba(59, 130, 246, 0.12)',
      strokeColor: '#0f172a',
      strokeWidth: 2,
      opacity: 1,
    });
    onSelect(id);
  };

  return (
    <div
      style={{
        padding: '8px',
        borderRadius: '8px',
        background: '#f8fafc',
        border: '1px solid #e2e8f0',
        fontSize: '12px',
        display: 'flex',
        flexDirection: 'column',
        gap: '8px',
      }}
    >
      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
        <strong style={{ color: '#0f172a' }}>Publisher Objects:</strong>
        <button
          type="button"
          onClick={addTextBox}
          style={{ padding: '3px 8px', borderRadius: '5px', border: '1px solid #cbd5e1', background: '#ffffff', cursor: 'pointer', fontWeight: 600 }}
        >
          + Text Box
        </button>
        <button
          type="button"
          onClick={() => addShape('rect')}
          style={{ padding: '3px 8px', borderRadius: '5px', border: '1px solid #cbd5e1', background: '#ffffff', cursor: 'pointer' }}
        >
          + Rect
        </button>
        <button
          type="button"
          onClick={() => addShape('rounded')}
          style={{ padding: '3px 8px', borderRadius: '5px', border: '1px solid #cbd5e1', background: '#ffffff', cursor: 'pointer' }}
        >
          + Rounded
        </button>
        <button
          type="button"
          onClick={() => addShape('circle')}
          style={{ padding: '3px 8px', borderRadius: '5px', border: '1px solid #cbd5e1', background: '#ffffff', cursor: 'pointer' }}
        >
          + Circle
        </button>
        <button
          type="button"
          onClick={() => addShape('line')}
          style={{ padding: '3px 8px', borderRadius: '5px', border: '1px solid #cbd5e1', background: '#ffffff', cursor: 'pointer' }}
        >
          + Line
        </button>
      </div>

      {selected && (
        <div
          style={{
            display: 'flex',
            gap: '6px',
            flexWrap: 'wrap',
            alignItems: 'center',
            paddingTop: '6px',
            borderTop: '1px solid #e2e8f0',
          }}
        >
          {selected.kind === 'text' && (
            <>
              <input
                type="text"
                value={selected.text || ''}
                onChange={(e) => onUpdateOverlay(selected.id, { text: e.target.value })}
                style={{ padding: '2px 6px', borderRadius: '4px', border: '1px solid #cbd5e1', minWidth: '150px' }}
              />
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                Size
                <input
                  type="number"
                  min={8}
                  max={96}
                  value={selected.fontSize || 16}
                  onChange={(e) => onUpdateOverlay(selected.id, { fontSize: Number(e.target.value) || 16 })}
                  style={{ width: '52px', padding: '2px 4px', borderRadius: '4px', border: '1px solid #cbd5e1' }}
                />
              </label>
              <button
                type="button"
                onClick={() => onUpdateOverlay(selected.id, { bold: !selected.bold })}
                style={{ padding: '2px 7px', borderRadius: '4px', border: '1px solid #cbd5e1', background: selected.bold ? '#0f172a' : '#fff', color: selected.bold ? '#fff' : '#0f172a', fontWeight: 700, cursor: 'pointer' }}
              >
                B
              </button>
              <button
                type="button"
                onClick={() => onUpdateOverlay(selected.id, { italic: !selected.italic })}
                style={{ padding: '2px 7px', borderRadius: '4px', border: '1px solid #cbd5e1', background: selected.italic ? '#0f172a' : '#fff', color: selected.italic ? '#fff' : '#0f172a', fontStyle: 'italic', cursor: 'pointer' }}
              >
                I
              </button>
              <input
                type="color"
                value={selected.color || '#0f172a'}
                onChange={(e) => onUpdateOverlay(selected.id, { color: e.target.value })}
                title="Text Color"
              />
            </>
          )}

          {selected.kind === 'shape' && (
            <>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                Stroke
                <input
                  type="color"
                  value={selected.strokeColor || '#0f172a'}
                  onChange={(e) => onUpdateOverlay(selected.id, { strokeColor: e.target.value })}
                />
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                Width
                <input
                  type="number"
                  min={0}
                  max={16}
                  value={selected.strokeWidth ?? 2}
                  onChange={(e) => onUpdateOverlay(selected.id, { strokeWidth: Number(e.target.value) || 0 })}
                  style={{ width: '46px', padding: '2px 4px', borderRadius: '4px', border: '1px solid #cbd5e1' }}
                />
              </label>
            </>
          )}

          <button type="button" onClick={() => onReorderOverlay(selected.id, 'forward')} style={{ padding: '2px 6px', borderRadius: '4px', border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer' }}>
            Forward
          </button>
          <button type="button" onClick={() => onReorderOverlay(selected.id, 'backward')} style={{ padding: '2px 6px', borderRadius: '4px', border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer' }}>
            Back
          </button>
          <button type="button" onClick={() => onReorderOverlay(selected.id, 'front')} style={{ padding: '2px 6px', borderRadius: '4px', border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer' }}>
            To Front
          </button>
          <button type="button" onClick={() => onReorderOverlay(selected.id, 'back')} style={{ padding: '2px 6px', borderRadius: '4px', border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer' }}>
            To Back
          </button>
          <button
            type="button"
            onClick={() => onUpdateOverlay(selected.id, { locked: !selected.locked })}
            style={{ padding: '2px 7px', borderRadius: '4px', border: '1px solid #cbd5e1', background: selected.locked ? '#fef3c7' : '#fff', cursor: 'pointer' }}
          >
            {selected.locked ? 'Unlock' : 'Lock'}
          </button>
          <button
            type="button"
            onClick={() => {
              onRemoveOverlay(selected.id);
              onSelect(null);
            }}
            style={{ padding: '2px 7px', borderRadius: '4px', border: '1px solid #fecaca', background: '#fee2e2', color: '#991b1b', cursor: 'pointer' }}
          >
            Delete
          </button>
        </div>
      )}
    </div>
  );
};
