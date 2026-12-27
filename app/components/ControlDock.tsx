'use client';

import React, { useCallback, useMemo, useRef } from 'react';
import { Funnel, RotateCcw, Search, SlidersVertical, X } from 'lucide-react';
import type { GraphConfig } from '../hooks/useGraphConfig';
import type { GraphFilterActions, GraphFilterState } from '../hooks/useGraphFilters';
import type { LeagueOption } from '../types/graph';
import { ALL_MATCH_FORMATS } from '../utils/helpers';
import { useDismissableOverlay } from '../hooks/useDismissableOverlay';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { MobileBottomSheet, SheetDragHandle } from './ui/MobileBottomSheet';
import { FiltersPanel } from './control-dock/FiltersPanel';
import { DisplayPanel } from './control-dock/DisplayPanel';

export type DockTab = 'filters' | 'display';

interface ControlDockProps {
  activeTab: DockTab | null;
  onChangeTab: (tab: DockTab | null) => void;
  onOpenMobileSearch: () => void;

  // Grouped data filters & options
  filters: GraphFilterState;
  filterActions: GraphFilterActions;
  availableLeagues: LeagueOption[];
  availableYears: number[];
  availableMatchTypes: string[];

  // Unified display & camera config
  config: GraphConfig;
  isConfigModified: boolean;
  onUpdateConfig: (partial: Partial<GraphConfig>) => void;
  onResetConfig: () => void;
}

