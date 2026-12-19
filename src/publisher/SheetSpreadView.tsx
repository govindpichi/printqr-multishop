import React from 'react';
import type { PhysicalSheet } from './sheetImposition';

interface SheetSpreadViewProps {
  sheets: PhysicalSheet[];
  onDropItemToSide?: (sheetNumber: number, side: 'front' | 'back', itemId: string) => void;
}

export const SheetSpreadView: React.FC<SheetSpreadViewProps> = ({ sheets, onDropItemToSide }) => {
  const handleDrop = (
    e: React.DragEvent<HTMLDivElement>,
    sheetNumber: number,
    side: 'front' | 'back'
  ) => {
    e.preventDefault();
    const itemId = e.dataTransfer.getData('text/plain');
    if (itemId && onDropItemToSide) {
      onDropItemToSide(sheetNumber, side, itemId);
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
          Click <strong>+ Crop Copy</strong> on any file in the Asset Library to split combined images or place pages on Front/Back sheets.
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {sheets.map((sheet) => (
        <div
          key={sheet.sheetNumber}
          className="pq-card"
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 12,
            padding: 14,
            background: '#f8fafc',
          }}
        >
          {(['front', 'back'] as const).map((side) => {
            const ids = sheet[side].itemIds;
            return (
              <div
                key={side}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => handleDrop(e, sheet.sheetNumber, side)}
                style={{
                  minHeight: 165,
                  border: '1px dashed #94a3b8',
                  borderRadius: 10,
                  padding: 12,
                  background: '#ffffff',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 12, fontWeight: 700 }}>
                    Sheet {sheet.sheetNumber} · {side === 'front' ? 'Front' : 'Back'}
                  </span>
                  <span className="pq-pill">{sheet.paperSize}</span>
                </div>
                {ids.length === 0 ? (
                  <div style={{ fontSize: 12, color: '#64748b', marginTop: 'auto', marginBottom: 'auto', textAlign: 'center' }}>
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
      ))}
    </div>
  );
};
