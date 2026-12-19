import React, { useRef, useState } from 'react';
import type { ShopRates } from '../core/printqrTypes';

interface FloatingCalculatorProps {
  rates: ShopRates;
  onClose?: () => void;
}

export const FloatingCalculator: React.FC<FloatingCalculatorProps> = ({ rates, onClose }) => {
  const [pos, setPos] = useState({ x: 24, y: 88 });
  const [minimized, setMinimized] = useState(false);
  const [expression, setExpression] = useState('0');
  const [copied, setCopied] = useState(false);
  const [sheets, setSheets] = useState(1);
  const [mode, setMode] = useState<'bwSingle' | 'bwDouble' | 'colorSingle' | 'colorDouble'>('bwSingle');

  const dragStart = useRef<{ pointerId: number; startX: number; startY: number; origX: number; origY: number } | null>(null);

  const modeRate = rates[mode] ?? 0;
  const quickTotal = Math.round(Math.max(0, sheets) * modeRate * 100) / 100;

  const evaluateExpr = (raw: string): string => {
    const cleaned = raw.replace(/[^0-9+\-*/.%() ]/g, '').replace(/%/g, '/100');
    if (!cleaned.trim()) return '0';
    try {
      const result = Function(`"use strict"; return (${cleaned});`)();
      if (typeof result === 'number' && Number.isFinite(result)) {
        return String(Math.round(result * 100) / 100);
      }
      return 'Error';
    } catch {
      return 'Error';
    }
  };

  const appendToken = (token: string) => {
    setCopied(false);
    setExpression((prev) => (prev === '0' || prev === 'Error' ? token : `${prev}${token}`));
  };

  const handleCopy = async () => {
    const value = evaluateExpr(expression);
    try {
      await navigator.clipboard?.writeText(value);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStart.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origX: pos.x,
      origY: pos.y,
    };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStart.current || dragStart.current.pointerId !== e.pointerId) return;
    const dx = e.clientX - dragStart.current.startX;
    const dy = e.clientY - dragStart.current.startY;
    setPos({
      x: Math.max(8, dragStart.current.origX + dx),
      y: Math.max(8, dragStart.current.origY + dy),
    });
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStart.current?.pointerId === e.pointerId) {
      dragStart.current = null;
    }
  };

  const keys = ['7', '8', '9', '/', '4', '5', '6', '*', '1', '2', '3', '-', '0', '.', '%', '+'];

  return (
    <div
      style={{
        position: 'fixed',
        left: pos.x,
        top: pos.y,
        width: minimized ? 220 : 296,
        zIndex: 9999,
        backdropFilter: 'blur(14px)',
        background: 'rgba(18, 22, 32, 0.88)',
        color: '#f8fafc',
        border: '1px solid rgba(255,255,255,0.16)',
        borderRadius: 14,
        boxShadow: '0 14px 36px rgba(0,0,0,0.35)',
        touchAction: 'none',
        fontFamily: 'system-ui, sans-serif',
      }}
    >
      <div
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '8px 12px',
          cursor: 'grab',
          borderBottom: minimized ? 'none' : '1px solid rgba(255,255,255,0.1)',
          fontSize: 13,
          fontWeight: 600,
        }}
      >
        <span>Mini Calc</span>
        <div style={{ display: 'flex', gap: 6 }}>
          <button type="button" onClick={() => setMinimized((m) => !m)} style={{ cursor: 'pointer' }}>
            {minimized ? '+' : '−'}
          </button>
          {onClose && (
            <button type="button" onClick={onClose} style={{ cursor: 'pointer' }}>
              ×
            </button>
          )}
        </div>
      </div>

      {!minimized && (
        <div style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ background: 'rgba(0,0,0,0.35)', borderRadius: 8, padding: '8px 10px', textAlign: 'right' }}>
            <div style={{ fontSize: 11, opacity: 0.7, overflow: 'hidden', textOverflow: 'ellipsis' }}>{expression}</div>
            <div style={{ fontSize: 20, fontWeight: 700 }}>₹{evaluateExpr(expression)}</div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 5 }}>
            {keys.map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => appendToken(k)}
                style={{ padding: '8px 0', borderRadius: 8, border: 'none', cursor: 'pointer' }}
              >
                {k}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" onClick={() => setExpression('0')} style={{ flex: 1, padding: 6, cursor: 'pointer' }}>
              Clear
            </button>
            <button type="button" onClick={() => setExpression(evaluateExpr(expression))} style={{ flex: 1, padding: 6, cursor: 'pointer' }}>
              =
            </button>
            <button type="button" onClick={handleCopy} style={{ flex: 1, padding: 6, cursor: 'pointer' }}>
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>

          <div style={{ fontSize: 12, borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: 8 }}>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <select value={mode} onChange={(e) => setMode(e.target.value as typeof mode)} style={{ flex: 1 }}>
                <option value="bwSingle">B&W 1-Side (₹{rates.bwSingle})</option>
                <option value="bwDouble">B&W 2-Side (₹{rates.bwDouble})</option>
                <option value="colorSingle">Color 1-Side (₹{rates.colorSingle})</option>
                <option value="colorDouble">Color 2-Side (₹{rates.colorDouble})</option>
              </select>
              <input
                type="number"
                min={0}
                value={sheets}
                onChange={(e) => setSheets(Number(e.target.value))}
                style={{ width: 64 }}
              />
            </div>
            <div style={{ marginTop: 6, display: 'flex', justifyContent: 'space-between' }}>
              <span>Rate × Sheets:</span>
              <button
                type="button"
                onClick={() => setExpression(String(quickTotal))}
                style={{ cursor: 'pointer' }}
              >
                Use ₹{quickTotal}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
