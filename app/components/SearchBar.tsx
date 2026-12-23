'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Search, Swords, Users, X } from 'lucide-react';
import { GraphNode } from '../hooks/useGraphData';
import { formatMatchFormat, getTeamTierLabel } from '../utils/helpers';
import { getTeamNodeColor } from '../utils/geometries';

interface SearchBarProps {
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  results: GraphNode[];
  onSelect: (node: GraphNode) => void;
}

export function SearchBar({
  searchQuery,
  setSearchQuery,
  results,
  onSelect,
}: SearchBarProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const visibleResults = results.slice(0, 40);
  const clampedActiveIndex =
    visibleResults.length > 0 ? Math.min(activeIndex, visibleResults.length - 1) : -1;
  const showDropdown = isOpen && searchQuery.trim().length > 0;

  // Global "/" shortcut to focus search input when not already typing
  useEffect(() => {
    const handleGlobalKeyDown = (ev: KeyboardEvent) => {
      if (ev.key !== '/' || ev.metaKey || ev.ctrlKey || ev.altKey) return;
      const target = ev.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }
      ev.preventDefault();
      inputRef.current?.focus();
      setIsOpen(true);
    };
    document.addEventListener('keydown', handleGlobalKeyDown);
    return () => document.removeEventListener('keydown', handleGlobalKeyDown);
  }, []);

  // Dismiss dropdown on outside click
  useEffect(() => {
    if (!showDropdown) return;
    const handlePointerDown = (ev: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(ev.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [showDropdown]);

  // Keep active keyboard-navigated item scrolled into view
  useEffect(() => {
    if (!showDropdown || clampedActiveIndex < 0 || !listRef.current) return;
    const el = listRef.current.children[clampedActiveIndex] as HTMLElement | undefined;
    el?.scrollIntoView({ block: 'nearest' });
  }, [clampedActiveIndex, showDropdown]);

  const handleSelectNode = (node: GraphNode) => {
    onSelect(node);
    setSearchQuery('');
    setIsOpen(false);
    setActiveIndex(0);
    inputRef.current?.blur();
  };

  const handleInputKeyDown = (ev: React.KeyboardEvent<HTMLInputElement>) => {
    if (ev.key === 'Escape') {
      ev.preventDefault();
      setIsOpen(false);
      if (searchQuery) setSearchQuery('');
      inputRef.current?.blur();
      return;
    }

    if (!showDropdown || visibleResults.length === 0) return;

    if (ev.key === 'ArrowDown') {
      ev.preventDefault();
      setActiveIndex((prev) => (prev + 1) % visibleResults.length);
    } else if (ev.key === 'ArrowUp') {
      ev.preventDefault();
      setActiveIndex((prev) => (prev - 1 + visibleResults.length) % visibleResults.length);
    } else if (ev.key === 'Enter' && clampedActiveIndex >= 0) {
      ev.preventDefault();
      handleSelectNode(visibleResults[clampedActiveIndex]);
    }
  };

  return (
    <div
      ref={containerRef}
      className="absolute top-6 left-1/2 -translate-x-1/2 w-96 max-md:top-14 max-md:left-4 max-md:right-4 max-md:translate-x-0 max-md:w-auto z-[65] pointer-events-auto"
    >
      <div className="relative">
        <div
          className={`flex items-center bg-[#0d0d0d]/95 backdrop-blur-md border shadow-2xl px-3 py-2 rounded-none transition-colors ${
            isFocused ? 'border-neutral-600' : 'border-neutral-800 hover:border-neutral-700'
          }`}
        >
          <Search
            className={`w-3.5 h-3.5 mr-2 shrink-0 transition-colors ${
              isFocused ? 'text-neutral-300' : 'text-neutral-500'
            }`}
            strokeWidth={2}
            aria-hidden="true"
          />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-label="Search emcee, team, or battle"
            aria-expanded={showDropdown}
            aria-controls="pulso-search-results"
            aria-autocomplete="list"
            placeholder="Search emcee, team, or battle..."
            value={searchQuery}
            onFocus={() => {
              setIsFocused(true);
              setIsOpen(true);
            }}
            onBlur={() => setIsFocused(false)}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setIsOpen(true);
              setActiveIndex(0);
            }}
            onKeyDown={handleInputKeyDown}
            className="w-full bg-transparent text-neutral-200 text-xs focus:outline-none placeholder-neutral-600"
          />

          {searchQuery ? (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setActiveIndex(0);
                inputRef.current?.focus();
              }}
              aria-label="Clear search"
              className="ml-1.5 text-neutral-500 hover:text-white transition-colors cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
            </button>
          ) : (
            !isFocused && (
              <kbd className="max-md:hidden ml-2 px-1.5 py-0.5 text-[9px] font-mono text-neutral-500 bg-neutral-900 border border-neutral-800 shrink-0 select-none">
                /
              </kbd>
            )
          )}
        </div>

        {showDropdown && (
          <div
            ref={listRef}
            id="pulso-search-results"
            role="listbox"
            className="absolute top-full left-0 right-0 mt-1 bg-[#0d0d0d]/95 backdrop-blur-md border border-neutral-800 max-h-64 overflow-y-auto custom-scrollbar shadow-2xl rounded-none"
          >
            {visibleResults.map((node, idx) => {
              const isHighlighted = idx === clampedActiveIndex;
              const memberCount = node.group === 'Team' ? (node.memberIds?.length ?? 0) : 0;
              const teamColor = node.group === 'Team' ? getTeamNodeColor(memberCount) : null;

              return (
                <button
                  key={node.id}
                  type="button"
                  role="option"
                  aria-selected={isHighlighted}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onMouseDown={(ev) => {
                    // Prevent input blur before selection fires
                    ev.preventDefault();
                    handleSelectNode(node);
                  }}
                  className={`w-full text-left px-3 py-2 text-xs flex items-center gap-2.5 transition-colors border-none cursor-pointer ${
                    isHighlighted
                      ? 'bg-neutral-800/90 text-white'
                      : 'text-neutral-400 hover:bg-neutral-900 hover:text-white'
                  }`}
                >
                  {node.avatar_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={node.avatar_url}
                      alt=""
                      className="w-5 h-5 rounded-none object-cover border border-neutral-800 shrink-0"
                    />
                  ) : node.group === 'Battle' ? (
                    <div className="w-5 h-5 bg-[#eab308]/10 border border-[#eab308]/30 flex items-center justify-center shrink-0 rounded-none text-[#eab308]">
                      <Swords className="w-3 h-3" strokeWidth={2} aria-hidden="true" />
                    </div>
                  ) : node.group === 'Team' && teamColor ? (
                    <div
                      className="w-5 h-5 border flex items-center justify-center shrink-0 rounded-none"
                      style={{
                        color: teamColor,
                        borderColor: `${teamColor}4d`,
                        backgroundColor: `${teamColor}1a`,
                      }}
                    >
                      <Users className="w-3 h-3" strokeWidth={2} aria-hidden="true" />
                    </div>
                  ) : (
                    <div className="w-5 h-5 bg-neutral-900 border border-neutral-800 flex items-center justify-center text-[9px] font-semibold shrink-0 rounded-none text-neutral-400">
                      {node.name.charAt(0).toUpperCase()}
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{node.name}</div>
                    {node.group === 'Battle' && node.event_name && (
                      <div className="truncate text-[10px] text-neutral-500">
                        {node.event_name}
                        {node.year ? ` ('${String(node.year).slice(-2)})` : ''}
                      </div>
                    )}
                  </div>

                  {node.group === 'Battle' ? (
                    <span className="text-[9px] uppercase tracking-wider px-1.5 py-0.5 bg-[#eab308]/10 border border-[#eab308]/30 text-[#eab308] font-semibold shrink-0">
                      {formatMatchFormat(node.match_format) || 'Battle'}
                    </span>
                  ) : node.group === 'Team' && teamColor ? (
                    <span
                      className="text-[9px] uppercase tracking-wider px-1.5 py-0.5 border font-semibold shrink-0"
                      style={{
                        color: teamColor,
                        borderColor: `${teamColor}4d`,
                        backgroundColor: `${teamColor}1a`,
                      }}
                    >
                      {getTeamTierLabel(memberCount)}
                    </span>
                  ) : null}
                </button>
              );
            })}

            {visibleResults.length === 0 && (
              <div className="px-3 py-3 text-xs text-neutral-600 text-center">
                No matching emcees, teams, or battles
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
