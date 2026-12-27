'use client';

import { useEffect, useState } from 'react';

export interface ElementSize {
  width: number;
  height: number;
}

export function useElementSize(
  ref: React.RefObject<HTMLElement | null>,
  fallback: ElementSize = { width: 800, height: 600 }
): ElementSize {
  const [size, setSize] = useState<ElementSize>(fallback);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const updateSize = () => {
      const nextW = el.clientWidth || fallback.width;
      const nextH = el.clientHeight || fallback.height;
      setSize((prev) =>
        prev.width === nextW && prev.height === nextH ? prev : { width: nextW, height: nextH }
      );
    };

    updateSize();

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(updateSize);
      observer.observe(el);
      return () => observer.disconnect();
    }

    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, [ref, fallback.width, fallback.height]);

  return size;
}
