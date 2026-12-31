import { useCallback, useRef, useState } from "react";

export interface MarqueeRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export function useMarqueeSelection(initialIds: string[] = []) {
  const [selectedIds, setSelectedIds] = useState<string[]>(initialIds);
  const [marquee, setMarquee] = useState<MarqueeRect | null>(null);
  const startRef = useRef<{ x: number; y: number } | null>(null);
  const containerRef = useRef<HTMLElement | null>(null);

  const toggleItem = useCallback((id: string, additive: boolean) => {
    setSelectedIds((prev) => {
      if (!additive) return [id];
      return prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
    });
  }, []);

  const onMouseDown = useCallback((e: React.MouseEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    containerRef.current = e.currentTarget;
    startRef.current = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    setMarquee({ left: startRef.current.x, top: startRef.current.y, width: 0, height: 0 });
  }, []);

  const onMouseMove = useCallback((e: React.MouseEvent<HTMLElement>) => {
    if (!startRef.current || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const curX = e.clientX - rect.left;
    const curY = e.clientY - rect.top;
    const left = Math.min(startRef.current.x, curX);
    const top = Math.min(startRef.current.y, curY);
    const width = Math.abs(curX - startRef.current.x);
    const height = Math.abs(curY - startRef.current.y);
    setMarquee({ left, top, width, height });

    const hits: string[] = [];
    containerRef.current.querySelectorAll<HTMLElement>("[data-selectable-id]").forEach((el) => {
      const b = el.getBoundingClientRect();
      const elLeft = b.left - rect.left;
      const elTop = b.top - rect.top;
      const overlaps =
        elLeft < left + width &&
        elLeft + b.width > left &&
        elTop < top + height &&
        elTop + b.height > top;
      if (overlaps && el.dataset.selectableId) hits.push(el.dataset.selectableId);
    });
    if (width > 6 || height > 6) setSelectedIds(hits);
  }, []);

  const onMouseUp = useCallback(() => {
    startRef.current = null;
    setMarquee(null);
  }, []);

  return { selectedIds, setSelectedIds, toggleItem, marquee, onMouseDown, onMouseMove, onMouseUp };
}
