'use client';

import React, { useEffect, useRef, useState } from 'react';
import { GraphConfig } from '../hooks/useGraphConfig';

interface GraphConfigPopoverProps {
  config: GraphConfig;
  isModified: boolean;
  onUpdate: (partial: Partial<GraphConfig>) => void;
  onReset: () => void;
}

const THICKNESS_PRESETS = [
  { label: 'Thin', value: 0.4 },
  { label: 'Default', value: 1.0 },
  { label: 'Bold', value: 2.0 },
];

export function GraphConfigPopover({
  config,
  isModified,
  onUpdate,
  onReset,
}: GraphConfigPopoverProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  return (
    <div ref={containerRef} className="absolute bottom-6 right-6 z-[60] pointer-events-auto">
      {isOpen && (
        <div
          role="dialog"
          aria-label="Graph Display Config"
          className="absolute bottom-full right-0 mb-2 w-64 bg-[#0d0d0d] border border-neutral-800 p-3.5 shadow-2xl flex flex-col gap-3.5 rounded-none"
        >
          <div className="flex items-center justify-between border-b border-neutral-800/80 pb-2">
            <span className="text-[10px] uppercase tracking-wider text-neutral-300 font-semibold">
              Display Config
            </span>
            <button
              type="button"
              onClick={onReset}
              disabled={!isModified}
              className="text-[10px] uppercase tracking-wider text-neutral-400 hover:text-white disabled:text-neutral-700 disabled:cursor-default transition-colors cursor-pointer"
            >
              Reset
            </button>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <label
                htmlFor="link-thickness-slider"
                className="text-[9px] uppercase tracking-wider text-neutral-500 font-semibold"
              >
                Link Thickness
              </label>
              <span className="text-[11px] font-mono text-neutral-200">
                {config.linkThickness.toFixed(1)}&times;
              </span>
            </div>

            <input
              id="link-thickness-slider"
              type="range"
              min={0.2}
              max={3.0}
              step={0.1}
              value={config.linkThickness}
              onChange={(e) => onUpdate({ linkThickness: parseFloat(e.target.value) })}
              className="w-full h-1 bg-neutral-800 appearance-none cursor-pointer accent-neutral-200"
            />

            <div className="flex gap-1 bg-neutral-950 p-1 border border-neutral-800">
              {THICKNESS_PRESETS.map((preset) => {
                const isActive = Math.abs(config.linkThickness - preset.value) < 0.05;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => onUpdate({ linkThickness: preset.value })}
                    className={`flex-1 text-[10px] uppercase font-semibold py-1 transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-neutral-800 text-white'
                        : 'text-neutral-500 hover:text-neutral-300'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-2 border-t border-neutral-900 pt-2.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="link-opacity-slider"
                className="text-[9px] uppercase tracking-wider text-neutral-500 font-semibold"
              >
                Link Opacity
              </label>
              <span className="text-[11px] font-mono text-neutral-200">
                {Math.round(config.linkOpacity * 100)}%
              </span>
            </div>

            <input
              id="link-opacity-slider"
              type="range"
              min={0.2}
              max={1.0}
              step={0.05}
              value={config.linkOpacity}
              onChange={(e) => onUpdate({ linkOpacity: parseFloat(e.target.value) })}
              className="w-full h-1 bg-neutral-800 appearance-none cursor-pointer accent-neutral-200"
            />
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-label="Toggle Display Config"
        className={`flex items-center gap-2 px-3 py-2 bg-[#0d0d0d] border text-[10px] uppercase tracking-wider font-semibold shadow-2xl transition-colors cursor-pointer ${
          isOpen || isModified
            ? 'border-neutral-600 text-white'
            : 'border-neutral-800 text-neutral-400 hover:text-white hover:border-neutral-700'
        }`}
      >
        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2"
            d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4"
          />
        </svg>
        <span>Config</span>
      </button>
    </div>
  );
}
