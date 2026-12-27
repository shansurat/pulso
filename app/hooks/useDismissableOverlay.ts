'use client';

import { useEffect } from 'react';

interface UseDismissableOverlayOptions {
  isOpen: boolean;
  onDismiss: () => void;
  containerRef?: React.RefObject<HTMLElement | null>;
  dismissOnEscape?: boolean;
  dismissOnOutsideClick?: boolean;
  outsideClickMinWidth?: number;
}

/**
 * Attaches document-level Escape and/or outside-click listeners while an overlay is open.
 * Respects `ev.defaultPrevented` on Escape so stacked popovers dismiss top-down.
 */
export function useDismissableOverlay({
  isOpen,
  onDismiss,
  containerRef,
  dismissOnEscape = true,
  dismissOnOutsideClick = false,
  outsideClickMinWidth,
}: UseDismissableOverlayOptions) {
  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (ev: MouseEvent) => {
      if (!dismissOnOutsideClick || !containerRef?.current) return;
      if (outsideClickMinWidth !== undefined && window.innerWidth < outsideClickMinWidth) {
        return;
      }
      if (!containerRef.current.contains(ev.target as Node)) {
        onDismiss();
      }
    };

    const handleKeyDown = (ev: KeyboardEvent) => {
      if (!dismissOnEscape) return;
      if (ev.key === 'Escape' && !ev.defaultPrevented) {
        ev.preventDefault();
        onDismiss();
      }
    };

    if (dismissOnOutsideClick) {
      document.addEventListener('mousedown', handlePointerDown);
    }
    if (dismissOnEscape) {
      document.addEventListener('keydown', handleKeyDown);
    }

    return () => {
      if (dismissOnOutsideClick) {
        document.removeEventListener('mousedown', handlePointerDown);
      }
      if (dismissOnEscape) {
        document.removeEventListener('keydown', handleKeyDown);
      }
    };
  }, [
    isOpen,
    onDismiss,
    containerRef,
    dismissOnEscape,
    dismissOnOutsideClick,
    outsideClickMinWidth,
  ]);
}