function ControlDockComponent({
  activeTab,
  onChangeTab,
  onOpenMobileSearch,
  filters,
  filterActions,
  availableLeagues,
  availableYears,
  availableMatchTypes,
  config,
  isConfigModified,
  onUpdateConfig,
  onResetConfig,
}: ControlDockProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const isDesktop = useMediaQuery('(min-width: 768px)', true);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (filters.selectedLeagues !== null) count++;
    if (filters.selectedFormats.length !== ALL_MATCH_FORMATS.length) count++;
    if (filters.selectedYear !== 'All') count++;
    if (filters.selectedMatchType !== 'All') count++;
    if (filters.officialOnly) count++;
    return count;
  }, [filters]);

  const handleClose = useCallback(() => onChangeTab(null), [onChangeTab]);

  useDismissableOverlay({
    isOpen: Boolean(activeTab),
    onDismiss: handleClose,
    containerRef,
    dismissOnEscape: true,
    dismissOnOutsideClick: true,
    outsideClickMinWidth: 768,
  });

  const toggleTab = (tab: DockTab) => {
    onChangeTab(activeTab === tab ? null : tab);
  };

  const activeBody =
    activeTab === 'filters' ? (
      <FiltersPanel
        filters={filters}
        actions={filterActions}
        availableLeagues={availableLeagues}
        availableYears={availableYears}
        availableMatchTypes={availableMatchTypes}
      />
    ) : activeTab === 'display' ? (
      <DisplayPanel config={config} onUpdateConfig={onUpdateConfig} />
    ) : null;

  const isResetDisabled = activeTab === 'filters' ? activeFilterCount === 0 : !isConfigModified;
  const handleReset = activeTab === 'filters' ? filterActions.resetFilters : onResetConfig;

  return (
    <>
      <div
        ref={containerRef}
        className="absolute top-6 right-6 max-md:top-[max(1rem,env(safe-area-inset-top))] max-md:right-4 z-62 pointer-events-auto flex flex-col items-end"
      >
        {/* Top-Right Single-Row Control Dock Bar (adds Search trigger on mobile) */}
        <div className="flex items-center bg-[#0d0d0d]/95 backdrop-blur-md border border-neutral-800 shadow-2xl rounded-none">
          <button
            type="button"
            onClick={onOpenMobileSearch}
            aria-label="Open Search"
            className="md:hidden flex items-center justify-center w-9 h-9 text-neutral-400 hover:bg-neutral-900 hover:text-white transition-colors cursor-pointer border-r border-neutral-800 focus-visible:outline focus-visible:outline-neutral-500"
          >
            <Search className="w-4 h-4 shrink-0" strokeWidth={2} aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => toggleTab('filters')}
            aria-expanded={activeTab === 'filters'}
            aria-label="Toggle Data Filters"
            className={`flex items-center justify-center gap-1.5 px-3 py-2 max-md:min-w-9 max-md:h-9 max-md:px-2.5 text-[10px] uppercase tracking-wider font-semibold transition-colors cursor-pointer border-r border-neutral-800 focus-visible:outline focus-visible:outline-neutral-500 ${
              activeTab === 'filters'
                ? 'bg-neutral-800 text-white'
                : activeFilterCount > 0
                  ? 'text-neutral-200 hover:bg-neutral-900 hover:text-white'
                  : 'text-neutral-400 hover:bg-neutral-900 hover:text-white'
            }`}
          >
            <Funnel className="w-3.5 h-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
            <span className="max-md:hidden">Filters</span>
            {activeFilterCount > 0 && (
              <span className="inline-flex items-center justify-center min-w-4 h-4 px-1 bg-neutral-200 text-black font-mono text-[9px] font-bold leading-none tabular-nums">
                {activeFilterCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => toggleTab('display')}
            aria-expanded={activeTab === 'display'}
            aria-label="Toggle Display Config"
            className={`flex items-center justify-center gap-1.5 px-3 py-2 max-md:min-w-9 max-md:h-9 max-md:px-2.5 text-[10px] uppercase tracking-wider font-semibold transition-colors cursor-pointer focus-visible:outline focus-visible:outline-neutral-500 ${
              activeTab === 'display'
                ? 'bg-neutral-800 text-white'
                : isConfigModified
                  ? 'text-neutral-200 hover:bg-neutral-900 hover:text-white'
                  : 'text-neutral-400 hover:bg-neutral-900 hover:text-white'
            }`}
          >
            <SlidersVertical className="w-3.5 h-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
            <span className="max-md:hidden">Display</span>
            {isConfigModified && (
              <span className="w-1.5 h-1.5 bg-neutral-200 shrink-0" aria-hidden="true" />
            )}
          </button>
        </div>

        {/* Desktop Collapsible Dropdown Drawer (md+) — only mounts on desktop viewports */}
        {activeTab && isDesktop && (
          <div
            role="dialog"
            aria-label={activeTab === 'filters' ? 'Data Filters' : 'Display & Camera Config'}
            className="hidden md:block mt-2 w-72 max-h-[calc(100dvh-6.5rem)] overflow-y-auto overscroll-contain custom-scrollbar bg-[#0d0d0d]/95 backdrop-blur-md border border-neutral-800 shadow-2xl rounded-none p-3.5"
          >
            <div className="flex items-center justify-between border-b border-neutral-800/80 pb-2 mb-3.5">
              <span className="text-[10px] uppercase tracking-wider text-neutral-300 font-semibold">
                {activeTab === 'filters' ? 'Data Filters' : 'Display & Camera'}
              </span>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleReset}
                  disabled={isResetDisabled}
                  className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wider text-neutral-400 hover:text-white disabled:text-neutral-700 disabled:cursor-default transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-2.5 h-2.5" strokeWidth={2} aria-hidden="true" />
                  <span>Reset</span>
                </button>
                <button
                  type="button"
                  onClick={handleClose}
                  aria-label="Close panel"
                  className="text-neutral-500 hover:text-white transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                </button>
              </div>
            </div>

            {activeBody}
          </div>
        )}
      </div>

      {/* Mobile Full-Width Bottom Sheet (< md) — only mounts on mobile viewports */}
      {activeTab && !isDesktop && (
        <MobileBottomSheet
          ariaLabel={activeTab === 'filters' ? 'Data Filters' : 'Display & Camera Config'}
          onBackdropClick={handleClose}
          maxHeightClass="max-h-[80dvh]"
        >
          <SheetDragHandle />

          {/* Pinned Sheet Header with Inline Filters | Display Tab Switcher */}
          <div className="flex items-center justify-between gap-2 px-4 pb-2.5 pt-1 border-b border-neutral-800/80 shrink-0">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onChangeTab('filters')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[10px] uppercase tracking-wider font-semibold transition-colors cursor-pointer ${
                  activeTab === 'filters'
                    ? 'bg-neutral-800 text-white'
                    : 'text-neutral-500 hover:text-neutral-300'
                }`}
              >
                <span>Filters</span>
                {activeFilterCount > 0 && (
                  <span className="inline-flex items-center justify-center min-w-4 h-4 px-1 bg-neutral-200 text-black font-mono text-[9px] font-bold leading-none tabular-nums">
                    {activeFilterCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => onChangeTab('display')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[10px] uppercase tracking-wider font-semibold transition-colors cursor-pointer ${
                  activeTab === 'display'
                    ? 'bg-neutral-800 text-white'
                    : 'text-neutral-500 hover:text-neutral-300'
                }`}
              >
                <span>Display</span>
                {isConfigModified && (
                  <span className="w-1.5 h-1.5 bg-neutral-200 shrink-0" aria-hidden="true" />
                )}
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleReset}
                disabled={isResetDisabled}
                className="inline-flex items-center gap-1 px-1.5 py-1 text-[10px] uppercase tracking-wider text-neutral-400 hover:text-white disabled:text-neutral-700 disabled:cursor-default transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" strokeWidth={2} aria-hidden="true" />
                <span>Reset</span>
              </button>
              <button
                type="button"
                onClick={handleClose}
                aria-label="Close panel"
                className="p-1.5 text-neutral-400 hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain custom-scrollbar px-4 pt-3.5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
            {activeBody}
          </div>
        </MobileBottomSheet>
      )}
    </>
  );
}

export const ControlDock = React.memo(ControlDockComponent);
