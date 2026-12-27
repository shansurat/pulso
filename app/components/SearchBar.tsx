'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Search, Swords, Users, X } from 'lucide-react';
import type { GraphNode } from '../types/graph';
import { formatMatchFormat, getTeamTierLabel } from '../utils/helpers';
import { getTeamNodeColor } from '../utils/graphPalette';
import { useDismissableOverlay } from '../hooks/useDismissableOverlay';

interface SearchBarProps {
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  results: GraphNode[];
  onSelect: (node: GraphNode) => void;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
}

interface SearchResultRowProps {
  node: GraphNode;
  isMobile: boolean;
  isHighlighted: boolean;
  onHover: () => void;
  onSelect: (node: GraphNode) => void;
}

function SearchResultRow({
  node,
  isMobile,
  isHighlighted,
  onHover,
  onSelect,
}: SearchResultRowProps) {
  const memberCount = node.group === 'Team' ? (node.memberIds?.length ?? 0) : 0;
  const teamColor = node.group === 'Team' ? getTeamNodeColor(memberCount) : null;
  const avatarSize = isMobile ? 'w-6 h-6' : 'w-5 h-5';

  return (
    <button
      type="button"
      role="option"
      aria-selected={isHighlighted}
      onMouseEnter={onHover}
      onMouseDown={(ev) => {
        if (!isMobile) {
          ev.preventDefault();
          onSelect(node);
        }
      }}
      onClick={() => {
        if (isMobile) onSelect(node);
      }}
      className={`w-full text-left px-3 flex items-center gap-2.5 transition-colors border-none cursor-pointer ${
        isMobile ? 'py-2.5 text-sm' : 'py-2 text-xs'
      } ${
        isHighlighted
          ? 'bg-neutral-800/90 text-white'
          : 'text-neutral-300 hover:bg-neutral-900 hover:text-white active:bg-neutral-800'
      }`}
    >
      {node.avatar_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={node.avatar_url}
          alt=""
          className={`${avatarSize} rounded-none object-cover object-[50%_20%] border border-neutral-800 shrink-0`}
        />
      ) : node.group === 'Battle' ? (
        <div
          className={`${avatarSize} bg-[#eab308]/10 border border-[#eab308]/30 flex items-center justify-center shrink-0 rounded-none text-[#eab308]`}
        >
          <Swords className="w-3 h-3" strokeWidth={2} aria-hidden="true" />
        </div>
      ) : node.group === 'Team' && teamColor ? (
        <div
          className={`${avatarSize} border flex items-center justify-center shrink-0 rounded-none`}
          style={{
            color: teamColor,
            borderColor: `${teamColor}4d`,
            backgroundColor: `${teamColor}1a`,
          }}
        >
          <Users className="w-3 h-3" strokeWidth={2} aria-hidden="true" />
        </div>
      ) : (
        <div
          className={`${avatarSize} ${
            isMobile ? 'text-[10px]' : 'text-[9px]'
          } bg-neutral-900 border border-neutral-800 flex items-center justify-center font-semibold shrink-0 rounded-none text-neutral-400`}
        >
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
}

function SearchBarComponent({
  searchQuery,
  setSearchQuery,
  results,
  onSelect,
  isMobileOpen,
  onCloseMobile,
}: SearchBarProps) {
  const [isDesktopOpen, setIsDesktopOpen] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const desktopContainerRef = useRef<HTMLDivElement>(null);
  const desktopInputRef = useRef<HTMLInputElement>(null);
  const mobileInputRef = useRef<HTMLInputElement>(null);
  const desktopListRef = useRef<HTMLDivElement>(null);

  const visibleResults = results.slice(0, 40);
  const clampedActiveIndex =
    visibleResults.length > 0 ? Math.min(activeIndex, visibleResults.length - 1) : -1;
  const showDesktopDropdown = isDesktopOpen && searchQuery.trim().length > 0;
  const showMobileDropdown = isMobileOpen && searchQuery.trim().length > 0;

  // Global "/" shortcut on desktop to focus search input when not already typing
  useEffect(() => {
    const handleGlobalKeyDown = (ev: KeyboardEvent) => {
      if (ev.key !== '/' || ev.metaKey || ev.ctrlKey || ev.altKey) return;
      const target = ev.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }
      if (desktopInputRef.current && desktopInputRef.current.offsetParent !== null) {
        ev.preventDefault();
        desktopInputRef.current.focus();
        setIsDesktopOpen(true);
      }
    };
    document.addEventListener('keydown', handleGlobalKeyDown);
    return () => document.removeEventListener('keydown', handleGlobalKeyDown);
  }, []);

  // Auto-focus mobile search input when overlay opens
  useEffect(() => {
    if (!isMobileOpen) return;
    const raf = requestAnimationFrame(() => {
      mobileInputRef.current?.focus();
    });
    return () => cancelAnimationFrame(raf);
  }, [isMobileOpen]);

  const handleDismissDesktop = useCallback(() => setIsDesktopOpen(false), []);
  const handleDismissMobile = useCallback(() => {
    setSearchQuery('');
    onCloseMobile();
  }, [setSearchQuery, onCloseMobile]);

  useDismissableOverlay({
    isOpen: showDesktopDropdown,
    onDismiss: handleDismissDesktop,
    containerRef: desktopContainerRef,
    dismissOnEscape: false,
    dismissOnOutsideClick: true,
  });

  useDismissableOverlay({
    isOpen: isMobileOpen,
    onDismiss: handleDismissMobile,
    dismissOnEscape: true,
  });

  // Keep active keyboard-navigated desktop item scrolled into view
  useEffect(() => {
    if (!showDesktopDropdown || clampedActiveIndex < 0 || !desktopListRef.current) return;
    const el = desktopListRef.current.children[clampedActiveIndex] as HTMLElement | undefined;
    el?.scrollIntoView({ block: 'nearest' });
  }, [clampedActiveIndex, showDesktopDropdown]);

  const handleSelectNode = (node: GraphNode) => {
    onSelect(node);
    setSearchQuery('');
    setIsDesktopOpen(false);
    setActiveIndex(0);
    desktopInputRef.current?.blur();
    mobileInputRef.current?.blur();
    onCloseMobile();
  };

  const handleInputKeyDown = (ev: React.KeyboardEvent<HTMLInputElement>, isMobile: boolean) => {
    if (ev.key === 'Escape') {
      ev.preventDefault();
      setIsDesktopOpen(false);
      if (searchQuery) setSearchQuery('');
      if (isMobile) {
        mobileInputRef.current?.blur();
        onCloseMobile();
      } else {
        desktopInputRef.current?.blur();
      }
      return;
    }

    const dropdownVisible = isMobile ? showMobileDropdown : showDesktopDropdown;
    if (!dropdownVisible || visibleResults.length === 0) return;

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

  const renderResultRows = (isMobile: boolean) => (
    <>
      {visibleResults.map((node, idx) => (
        <SearchResultRow
          key={node.id}
          node={node}
          isMobile={isMobile}
          isHighlighted={!isMobile && idx === clampedActiveIndex}
          onHover={() => !isMobile && setActiveIndex(idx)}
          onSelect={handleSelectNode}
        />
      ))}

      {visibleResults.length === 0 && (
        <div className="px-3 py-4 text-xs text-neutral-600 text-center">
          No matching emcees, teams, or battles
        </div>
      )}
    </>
  );

  return (
    <>
      {/* Desktop Command Search Bar (md+) */}
      <div
        ref={desktopContainerRef}
        className="hidden md:block absolute top-6 left-1/2 -translate-x-1/2 w-96 z-65 pointer-events-auto"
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
              ref={desktopInputRef}
              type="text"
              role="combobox"
              aria-label="Search emcee, team, or battle"
              aria-expanded={showDesktopDropdown}
              aria-controls="pulso-search-results"
              aria-autocomplete="list"
              placeholder="Search emcee, team, or battle..."
              value={searchQuery}
              onFocus={() => {
                setIsFocused(true);
                setIsDesktopOpen(true);
              }}
              onBlur={() => setIsFocused(false)}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setIsDesktopOpen(true);
                setActiveIndex(0);
              }}
              onKeyDown={(ev) => handleInputKeyDown(ev, false)}
              className="w-full bg-transparent text-neutral-200 text-xs focus:outline-none placeholder-neutral-600"
            />

            {searchQuery ? (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setActiveIndex(0);
                  desktopInputRef.current?.focus();
                }}
                aria-label="Clear search"
                className="ml-1.5 text-neutral-500 hover:text-white transition-colors cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
              </button>
            ) : (
              !isFocused && (
                <kbd className="ml-2 px-1.5 py-0.5 text-[9px] font-mono text-neutral-500 bg-neutral-900 border border-neutral-800 shrink-0 select-none">
                  /
                </kbd>
              )
            )}
          </div>

          {showDesktopDropdown && (
            <div
              ref={desktopListRef}
              id="pulso-search-results"
              role="listbox"
              className="absolute top-full left-0 right-0 mt-1 bg-[#0d0d0d]/95 backdrop-blur-md border border-neutral-800 max-h-64 overflow-y-auto custom-scrollbar shadow-2xl rounded-none"
            >
              {renderResultRows(false)}
            </div>
          )}
        </div>
      </div>

      {/* Mobile Expandable Full-Width Search Overlay (< md) */}
      {isMobileOpen && (
        <div className="md:hidden fixed inset-0 z-70 pointer-events-auto">
          <div
            aria-hidden="true"
            onClick={handleDismissMobile}
            className="absolute inset-0 bg-black/60 backdrop-blur-[2px]"
          />

          <div className="relative mx-4 mt-[max(1rem,env(safe-area-inset-top))]">
            <div className="flex items-center bg-[#0d0d0d] border border-neutral-700 shadow-2xl px-3 py-2 rounded-none">
              <Search
                className="w-4 h-4 mr-2.5 text-neutral-400 shrink-0"
                strokeWidth={2}
                aria-hidden="true"
              />
              <input
                ref={mobileInputRef}
                type="text"
                role="combobox"
                aria-label="Search emcee, team, or battle"
                aria-expanded={showMobileDropdown}
                aria-controls="pulso-mobile-search-results"
                aria-autocomplete="list"
                placeholder="Search emcee, team, or battle..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setActiveIndex(0);
                }}
                onKeyDown={(ev) => handleInputKeyDown(ev, true)}
                className="w-full bg-transparent text-neutral-100 text-base leading-normal focus:outline-none placeholder-neutral-600"
              />
              <button
                type="button"
                onClick={() => {
                  if (searchQuery) {
                    setSearchQuery('');
                    mobileInputRef.current?.focus();
                  } else {
                    onCloseMobile();
                  }
                }}
                aria-label={searchQuery ? 'Clear search' : 'Close search'}
                className="ml-2 p-1.5 -mr-1 text-neutral-400 hover:text-white transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
              </button>
            </div>

            {showMobileDropdown && (
              <div
                id="pulso-mobile-search-results"
                role="listbox"
                className="mt-1 bg-[#0d0d0d] border border-neutral-800 max-h-[45dvh] overflow-y-auto overscroll-contain custom-scrollbar shadow-2xl rounded-none divide-y divide-neutral-900"
              >
                {renderResultRows(true)}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}

export const SearchBar = React.memo(SearchBarComponent);
