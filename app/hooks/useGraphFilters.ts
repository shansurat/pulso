'use client';

import { useCallback, useMemo, useState } from 'react';
import { ALL_MATCH_FORMATS } from '../utils/helpers';

export interface GraphFilterState {
  selectedLeagues: string[] | null;
  selectedFormats: string[];
  selectedYear: string;
  selectedMatchType: string;
  officialOnly: boolean;
}

export interface GraphFilterActions {
  setSelectedLeagues: (leagues: string[] | null) => void;
  setSelectedFormats: (formats: string[]) => void;
  setSelectedYear: (year: string) => void;
  setSelectedMatchType: (type: string) => void;
  setOfficialOnly: (official: boolean) => void;
  resetFilters: () => void;
}

export function useGraphFilters(onFilterChange?: () => void) {
  const [selectedLeagues, setSelectedLeaguesRaw] = useState<string[] | null>(null);
  const [selectedFormats, setSelectedFormatsRaw] = useState<string[]>([...ALL_MATCH_FORMATS]);
  const [selectedYear, setSelectedYearRaw] = useState<string>('All');
  const [selectedMatchType, setSelectedMatchTypeRaw] = useState<string>('All');
  const [officialOnly, setOfficialOnlyRaw] = useState<boolean>(false);

  const setSelectedLeagues = useCallback(
    (leagues: string[] | null) => {
      onFilterChange?.();
      setSelectedLeaguesRaw(leagues);
    },
    [onFilterChange]
  );

  const setSelectedFormats = useCallback(
    (formats: string[]) => {
      onFilterChange?.();
      setSelectedFormatsRaw(formats);
    },
    [onFilterChange]
  );

  const setSelectedYear = useCallback(
    (year: string) => {
      onFilterChange?.();
      setSelectedYearRaw(year);
    },
    [onFilterChange]
  );

  const setSelectedMatchType = useCallback(
    (type: string) => {
      onFilterChange?.();
      setSelectedMatchTypeRaw(type);
    },
    [onFilterChange]
  );

  const setOfficialOnly = useCallback(
    (official: boolean) => {
      onFilterChange?.();
      setOfficialOnlyRaw(official);
    },
    [onFilterChange]
  );

  const resetFilters = useCallback(() => {
    onFilterChange?.();
    setSelectedLeaguesRaw(null);
    setSelectedFormatsRaw([...ALL_MATCH_FORMATS]);
    setSelectedYearRaw('All');
    setSelectedMatchTypeRaw('All');
    setOfficialOnlyRaw(false);
  }, [onFilterChange]);

  const filters = useMemo<GraphFilterState>(
    () => ({
      selectedLeagues,
      selectedFormats,
      selectedYear,
      selectedMatchType,
      officialOnly,
    }),
    [selectedLeagues, selectedFormats, selectedYear, selectedMatchType, officialOnly]
  );

  const actions = useMemo<GraphFilterActions>(
    () => ({
      setSelectedLeagues,
      setSelectedFormats,
      setSelectedYear,
      setSelectedMatchType,
      setOfficialOnly,
      resetFilters,
    }),
    [
      setSelectedLeagues,
      setSelectedFormats,
      setSelectedYear,
      setSelectedMatchType,
      setOfficialOnly,
      resetFilters,
    ]
  );

  return { filters, actions };
}
