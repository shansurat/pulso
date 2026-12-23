'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Funnel, RotateCcw, Search, SlidersVertical, X } from 'lucide-react';
import {
  GraphConfig,
  LinkColorMode,
  NodeColorMode,
  NodeSizeBasis,
} from '../hooks/useGraphConfig';
import { LeagueOption } from '../hooks/useGraphData';
import {
  ALL_MATCH_FORMATS,
  MATCH_FORMAT_LABELS,
  formatMatchType,
} from '../utils/helpers';
import { getLeagueColor } from '../utils/leagues';
import {
  CustomCheckbox,
  CustomSelect,
  SegmentedGrid,
  ToggleSwitch,
} from './ui/OverlayControls';

export type DockTab = 'filters' | 'display';

interface ControlDockProps {
  activeTab: DockTab | null;
  onChangeTab: (tab: DockTab | null) => void;
  onOpenMobileSearch: () => void;

  // Data filters
  selectedLeagues: string[] | null;
  setSelectedLeagues: (leagues: string[] | null) => void;
  availableLeagues: LeagueOption[];
  selectedFormats: string[];
  setSelectedFormats: (formats: string[]) => void;
  selectedYear: string;
  setSelectedYear: (year: string) => void;
  selectedMatchType: string;
  setSelectedMatchType: (type: string) => void;
  availableYears: number[];
  availableMatchTypes: string[];
  officialOnly: boolean;
  setOfficialOnly: (official: boolean) => void;
  onResetFilters: () => void;

  // Unified display & camera config
  config: GraphConfig;
  isConfigModified: boolean;
  onUpdateConfig: (partial: Partial<GraphConfig>) => void;
  onResetConfig: () => void;
}

const SIZE_BASIS_OPTIONS: readonly { value: NodeSizeBasis; label: string }[] = [
  { value: 'battles', label: 'Total Battles' },
  { value: 'views', label: 'Total Views' },
];

const NODE_COLOR_OPTIONS: readonly { value: NodeColorMode; label: string }[] = [
  { value: 'winRate', label: 'Win Rate' },
  { value: 'group', label: 'Group' },
  { value: 'views', label: 'Views' },
  { value: 'battles', label: 'Battles' },
];

const LINK_COLOR_OPTIONS: readonly { value: LinkColorMode; label: string }[] = [
  { value: 'relation', label: 'Relation' },
  { value: 'battle_type', label: 'Battle Type' },
  { value: 'format', label: 'Format' },
  { value: 'league', label: 'League' },
];

const THICKNESS_PRESETS = [
  { label: 'Thin', value: 0.4 },
  { label: 'Default', value: 1.0 },
  { label: 'Bold', value: 2.0 },
] as const;

const SENSITIVITY_PRESETS = [
  { label: 'Slow', value: 0.6 },
  { label: 'Default', value: 1.0 },
  { label: 'Fast', value: 1.6 },
] as const;

