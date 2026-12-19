import React, { useRef, useState } from 'react';
import type { CropInstance, NormalizedRect, SourceAsset } from './cropEngine';
import { clampRect, createCropFromSource } from './cropEngine';

interface CropModalProps {
  source: SourceAsset;
  pageId: string;
  existingCrop?: CropInstance | null;
  onSaveCrop: (crop: CropInstance) => void;
  onClose: () => void;
}

export const CropModal: React.FC<CropModalProps> = ({
  source,
  pageId,
  existingCrop,
  onSaveCrop,
  onClose,
}) => {
  const [rect, setRect] = useState<NormalizedRect>(
    existingCrop?.rect ?? { x: 0.05, y: 0.05, width: 0.9, height: 0.45 }
  );
  const [rotationDeg, setRotationDeg] = useState<number>(existingCrop?.rotationDeg ?? 0);
  const [label, setLabel] = useState<string>(existingCrop?.label ?? `${source.name} crop`);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  const updateField = (key: keyof NormalizedRect, val: number) => {
    setRect((prev) => clampRect({ ...prev, [key]: val }));
  };

  const applyPreset = (preset: 'top' | 'bottom' | 'left' | 'right' | 'full', presetLabel: string) => {
    if (preset === 'top') setRect({ x: 0.04, y: 0.04, width: 0.92, height: 0.46 });
    else if (preset === 'bottom') setRect({ x: 0.04, y: 0.5, width: 0.92, height: 0.46 });
    else if (preset === 'left') setRect({ x: 0.04, y: 0.04, width: 0.46, height: 0.92 });
    else if (preset === 'right') setRect({ x: 0.5, y: 0.04, width: 0.46, height: 0.92 });
    else setRect({ x: 0, y: 0, width: 1, height: 1 });
    setLabel(`${source.name} · ${presetLabel}`);
  };

  const onBoxPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: rect.x,
      origY: rect.y,
    };
  };

  const onBoxPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current || !boxRef.current) return;
    const bounds = boxRef.current.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) return;
    const dx = (e.clientX - dragRef.current.startX) / bounds.width;
    const dy = (e.clientY - dragRef.current.startY) / bounds.height;
    setRect((prev) =>
      clampRect({
        ...prev,
        x: dragRef.current!.origX + dx,
        y: dragRef.current!.origY + dy,
      })
    );
  };

  const onBoxPointerUp = () => {
    dragRef.current = null;
  };

  const handleCreate = () => {
    const base = createCropFromSource(source, pageId, rect, existingCrop?.zIndex ?? 1, label);
    const finalCrop: CropInstance = existingCrop
      ? { ...existingCrop, rect: clampRect(rect), rotationDeg, label }
      : { ...base, rotationDeg };
    onSaveCrop(finalCrop);
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(10, 15, 25, 0.78)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 10000,
        padding: 16,
      }}
    >
      <div
        style={{
          width: 'min(760px, 100%)',
          background: '#0f172a',
          color: '#f8fafc',
          borderRadius: 16,
          padding: 18,
          border: '1px solid rgba(148, 163, 184, 0.25)',
          boxShadow: '0 24px 60px rgba(0, 0, 0, 0.45)',
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div style={{ fontWeight: 700, fontSize: 15 }}>Non-Destructive Crop & Rotate</div>
            <div style={{ fontSize: 12, color: '#94a3b8' }}>{source.name} · Drag blue box to position</div>
          </div>
          <button type="button" className="pq-btn" onClick={onClose}>
            Close
          </button>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          <button type="button" className="pq-btn" onClick={() => applyPreset('top', 'Top Half')}>
            Top Half
          </button>
          <button type="button" className="pq-btn" onClick={() => applyPreset('bottom', 'Bottom Half')}>
            Bottom Half
          </button>
          <button type="button" className="pq-btn" onClick={() => applyPreset('left', 'Left Half')}>
            Left Half
          </button>
          <button type="button" className="pq-btn" onClick={() => applyPreset('right', 'Right Half')}>
            Right Half
          </button>
          <button type="button" className="pq-btn" onClick={() => applyPreset('full', 'Full Page')}>
            Full Page
          </button>
        </div>

        <div
          ref={boxRef}
          style={{
            position: 'relative',
            width: '100%',
            height: 330,
            background: '#020617',
            borderRadius: 12,
            overflow: 'hidden',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            border: '1px solid rgba(148, 163, 184, 0.2)',
          }}
        >
          <img
            src={source.url}
            alt={source.name}
            draggable={false}
            style={{
              maxWidth: '100%',
              maxHeight: '100%',
              transform: `rotate(${rotationDeg}deg)`,
              opacity: 0.55,
              userSelect: 'none',
            }}
          />
          <div
            onPointerDown={onBoxPointerDown}
            onPointerMove={onBoxPointerMove}
            onPointerUp={onBoxPointerUp}
            style={{
              position: 'absolute',
              left: `${rect.x * 100}%`,
              top: `${rect.y * 100}%`,
              width: `${rect.width * 100}%`,
              height: `${rect.height * 100}%`,
              border: '2px solid #38bdf8',
              borderRadius: 6,
              background: 'rgba(56, 189, 248, 0.18)',
              cursor: 'move',
              touchAction: 'none',
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: 'flex-start',
              padding: 4,
              fontSize: 11,
              fontWeight: 600,
              color: '#e0f2fe',
            }}
          >
            {Math.round(rect.width * 100)}% × {Math.round(rect.height * 100)}%
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, fontSize: 12 }}>
          <label>
            X ({Math.round(rect.x * 100)}%)
            <input
              type="range"
              min={0}
              max={0.9}
              step={0.01}
              value={rect.x}
              onChange={(e) => updateField('x', Number(e.target.value))}
              style={{ width: '100%' }}
            />
          </label>
          <label>
            Y ({Math.round(rect.y * 100)}%)
            <input
              type="range"
              min={0}
              max={0.9}
              step={0.01}
              value={rect.y}
              onChange={(e) => updateField('y', Number(e.target.value))}
              style={{ width: '100%' }}
            />
          </label>
          <label>
            Width ({Math.round(rect.width * 100)}%)
            <input
              type="range"
              min={0.1}
              max={1}
              step={0.01}
              value={rect.width}
              onChange={(e) => updateField('width', Number(e.target.value))}
              style={{ width: '100%' }}
            />
          </label>
          <label>
            Height ({Math.round(rect.height * 100)}%)
            <input
              type="range"
              min={0.1}
              max={1}
              step={0.01}
              value={rect.height}
              onChange={(e) => updateField('height', Number(e.target.value))}
              style={{ width: '100%' }}
            />
          </label>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <button type="button" className="pq-btn" onClick={() => setRotationDeg((d) => (d - 90 + 360) % 360)}>
            Rotate -90°
          </button>
          <button type="button" className="pq-btn" onClick={() => setRotationDeg((d) => (d + 90) % 360)}>
            Rotate +90°
          </button>
          <span className="pq-pill">{rotationDeg}°</span>
          <input
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Crop label (e.g., Certificate / ID Card)"
            style={{
              flex: 1,
              minWidth: 180,
              padding: '7px 10px',
              borderRadius: 8,
              border: '1px solid #334155',
              background: '#1e293b',
              color: '#f8fafc',
              fontSize: 12,
            }}
          />
          <button type="button" className="pq-btn pq-btn-primary" onClick={handleCreate}>
            {existingCrop ? 'Update Crop' : 'Add Crop Copy'}
          </button>
        </div>
      </div>
    </div>
  );
};
