'use client';

import React, { useCallback, useId, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { useDismissableOverlay } from '../../hooks/useDismissableOverlay';

interface ToggleSwitchProps {
  label: string;
  sublabel?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  ariaLabel?: string;
}

export function ToggleSwitch({
  label,
  sublabel,
  checked,
  onChange,
  disabled = false,
  ariaLabel,
}: ToggleSwitchProps) {
  return (
    <div
      className={`flex items-center justify-between gap-3 ${
        disabled ? 'opacity-40 pointer-events-none' : ''
      }`}
    >
      <div className="min-w-0">
        <span className="block text-[10px] uppercase tracking-wider text-neutral-400 font-semibold select-none leading-tight">
          {label}
        </span>
        {sublabel && (
          <span className="block text-[10px] text-neutral-600 leading-tight mt-0.5 select-none">
            {sublabel}
          </span>
        )}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={ariaLabel ?? label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative w-7 h-3.5 rounded-none border p-0.5 transition-colors duration-150 shrink-0 focus-visible:outline focus-visible:outline-neutral-500 ${
          disabled ? 'cursor-not-allowed' : 'cursor-pointer'
        } ${
          checked
            ? 'bg-neutral-300 border-neutral-300'
            : 'bg-neutral-950 border-neutral-700 hover:border-neutral-600'
        }`}
      >
        <span
          aria-hidden="true"
          className={`block w-2 h-2 rounded-none transition-transform duration-150 ${
            checked ? 'translate-x-3.5 bg-black' : 'translate-x-0 bg-neutral-500'
          }`}
        />
      </button>
    </div>
  );
}

interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  fullWidth?: boolean;
}

interface SegmentedGridProps<T extends string> {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  cols?: 2 | 3;
  ariaLabel?: string;
}

export function SegmentedGrid<T extends string>({
  options,
  value,
  onChange,
  cols = 2,
  ariaLabel,
}: SegmentedGridProps<T>) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={`grid gap-1 bg-neutral-950 p-1 border border-neutral-800 rounded-none ${
        cols === 3 ? 'grid-cols-3' : 'grid-cols-2'
      }`}
    >
      {options.map((opt) => {
        const isActive = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={isActive}
            onClick={() => onChange(opt.value)}
            className={`text-[10px] uppercase tracking-wider font-semibold py-1 px-1.5 rounded-none truncate transition-colors cursor-pointer focus-visible:outline focus-visible:outline-neutral-500 ${
              opt.fullWidth ? 'col-span-full' : ''
            } ${
              isActive
                ? 'bg-neutral-800 text-white'
                : 'text-neutral-500 hover:text-neutral-300 hover:bg-neutral-900/60'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

interface SliderPreset {
  readonly label: string;
  readonly value: number;
}

interface PresetSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  formattedValue: React.ReactNode;
  onChange: (next: number) => void;
  presets?: readonly SliderPreset[];
  className?: string;
}

export function PresetSlider({
  label,
  value,
  min,
  max,
  step,
  formattedValue,
  onChange,
  presets,
  className = '',
}: PresetSliderProps) {
  const inputId = useId();

  return (
    <div className={`flex flex-col gap-2 md:gap-1.5 ${className}`}>
      <div className="flex items-center justify-between">
        <label
          htmlFor={inputId}
          className="text-[9px] uppercase tracking-wider text-neutral-500 font-semibold"
        >
          {label}
        </label>
        <span className="text-[11px] font-mono tabular-nums text-neutral-200">
          {formattedValue}
        </span>
      </div>
      <input
        id={inputId}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="pulso-range"
      />
      {presets && presets.length > 0 && (
        <div className="grid grid-cols-3 gap-1 bg-neutral-950 p-1 border border-neutral-800">
          {presets.map((preset) => {
            const isActive = Math.abs(value - preset.value) < 0.05;
            return (
              <button
                key={preset.label}
                type="button"
                onClick={() => onChange(preset.value)}
                className={`text-[10px] uppercase tracking-wider font-semibold py-1.5 md:py-1 transition-colors cursor-pointer ${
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
      )}
    </div>
  );
}

interface CustomSelectOption {
  value: string;
  label: string;
}

interface CustomSelectProps {
  label: string;
  value: string;
  options: CustomSelectOption[];
  onChange: (value: string) => void;
}

export function CustomSelect({ label, value, options, onChange }: CustomSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const handleClose = useCallback(() => setIsOpen(false), []);

  useDismissableOverlay({
    isOpen,
    onDismiss: handleClose,
    containerRef,
    dismissOnEscape: true,
    dismissOnOutsideClick: true,
  });

  const activeOption = options.find((o) => o.value === value);

  return (
    <div ref={containerRef} className="relative">
      <span className="block text-[9px] uppercase tracking-wider text-neutral-500 mb-1.5 font-semibold select-none">
        {label}
      </span>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((prev) => !prev)}
        className={`w-full flex items-center justify-between gap-1.5 bg-neutral-950 border text-xs py-1.5 px-2 rounded-none transition-colors cursor-pointer focus-visible:outline focus-visible:outline-neutral-500 ${
          isOpen
            ? 'border-neutral-600 text-white'
            : 'border-neutral-800 text-neutral-300 hover:border-neutral-700 hover:text-white'
        }`}
      >
        <span className="truncate">{activeOption?.label ?? value}</span>
        <ChevronDown
          className={`w-3 h-3 text-neutral-500 shrink-0 transition-transform duration-150 ${
            isOpen ? 'rotate-180 text-neutral-300' : ''
          }`}
          strokeWidth={2}
          aria-hidden="true"
        />
      </button>

      {isOpen && (
        <div
          role="listbox"
          aria-label={label}
          className="absolute left-0 right-0 mt-1 z-80 bg-[#0d0d0d] border border-neutral-700 rounded-none py-1 shadow-2xl max-h-48 overflow-y-auto custom-scrollbar"
        >
          {options.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => {
                  onChange(opt.value);
                  setIsOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-2 text-left text-xs px-2.5 py-1.5 transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-neutral-800 text-white font-medium'
                    : 'text-neutral-400 hover:bg-neutral-900 hover:text-white'
                }`}
              >
                <span className="truncate">{opt.label}</span>
                {isSelected && <Check className="w-3 h-3 text-neutral-200 shrink-0" strokeWidth={2.5} aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface CustomCheckboxProps {
  checked: boolean;
  onChange: () => void;
  ariaLabel?: string;
}

export function CustomCheckbox({ checked, onChange, ariaLabel }: CustomCheckboxProps) {
  return (
    <span className="relative inline-flex items-center justify-center shrink-0">
      <input
        type="checkbox"
        checked={checked}
        onChange={onChange}
        aria-label={ariaLabel}
        className="sr-only peer"
      />
      <span
        aria-hidden="true"
        className={`w-3.5 h-3.5 rounded-none border flex items-center justify-center transition-colors peer-focus-visible:outline peer-focus-visible:outline-neutral-500 ${
          checked
            ? 'bg-neutral-200 border-neutral-200 text-black'
            : 'bg-neutral-950 border-neutral-700 group-hover/item:border-neutral-500'
        }`}
      >
        {checked && <Check className="w-2.5 h-2.5" strokeWidth={3} />}
      </span>
    </span>
  );
}
