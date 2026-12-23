'use client';

import React, { useEffect, useState } from 'react';
import { ChevronDown, Info, X } from 'lucide-react';
import { getLeagueColor } from '../utils/leagues';
import { TEAM_NODE_COLORS } from '../utils/geometries';
import { LeagueOption } from '../hooks/useGraphData';
import { LinkColorMode, NodeColorMode } from '../hooks/useGraphConfig';

interface LegendProps {
  selectedFormats: string[];
  selectedLeagues: string[] | null;
  availableLeagues: LeagueOption[];
  colorMode: NodeColorMode;
  linkColorMode: LinkColorMode;
  isMobileOpen: boolean;
  onMobileOpenChange: (open: boolean) => void;
  hideMobileTrigger?: boolean;
}

export function Legend({
  selectedFormats,
  selectedLeagues,
  availableLeagues,
  colorMode,
  linkColorMode,
  isMobileOpen,
  onMobileOpenChange,
  hideMobileTrigger = false,
}: LegendProps) {
  const [desktopOpen, setDesktopOpen] = useState<boolean>(true);

  const legendLeagues =
    selectedLeagues === null
      ? availableLeagues
      : availableLeagues.filter((l) => selectedLeagues.includes(l.name));

  // Dismiss mobile legend tray on Escape
  useEffect(() => {
    if (!isMobileOpen) return;
    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && !ev.defaultPrevented) {
        ev.preventDefault();
        onMobileOpenChange(false);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isMobileOpen, onMobileOpenChange]);

  const legendContent = (
    <div className="flex flex-col gap-2.5">
      {colorMode === 'winRate' && (
        <div className="flex flex-col gap-1">
          <span className="text-[9px] uppercase tracking-wider text-neutral-500 font-semibold">
            Win Rate
          </span>
          <div className="w-full h-1 bg-linear-to-r from-[#f87171] via-[#facc15] to-[#4ade80] rounded-none" />
          <div className="flex justify-between text-[9px] font-mono text-neutral-500">
            <span>Low</span>
            <span>Avg</span>
            <span>High</span>
          </div>
        </div>
      )}

      {colorMode === 'views' && (
        <div className="flex flex-col gap-1">
          <span className="text-[9px] uppercase tracking-wider text-neutral-500 font-semibold">
            Total Views
          </span>
          <div className="w-full h-1 bg-linear-to-r from-[#38bdf8] via-[#eab308] to-[#f43f5e] rounded-none" />
          <div className="flex justify-between text-[9px] font-mono text-neutral-500">
            <span>Low</span>
            <span>High</span>
          </div>
        </div>
      )}

      {colorMode === 'battles' && (
        <div className="flex flex-col gap-1">
          <span className="text-[9px] uppercase tracking-wider text-neutral-500 font-semibold">
            Total Battles
          </span>
          <div className="w-full h-1 bg-linear-to-r from-[#38bdf8] via-[#eab308] to-[#f43f5e] rounded-none" />
          <div className="flex justify-between text-[9px] font-mono text-neutral-500">
            <span>1</span>
            <span>40+</span>
          </div>
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        <div className="flex items-center gap-2 text-[10px] text-neutral-300">
          <div
            className={`w-2 h-2 rounded-full shrink-0 ${
              colorMode === 'group' ? 'bg-[#a3a3a3]' : 'border border-neutral-500'
            }`}
          />
          <span>Individual Emcee</span>
        </div>

        {selectedFormats.some((f) => f === '2v2' || f === 'handicap') && (
          <div className="flex items-center gap-2 text-[10px] text-neutral-300">
            <svg viewBox="0 0 14 9" className="w-3.5 h-2.5 shrink-0" aria-hidden="true">
              <circle cx="4.5" cy="4.5" r="3.5" fill={TEAM_NODE_COLORS.duo} />
              <circle cx="9.5" cy="4.5" r="3.5" fill={TEAM_NODE_COLORS.duo} />
            </svg>
            <span>Team (Duo)</span>
          </div>
        )}

        {selectedFormats.some((f) => f === '3v3' || f === 'handicap') && (
          <div className="flex items-center gap-2 text-[10px] text-neutral-300">
            <svg viewBox="0 0 14 13" className="w-3.5 h-3 shrink-0" aria-hidden="true">
              <circle cx="7" cy="4.6" r="3.2" fill={TEAM_NODE_COLORS.trio} />
              <circle cx="4.75" cy="8.5" r="3.2" fill={TEAM_NODE_COLORS.trio} />
              <circle cx="9.25" cy="8.5" r="3.2" fill={TEAM_NODE_COLORS.trio} />
            </svg>
            <span>Team (Trio)</span>
          </div>
        )}

        {selectedFormats.some((f) => f === '5v5' || f === 'handicap') && (
          <div className="flex items-center gap-2 text-[10px] text-neutral-300">
            <svg viewBox="0 0 15 15" className="w-3.5 h-3.5 shrink-0" aria-hidden="true">
              <circle cx="7.5" cy="3.5" r="2.8" fill={TEAM_NODE_COLORS.squad} />
              <circle cx="7.5" cy="11.5" r="2.8" fill={TEAM_NODE_COLORS.squad} />
              <circle cx="3.7" cy="7.5" r="2.8" fill={TEAM_NODE_COLORS.squad} />
              <circle cx="11.3" cy="7.5" r="2.8" fill={TEAM_NODE_COLORS.squad} />
              <circle cx="7.5" cy="7.5" r="2.9" fill={TEAM_NODE_COLORS.squad} />
            </svg>
            <span>Team (Squad)</span>
          </div>
        )}

        {(selectedFormats.includes('royal_rumble') || selectedFormats.includes('3way')) && (
          <div className="flex items-center gap-2 text-[10px] text-neutral-300">
            <div className="w-2.5 h-2.5 bg-[#eab308] border border-[#eab308]/20 rounded-none rotate-45 shrink-0 ml-0.5" />
            <span>Royal Rumble / 3-Way</span>
          </div>
        )}
      </div>

      <div className="h-px w-full bg-neutral-800/80" />

      <div className="flex flex-col gap-1.5">
        {linkColorMode === 'relation' && (
          <>
            <div className="flex items-center gap-2 text-[10px] text-neutral-300">
              <div className="w-3 h-0.5 bg-[#0ea5e9] shrink-0" />
              <span>Member Of Team</span>
            </div>
            <div className="flex items-center gap-2 text-[10px] text-neutral-300">
              <div className="w-3 h-0.5 bg-[#4ade80] shrink-0" />
              <span>Won Battle (Selected)</span>
            </div>
            <div className="flex items-center gap-2 text-[10px] text-neutral-300">
              <div className="w-3 h-0.5 bg-[#f87171] shrink-0" />
              <span>Lost Battle (Selected)</span>
            </div>
            <div className="flex items-center gap-2 text-[10px] text-neutral-300">
              <div className="w-3 h-0.5 bg-[#eab308] shrink-0" />
              <span>Tournament / Judged</span>
            </div>
            <div className="flex items-center gap-2 text-[10px] text-neutral-300">
              <div className="w-3 h-0.5 bg-[#ec4899] shrink-0" />
              <span>Promo</span>
            </div>
          </>
        )}

        {linkColorMode === 'battle_type' && (
          <>
            <div className="flex items-center gap-2 text-[10px] text-neutral-300">
              <div className="w-3 h-0.5 bg-[#eab308] shrink-0" />
              <span>Tournament / Judged</span>
            </div>
            <div className="flex items-center gap-2 text-[10px] text-neutral-300">
              <div className="w-3 h-0.5 bg-[#ec4899] shrink-0" />
              <span>Promo</span>
            </div>
            <div className="flex items-center gap-2 text-[10px] text-neutral-300">
              <div className="w-3 h-0.5 bg-[#3b82f6] shrink-0" />
              <span>Tryout</span>
            </div>
          </>
        )}

        {linkColorMode === 'format' && (
          <>
            <div className="flex items-center gap-2 text-[10px] text-neutral-300">
              <div className="w-3 h-0.5 bg-[#6b7280] shrink-0" />
              <span>1v1</span>
            </div>
            {selectedFormats.includes('2v2') && (
              <div className="flex items-center gap-2 text-[10px] text-neutral-300">
                <div className="w-3 h-0.5 bg-[#a855f7] shrink-0" />
                <span>2v2</span>
              </div>
            )}
            {selectedFormats.includes('3way') && (
              <div className="flex items-center gap-2 text-[10px] text-neutral-300">
                <div className="w-3 h-0.5 bg-[#ec4899] shrink-0" />
                <span>3-Way</span>
              </div>
            )}
            {selectedFormats.includes('royal_rumble') && (
              <div className="flex items-center gap-2 text-[10px] text-neutral-300">
                <div className="w-3 h-0.5 bg-[#eab308] shrink-0" />
                <span>Royal Rumble</span>
              </div>
            )}
            {(selectedFormats.includes('3v3') || selectedFormats.includes('5v5')) && (
              <div className="flex items-center gap-2 text-[10px] text-neutral-300">
                <div className="w-3 h-0.5 bg-[#3b82f6] shrink-0" />
                <span>3v3 / 5v5</span>
              </div>
            )}
            {selectedFormats.includes('handicap') && (
              <div className="flex items-center gap-2 text-[10px] text-neutral-300">
                <div className="w-3 h-0.5 bg-[#10b981] shrink-0" />
                <span>Handicap</span>
              </div>
            )}
          </>
        )}

        {linkColorMode === 'league' && (
          <div className="flex flex-col gap-1.5 max-h-36 overflow-y-auto overscroll-contain custom-scrollbar pr-1">
            {legendLeagues.map((league) => (
              <div key={league.name} className="flex items-center gap-2 text-[10px] text-neutral-300">
                <div
                  className="w-3 h-0.5 shrink-0"
                  style={{ backgroundColor: getLeagueColor(league.name) }}
                />
                <span className="truncate">{league.name}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Floating Collapsible Legend (md+) */}
      <div className="hidden md:flex absolute bottom-6 left-6 z-[55] pointer-events-auto flex-col items-start">
        {desktopOpen && (
          <div className="w-52 mb-1.5 bg-[#0d0d0d]/85 backdrop-blur-sm border border-neutral-800/90 p-3 shadow-2xl rounded-none">
            {legendContent}
          </div>
        )}

        <button
          type="button"
          onClick={() => setDesktopOpen((prev) => !prev)}
          aria-expanded={desktopOpen}
          aria-label="Toggle Map Legend"
          className="flex items-center gap-1.5 px-2.5 py-1.5 bg-[#0d0d0d]/85 backdrop-blur-sm border border-neutral-800/90 text-[10px] uppercase tracking-wider font-semibold text-neutral-400 hover:text-white hover:border-neutral-700 shadow-2xl rounded-none transition-colors cursor-pointer focus-visible:outline focus-visible:outline-1 focus-visible:outline-neutral-500"
        >
          <Info className="w-3 h-3 shrink-0" strokeWidth={2} aria-hidden="true" />
          <span>Legend</span>
          <ChevronDown
            className={`w-3 h-3 shrink-0 transition-transform duration-150 ${
              desktopOpen ? 'rotate-180' : 'rotate-0'
            }`}
            strokeWidth={2}
            aria-hidden="true"
          />
        </button>
      </div>

      {/* Mobile Legend Trigger Pill (< md, safe-area aware, hides when a detail sheet is open) */}
      {!hideMobileTrigger && (
        <div className="md:hidden absolute bottom-[max(1rem,env(safe-area-inset-bottom))] left-4 z-[55] pointer-events-auto">
          <button
            type="button"
            onClick={() => onMobileOpenChange(!isMobileOpen)}
            aria-expanded={isMobileOpen}
            aria-label="Open Map Legend"
            className="flex items-center gap-1.5 h-9 px-3 bg-[#0d0d0d]/90 backdrop-blur-sm border border-neutral-800 text-[10px] uppercase tracking-wider font-semibold text-neutral-300 active:bg-neutral-900 shadow-2xl rounded-none transition-colors cursor-pointer"
          >
            <Info className="w-3.5 h-3.5 shrink-0 text-neutral-400" strokeWidth={2} aria-hidden="true" />
            <span>Legend</span>
          </button>
        </div>
      )}

      {/* Mobile Full-Width Legend Bottom Tray (< md) */}
      {isMobileOpen && (
        <div className="md:hidden fixed inset-0 z-[70] pointer-events-auto">
          <div
            aria-hidden="true"
            onClick={() => onMobileOpenChange(false)}
            className="absolute inset-0 bg-black/60 backdrop-blur-[2px]"
          />

          <div
            role="dialog"
            aria-label="Map Legend"
            onWheel={(ev) => ev.stopPropagation()}
            className="fixed inset-x-0 bottom-0 max-h-[60dvh] flex flex-col bg-[#0d0d0d] border-t border-neutral-800 shadow-2xl rounded-none"
          >
            <div className="flex justify-center pt-2 pb-1 shrink-0" aria-hidden="true">
              <div className="w-8 h-0.5 bg-neutral-700" />
            </div>

            <div className="flex items-center justify-between gap-2 px-4 pt-1 pb-2.5 border-b border-neutral-800/80 shrink-0">
              <span className="text-[10px] uppercase tracking-wider text-neutral-300 font-semibold">
                Map Legend
              </span>
              <button
                type="button"
                onClick={() => onMobileOpenChange(false)}
                aria-label="Close Legend"
                className="p-1.5 text-neutral-400 hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain custom-scrollbar px-4 pt-3.5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
              {legendContent}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
