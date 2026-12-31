import { useRef, useState } from 'react';
import type React from 'react';

export function useMarqueeSelection(
  containerRef: React.RefObject<HTMLElement | null>,
  itemSelector = '[data-select-id]',
  onChange?: (ids: string[]) => void
) {
  const [box, setBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const startRef = useRef<{ x: number; y: number } | null>(null);

  const onMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('button, a, input, [data-no-marquee]')) return;
    const host = containerRef.current;
    if (!host) return;
    const r = host.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    startRef.current = { x, y };
    setBox({ x, y, w: 0, h: 0 });
  };

  const onMouseMove = (e: React.MouseEvent) => {
    if (!startRef.current || !containerRef.current) return;
    const r = containerRef.current.getBoundingClientRect();
    const curX = e.clientX - r.left;
    const curY = e.clientY - r.top;
    const x = Math.min(startRef.current.x, curX);
    const y = Math.min(startRef.current.y, curY);
    const w = Math.abs(curX - startRef.current.x);
    const h = Math.abs(curY - startRef.current.y);
    setBox({ x, y, w, h });

    const selRect = {
      left: r.left + x,
      top: r.top + y,
      right: r.left + x + w,
      bottom: r.top + y + h,
    };
    const ids: string[] = [];
    containerRef.current.querySelectorAll<HTMLElement>(itemSelector).forEach((el) => {
      const ir = el.getBoundingClientRect();
      const hits =
        ir.left < selRect.right &&
        ir.right > selRect.left &&
        ir.top < selRect.bottom &&
        ir.bottom > selRect.top;
      if (hits && el.dataset.selectId) ids.push(el.dataset.selectId);
    });
    if (w > 4 || h > 4) onChange?.(ids);
  };

  const endDrag = () => {
    startRef.current = null;
    setBox(null);
  };

  return { box, onMouseDown, onMouseMove, onMouseUp: endDrag, onMouseLeave: endDrag };
}
