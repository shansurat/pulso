'use client';

import React from 'react';

export function SheetDragHandle() {
  return (
    <div className="flex justify-center pt-2 pb-1 shrink-0" aria-hidden="true">
      <div className="w-8 h-0.5 bg-neutral-700" />
    </div>
  );
}

interface MobileBottomSheetProps {
  children: React.ReactNode;
  ariaLabel?: string;
  /** When provided, renders a modal z-70 backdrop scrim that invokes this handler on tap. */
  onBackdropClick?: () => void;
  maxHeightClass?: string;
}

/**
 * Shared mobile bottom-sheet container (< md) supporting both modal sheets with a dark
 * backdrop scrim (ControlDock, Legend) and non-modal docked sheets (DetailOverlay).
 */
export function MobileBottomSheet({
  children,
  ariaLabel,
  onBackdropClick,
  maxHeightClass = 'max-h-[78dvh]',
}: MobileBottomSheetProps) {
  if (onBackdropClick) {
    return (
      <div className="md:hidden fixed inset-0 z-70 pointer-events-auto">
        <div
          aria-hidden="true"
          onClick={onBackdropClick}
          className="absolute inset-0 bg-black/60 backdrop-blur-[2px]"
        />
        <div
          role="dialog"
          aria-label={ariaLabel}
          onWheel={(ev) => ev.stopPropagation()}
          className={`fixed inset-x-0 bottom-0 ${maxHeightClass} flex flex-col bg-[#0d0d0d] border-t border-neutral-800 shadow-2xl rounded-none`}
        >
          {children}
        </div>
      </div>
    );
  }

  return (
    <div
      role={ariaLabel ? 'dialog' : undefined}
      aria-label={ariaLabel}
      onWheel={(ev) => ev.stopPropagation()}
      className={`md:hidden fixed inset-x-0 bottom-0 z-65 pointer-events-auto bg-[#0d0d0d] border-t border-neutral-800 text-neutral-200 shadow-2xl rounded-none flex flex-col ${maxHeightClass}`}
    >
      {children}
    </div>
  );
}
