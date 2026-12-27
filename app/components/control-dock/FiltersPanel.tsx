'use client';

import React, { useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import {
  ALL_MATCH_FORMATS,
  MATCH_FORMAT_LABELS,
  formatMatchType,
} from '../../utils/helpers';
import { getLeagueColor } from '../../utils/leagues';
import type { LeagueOption } from '../../types/graph';
import type { GraphFilterActions, GraphFilterState } from '../../hooks/useGraphFilters';
import {
  CustomCheckbox,
  CustomSelect,
  ToggleSwitch,
} from '../ui/OverlayControls';

interface FiltersPanelProps {
  filters: GraphFilterState;
  actions: GraphFilterActions;
  availableLeagues: LeagueOption[];
  availableYears: number[];
  availableMatchTypes: string[];
}

export function FiltersPanel({
  filters,
  actions,
  availableLeagues,
  availableYears,
  availableMatchTypes,
}: FiltersPanelProps) {
  const [leagueSearch, setLeagueSearch] = useState('');

  const {
    selectedLeagues,
    selectedFormats,
    selectedYear,
    selectedMatchType,
    officialOnly,
  } = filters;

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

  const toggleFormat = (formatKey: string) => {
    const isChecked = selectedFormats.includes(formatKey);
    if (isChecked) {
      const next = selectedFormats.filter((f) => f !== formatKey);
      actions.setSelectedFormats(next.length === 0 ? [...ALL_MATCH_FORMATS] : next);
    } else {
      actions.setSelectedFormats([...selectedFormats, formatKey]);
    }
  };

  const toggleLeague = (leagueName: string) => {
    if (selectedLeagues === null) {
      actions.setSelectedLeagues([leagueName]);
    } else if (selectedLeagues.includes(leagueName)) {
      const next = selectedLeagues.filter((l) => l !== leagueName);
      actions.setSelectedLeagues(next.length === 0 ? null : next);
    } else {
      const next = [...selectedLeagues, leagueName];
      actions.setSelectedLeagues(next.length === availableLeagues.length ? null : next);
    }
  };

  return (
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
              onClick={() => actions.setSelectedFormats([...ALL_MATCH_FORMATS])}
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
                className={`text-[11px] md:text-[10px] font-medium px-2.5 py-1.5 md:px-2 md:py-1 border rounded-none transition-colors cursor-pointer focus-visible:outline focus-visible:outline-neutral-500 ${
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
              onClick={() => actions.setSelectedLeagues(null)}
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
          onChange={actions.setSelectedYear}
        />
        <CustomSelect
          label="Classification"
          value={selectedMatchType}
          options={matchTypeOptions}
          onChange={actions.setSelectedMatchType}
        />
      </div>

      {/* Official Battles Only */}
      <div className="border-t border-neutral-900 pt-3">
        <ToggleSwitch
          label="Official Only"
          sublabel="Judged battles with recorded results"
          checked={officialOnly}
          onChange={actions.setOfficialOnly}
          ariaLabel="Toggle Official Battles Only"
        />
      </div>
    </div>
  );
}
