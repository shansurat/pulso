'use client';

import React, { useEffect, useRef, useState } from 'react';
import { SlidersVertical } from 'lucide-react';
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

const SENSITIVITY_PRESETS = [
  { label: 'Slow', value: 0.6 },
  { label: 'Default', value: 1.0 },
  { label: 'Fast', value: 1.6 },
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

            <div className="flex items-center justify-between pt-1">
              <span className="text-[9px] uppercase tracking-wider text-neutral-500 font-semibold select-none">
                Adaptive Thickness
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={config.adaptiveLinkThickness}
                aria-label="Toggle Adaptive Link Thickness"
                onClick={() => onUpdate({ adaptiveLinkThickness: !config.adaptiveLinkThickness })}
                className={`w-8 h-4 rounded-full p-0.5 transition-colors duration-200 focus:outline-none cursor-pointer ${
                  config.adaptiveLinkThickness ? 'bg-neutral-400' : 'bg-neutral-800'
                }`}
              >
                <div
                  className={`w-3 h-3 rounded-full bg-black transition-transform duration-200 ${
                    config.adaptiveLinkThickness ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </button>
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

          <div className="flex flex-col gap-2 border-t border-neutral-900 pt-2.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="camera-sensitivity-slider"
                className="text-[9px] uppercase tracking-wider text-neutral-500 font-semibold"
              >
                Movement Sensitivity
              </label>
              <span className="text-[11px] font-mono text-neutral-200">
                {config.cameraSensitivity.toFixed(1)}&times;
              </span>
            </div>

            <input
              id="camera-sensitivity-slider"
              type="range"
              min={0.3}
              max={2.5}
              step={0.1}
              value={config.cameraSensitivity}
              onChange={(e) => onUpdate({ cameraSensitivity: parseFloat(e.target.value) })}
              className="w-full h-1 bg-neutral-800 appearance-none cursor-pointer accent-neutral-200"
            />

            <div className="flex gap-1 bg-neutral-950 p-1 border border-neutral-800">
              {SENSITIVITY_PRESETS.map((preset) => {
                const isActive = Math.abs(config.cameraSensitivity - preset.value) < 0.05;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => onUpdate({ cameraSensitivity: preset.value })}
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

          <div className="flex items-center justify-between border-t border-neutral-900 pt-2.5">
            <span className="text-[9px] uppercase tracking-wider text-neutral-500 font-semibold select-none">
              Cursor Parallax
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={config.cursorParallax}
              aria-label="Toggle Cursor Parallax"
              onClick={() => onUpdate({ cursorParallax: !config.cursorParallax })}
              className={`w-8 h-4 rounded-full p-0.5 transition-colors duration-200 focus:outline-none cursor-pointer ${
                config.cursorParallax ? 'bg-neutral-400' : 'bg-neutral-800'
              }`}
            >
              <div
                className={`w-3 h-3 rounded-full bg-black transition-transform duration-200 ${
                  config.cursorParallax ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <div className="flex items-center justify-between border-t border-neutral-900 pt-2">
            <span className="text-[9px] uppercase tracking-wider text-neutral-500 font-semibold select-none">
              Idle Orbit
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={config.ambientDrift}
              aria-label="Toggle Idle Orbit"
              onClick={() => onUpdate({ ambientDrift: !config.ambientDrift })}
              className={`w-8 h-4 rounded-full p-0.5 transition-colors duration-200 focus:outline-none cursor-pointer ${
                config.ambientDrift ? 'bg-neutral-400' : 'bg-neutral-800'
              }`}
            >
              <div
                className={`w-3 h-3 rounded-full bg-black transition-transform duration-200 ${
                  config.ambientDrift ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
            </button>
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
        <SlidersVertical className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
        <span>Config</span>
      </button>
    </div>
  );
}