export function ControlDock({
  activeTab,
  onChangeTab,
  onOpenMobileSearch,
  selectedLeagues,
  setSelectedLeagues,
  availableLeagues,
  selectedFormats,
  setSelectedFormats,
  selectedYear,
  setSelectedYear,
  selectedMatchType,
  setSelectedMatchType,
  availableYears,
  availableMatchTypes,
  officialOnly,
  setOfficialOnly,
  onResetFilters,
  config,
  isConfigModified,
  onUpdateConfig,
  onResetConfig,
}: ControlDockProps) {
  const [leagueSearch, setLeagueSearch] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (selectedLeagues !== null) count++;
    if (selectedFormats.length !== ALL_MATCH_FORMATS.length) count++;
    if (selectedYear !== 'All') count++;
    if (selectedMatchType !== 'All') count++;
    if (officialOnly) count++;
    return count;
  }, [selectedLeagues, selectedFormats, selectedYear, selectedMatchType, officialOnly]);

  const filteredLeagues = useMemo(() => {
    const q = leagueSearch.trim().toLowerCase();
    if (!q) return availableLeagues;
    return availableLeagues.filter((l) => l.name.toLowerCase().includes(q));
  }, [availableLeagues, leagueSearch]);

  const yearOptions = useMemo(
    () => [
      { value: 'All', label: 'All Time' },
      ...availableYears.map((y) => ({ value: String(y), label: String(y) })),
    ],
    [availableYears]
  );

  const matchTypeOptions = useMemo(
    () => [
      { value: 'All', label: 'All Classes' },
      ...availableMatchTypes.map((t) => ({ value: t, label: formatMatchType(t) })),
    ],
    [availableMatchTypes]
  );

  // Close desktop dropdown on outside click & close either mode on Escape
  useEffect(() => {
    if (!activeTab) return;
    const handlePointerDown = (ev: MouseEvent) => {
      if (window.innerWidth < 768) return; // Mobile uses its own backdrop scrim
      if (containerRef.current && !containerRef.current.contains(ev.target as Node)) {
        onChangeTab(null);
      }
    };
    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && !ev.defaultPrevented) {
        ev.preventDefault();
        onChangeTab(null);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [activeTab, onChangeTab]);

  const toggleTab = (tab: DockTab) => {
    onChangeTab(activeTab === tab ? null : tab);
  };

  const toggleFormat = (formatKey: string) => {
    const isChecked = selectedFormats.includes(formatKey);
    if (isChecked) {
      const next = selectedFormats.filter((f) => f !== formatKey);
      setSelectedFormats(next.length === 0 ? [...ALL_MATCH_FORMATS] : next);
    } else {
      setSelectedFormats([...selectedFormats, formatKey]);
    }
  };

  const toggleLeague = (leagueName: string) => {
    if (selectedLeagues === null) {
      setSelectedLeagues([leagueName]);
    } else if (selectedLeagues.includes(leagueName)) {
      const next = selectedLeagues.filter((l) => l !== leagueName);
      setSelectedLeagues(next.length === 0 ? null : next);
    } else {
      const next = [...selectedLeagues, leagueName];
      setSelectedLeagues(next.length === availableLeagues.length ? null : next);
    }
  };

  const filtersBody = (
    <div className="flex flex-col gap-3.5">
      {/* Matchup Formats — Instant 1-Click Toggle Chip Grid */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[9px] uppercase tracking-wider text-neutral-500 font-semibold select-none">
            Matchup Formats ({selectedFormats.length}/{ALL_MATCH_FORMATS.length})
          </span>
          {selectedFormats.length !== ALL_MATCH_FORMATS.length && (
            <button
              type="button"
              onClick={() => setSelectedFormats([...ALL_MATCH_FORMATS])}
              className="text-[9px] uppercase tracking-wider text-neutral-400 hover:text-white transition-colors cursor-pointer"
            >
              All
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5 md:gap-1">
          {ALL_MATCH_FORMATS.map((formatKey) => {
            const isActive = selectedFormats.includes(formatKey);
            return (
              <button
                key={formatKey}
                type="button"
                aria-pressed={isActive}
                onClick={() => toggleFormat(formatKey)}
                className={`text-[11px] md:text-[10px] font-medium px-2.5 py-1.5 md:px-2 md:py-1 border rounded-none transition-colors cursor-pointer focus-visible:outline focus-visible:outline-1 focus-visible:outline-neutral-500 ${
                  isActive
                    ? 'bg-neutral-800 border-neutral-600 text-white'
                    : 'bg-neutral-950 border-neutral-800/80 text-neutral-500 hover:text-neutral-300 hover:border-neutral-700'
                }`}
              >
                {MATCH_FORMAT_LABELS[formatKey]}
              </button>
            );
          })}
        </div>
      </div>

      {/* Leagues — Inline Scrollable List */}
      <div className="flex flex-col gap-1.5 border-t border-neutral-900 pt-3">
        <div className="flex items-center justify-between">
          <span className="text-[9px] uppercase tracking-wider text-neutral-500 font-semibold select-none">
            Leagues ({selectedLeagues === null ? 'All' : `${selectedLeagues.length}/${availableLeagues.length}`})
          </span>
          {selectedLeagues !== null && (
            <button
              type="button"
              onClick={() => setSelectedLeagues(null)}
              className="text-[9px] uppercase tracking-wider text-neutral-400 hover:text-white transition-colors cursor-pointer"
            >
              All
            </button>
          )}
        </div>

        {availableLeagues.length > 6 && (
          <div className="flex items-center bg-neutral-950 border border-neutral-800 px-2 py-1.5 md:py-1">
            <Search className="w-3.5 h-3.5 md:w-3 md:h-3 text-neutral-600 mr-1.5 shrink-0" strokeWidth={2} aria-hidden="true" />
            <input
              type="text"
              value={leagueSearch}
              onChange={(e) => setLeagueSearch(e.target.value)}
              placeholder="Filter leagues..."
              className="w-full bg-transparent text-base md:text-[11px] text-neutral-200 placeholder-neutral-600 focus:outline-none"
            />
            {leagueSearch && (
              <button
                type="button"
                onClick={() => setLeagueSearch('')}
                aria-label="Clear league search"
                className="text-neutral-600 hover:text-neutral-300 cursor-pointer p-0.5"
              >
                <X className="w-3.5 h-3.5 md:w-3 md:h-3" strokeWidth={2} aria-hidden="true" />
              </button>
            )}
          </div>
        )}

        <div className="max-h-44 md:max-h-40 overflow-y-auto overscroll-contain custom-scrollbar border border-neutral-800/80 bg-neutral-950/60 p-1 flex flex-col gap-0.5">
          {filteredLeagues.map((league) => {
            const isChecked =
              selectedLeagues !== null && selectedLeagues.includes(league.name);
            return (
              <label
                key={league.name}
                className={`group/item flex items-center justify-between gap-2 text-xs cursor-pointer select-none py-2 md:py-1 px-2 md:px-1.5 transition-colors ${
                  isChecked
                    ? 'text-white bg-neutral-900/90'
                    : 'text-neutral-400 hover:text-white hover:bg-neutral-900/60'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <CustomCheckbox
                    checked={isChecked}
                    onChange={() => toggleLeague(league.name)}
                    ariaLabel={`Filter by ${league.name}`}
                  />
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: getLeagueColor(league.name) }}
                  />
                  <span className="truncate">{league.name}</span>
                </span>
                <span className="text-[10px] font-mono tabular-nums text-neutral-600 shrink-0">
                  {league.count}
                </span>
              </label>
            );
          })}
          {filteredLeagues.length === 0 && (
            <div className="px-2 py-2.5 text-[11px] text-neutral-600 text-center">
              No matching leagues
            </div>
          )}
        </div>
      </div>

      {/* Time Horizon & Match Classification — 2-Column Row */}
      <div className="grid grid-cols-2 gap-2 border-t border-neutral-900 pt-3">
        <CustomSelect
          label="Time Horizon"
          value={selectedYear}
          options={yearOptions}
          onChange={setSelectedYear}
        />
        <CustomSelect
          label="Classification"
          value={selectedMatchType}
          options={matchTypeOptions}
          onChange={setSelectedMatchType}
        />
      </div>

      {/* Official Battles Only */}
      <div className="border-t border-neutral-900 pt-3">
        <ToggleSwitch
          label="Official Only"
          sublabel="Judged battles with recorded results"
          checked={officialOnly}
          onChange={setOfficialOnly}
          ariaLabel="Toggle Official Battles Only"
        />
      </div>
    </div>
  );

  const displayBody = (
    <div className="flex flex-col gap-3.5">
      {/* NODES SECTION */}
      <div className="flex flex-col gap-2.5">
        <span className="text-[9px] uppercase tracking-widest text-neutral-400 font-bold">
          Nodes
        </span>

        <div>
          <span className="block text-[9px] uppercase tracking-wider text-neutral-500 mb-1.5 font-semibold">
            Sizing Basis
          </span>
          <SegmentedGrid
            options={SIZE_BASIS_OPTIONS}
            value={config.sizeBasis}
            onChange={(sizeBasis) => onUpdateConfig({ sizeBasis })}
            cols={2}
            ariaLabel="Node Sizing Basis"
          />
        </div>

        <div>
          <span className="block text-[9px] uppercase tracking-wider text-neutral-500 mb-1.5 font-semibold">
            Color Mode
          </span>
          <SegmentedGrid
            options={NODE_COLOR_OPTIONS}
            value={config.colorMode}
            onChange={(colorMode) => onUpdateConfig({ colorMode })}
            cols={2}
            ariaLabel="Node Color Mode"
          />
        </div>
      </div>

      {/* LINKS SECTION */}
      <div className="flex flex-col gap-2.5 border-t border-neutral-900 pt-3">
        <span className="text-[9px] uppercase tracking-widest text-neutral-400 font-bold">
          Links
        </span>

        <div>
          <span className="block text-[9px] uppercase tracking-wider text-neutral-500 mb-1.5 font-semibold">
            Color Mode
          </span>
          <SegmentedGrid
            options={LINK_COLOR_OPTIONS}
            value={config.linkColorMode}
            onChange={(linkColorMode) => onUpdateConfig({ linkColorMode })}
            cols={2}
            ariaLabel="Link Color Mode"
          />
        </div>

        <div className="flex flex-col gap-2 md:gap-1.5">
          <div className="flex items-center justify-between">
            <label
              htmlFor="link-thickness-slider"
              className="text-[9px] uppercase tracking-wider text-neutral-500 font-semibold"
            >
              Thickness
            </label>
            <span className="text-[11px] font-mono tabular-nums text-neutral-200">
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
            onChange={(e) => onUpdateConfig({ linkThickness: parseFloat(e.target.value) })}
            className="pulso-range"
          />
          <div className="grid grid-cols-3 gap-1 bg-neutral-950 p-1 border border-neutral-800">
            {THICKNESS_PRESETS.map((preset) => {
              const isActive = Math.abs(config.linkThickness - preset.value) < 0.05;
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => onUpdateConfig({ linkThickness: preset.value })}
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
        </div>

        <ToggleSwitch
          label="Adaptive Thickness"
          sublabel="Thinner on dense hubs, bolder on sparse nodes"
          checked={config.adaptiveLinkThickness}
          onChange={(adaptiveLinkThickness) => onUpdateConfig({ adaptiveLinkThickness })}
          ariaLabel="Toggle Adaptive Link Thickness"
        />

        <div className="flex flex-col gap-2 md:gap-1.5 pt-0.5">
          <div className="flex items-center justify-between">
            <label
              htmlFor="link-opacity-slider"
              className="text-[9px] uppercase tracking-wider text-neutral-500 font-semibold"
            >
              Opacity
            </label>
            <span className="text-[11px] font-mono tabular-nums text-neutral-200">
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
            onChange={(e) => onUpdateConfig({ linkOpacity: parseFloat(e.target.value) })}
            className="pulso-range"
          />
        </div>

        <ToggleSwitch
          label="Background Links"
          sublabel="Show dimmed links while inspecting"
          checked={config.showBackgroundLinks}
          onChange={(showBackgroundLinks) => onUpdateConfig({ showBackgroundLinks })}
          ariaLabel="Toggle Background Links"
        />
      </div>

      {/* LABELS SECTION */}
      <div className="flex flex-col gap-2.5 border-t border-neutral-900 pt-3">
        <span className="text-[9px] uppercase tracking-widest text-neutral-400 font-bold">
          Labels
        </span>

        <ToggleSwitch
          label="Node Labels"
          checked={config.showLabels}
          onChange={(showLabels) => onUpdateConfig({ showLabels })}
          ariaLabel="Toggle Show Node Labels"
        />
        <ToggleSwitch
          label="Neighbor Labels"
          sublabel="Show connected names when inspecting"
          checked={config.showNeighborLabels}
          onChange={(showNeighborLabels) => onUpdateConfig({ showNeighborLabels })}
          disabled={!config.showLabels}
          ariaLabel="Toggle Show Neighbor Labels"
        />
      </div>

      {/* CAMERA & MOTION SECTION */}
      <div className="flex flex-col gap-2.5 border-t border-neutral-900 pt-3">
        <span className="text-[9px] uppercase tracking-widest text-neutral-400 font-bold">
          Camera &amp; Motion
        </span>

        <div className="flex flex-col gap-2 md:gap-1.5">
          <div className="flex items-center justify-between">
            <label
              htmlFor="camera-sensitivity-slider"
              className="text-[9px] uppercase tracking-wider text-neutral-500 font-semibold"
            >
              Movement Sensitivity
            </label>
            <span className="text-[11px] font-mono tabular-nums text-neutral-200">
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
            onChange={(e) =>
              onUpdateConfig({ cameraSensitivity: parseFloat(e.target.value) })
            }
            className="pulso-range"
          />
          <div className="grid grid-cols-3 gap-1 bg-neutral-950 p-1 border border-neutral-800">
            {SENSITIVITY_PRESETS.map((preset) => {
              const isActive = Math.abs(config.cameraSensitivity - preset.value) < 0.05;
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => onUpdateConfig({ cameraSensitivity: preset.value })}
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
        </div>

        <div className="[@media(pointer:coarse)]:hidden">
          <ToggleSwitch
            label="Cursor Parallax"
            checked={config.cursorParallax}
            onChange={(cursorParallax) => onUpdateConfig({ cursorParallax })}
            ariaLabel="Toggle Cursor Parallax"
          />
        </div>

        <ToggleSwitch
          label="Idle Orbit"
          checked={config.ambientDrift}
          onChange={(ambientDrift) => onUpdateConfig({ ambientDrift })}
          ariaLabel="Toggle Idle Orbit"
        />
      </div>
    </div>
  );

  return (
    <>
      <div
        ref={containerRef}
        className="absolute top-6 right-6 max-md:top-[max(1rem,env(safe-area-inset-top))] max-md:right-4 z-[62] pointer-events-auto flex flex-col items-end"
      >
        {/* Top-Right Single-Row Control Dock Bar (adds [🔍] Search trigger on mobile) */}
        <div className="flex items-center bg-[#0d0d0d]/95 backdrop-blur-md border border-neutral-800 shadow-2xl rounded-none">
          <button
            type="button"
            onClick={onOpenMobileSearch}
            aria-label="Open Search"
            className="md:hidden flex items-center justify-center w-9 h-9 text-neutral-400 hover:bg-neutral-900 hover:text-white transition-colors cursor-pointer border-r border-neutral-800 focus-visible:outline focus-visible:outline-1 focus-visible:outline-neutral-500"
          >
            <Search className="w-4 h-4 shrink-0" strokeWidth={2} aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => toggleTab('filters')}
            aria-expanded={activeTab === 'filters'}
            aria-label="Toggle Data Filters"
            className={`flex items-center justify-center gap-1.5 px-3 py-2 max-md:min-w-9 max-md:h-9 max-md:px-2.5 text-[10px] uppercase tracking-wider font-semibold transition-colors cursor-pointer border-r border-neutral-800 focus-visible:outline focus-visible:outline-1 focus-visible:outline-neutral-500 ${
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
            className={`flex items-center justify-center gap-1.5 px-3 py-2 max-md:min-w-9 max-md:h-9 max-md:px-2.5 text-[10px] uppercase tracking-wider font-semibold transition-colors cursor-pointer focus-visible:outline focus-visible:outline-1 focus-visible:outline-neutral-500 ${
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

        {/* Desktop Collapsible Dropdown Drawer (md+) */}
        {activeTab && (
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
                  onClick={activeTab === 'filters' ? onResetFilters : onResetConfig}
                  disabled={activeTab === 'filters' ? activeFilterCount === 0 : !isConfigModified}
                  className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wider text-neutral-400 hover:text-white disabled:text-neutral-700 disabled:cursor-default transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-2.5 h-2.5" strokeWidth={2} aria-hidden="true" />
                  <span>Reset</span>
                </button>
                <button
                  type="button"
                  onClick={() => onChangeTab(null)}
                  aria-label="Close panel"
                  className="text-neutral-500 hover:text-white transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                </button>
              </div>
            </div>

            {activeTab === 'filters' ? filtersBody : displayBody}
          </div>
        )}
      </div>

      {/* Mobile Full-Width Bottom Sheet (< md) */}
      {activeTab && (
        <div className="md:hidden fixed inset-0 z-[70] pointer-events-auto">
          <div
            aria-hidden="true"
            onClick={() => onChangeTab(null)}
            className="absolute inset-0 bg-black/60 backdrop-blur-[2px]"
          />

          <div
            role="dialog"
            aria-label={activeTab === 'filters' ? 'Data Filters' : 'Display & Camera Config'}
            onWheel={(ev) => ev.stopPropagation()}
            className="fixed inset-x-0 bottom-0 max-h-[80dvh] flex flex-col bg-[#0d0d0d] border-t border-neutral-800 shadow-2xl rounded-none"
          >
            {/* Subtle drag bar indicator */}
            <div className="flex justify-center pt-2 pb-1 shrink-0" aria-hidden="true">
              <div className="w-8 h-0.5 bg-neutral-700" />
            </div>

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
                  onClick={activeTab === 'filters' ? onResetFilters : onResetConfig}
                  disabled={activeTab === 'filters' ? activeFilterCount === 0 : !isConfigModified}
                  className="inline-flex items-center gap-1 px-1.5 py-1 text-[10px] uppercase tracking-wider text-neutral-400 hover:text-white disabled:text-neutral-700 disabled:cursor-default transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" strokeWidth={2} aria-hidden="true" />
                  <span>Reset</span>
                </button>
                <button
                  type="button"
                  onClick={() => onChangeTab(null)}
                  aria-label="Close panel"
                  className="p-1.5 text-neutral-400 hover:text-white transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Scrollable Sheet Body */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain custom-scrollbar px-4 pt-3.5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
              {activeTab === 'filters' ? filtersBody : displayBody}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
