"use client";

import React, { useEffect } from "react";
import { Info, X } from "lucide-react";
import { getLeagueColor } from "../utils/leagues";
import { TEAM_NODE_COLORS } from "../utils/geometries";
import { LeagueOption } from "../hooks/useGraphData";
import { LinkColorMode, NodeColorMode } from "../hooks/useGraphConfig";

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
  const legendLeagues =
    selectedLeagues === null
      ? availableLeagues
      : availableLeagues.filter((l) => selectedLeagues.includes(l.name));

  // Dismiss mobile legend tray on Escape
  useEffect(() => {
    if (!isMobileOpen) return;
    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape" && !ev.defaultPrevented) {
        ev.preventDefault();
        onMobileOpenChange(false);
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isMobileOpen, onMobileOpenChange]);

  const colorScaleMeta =
    colorMode === "winRate"
      ? {
          label: "Win Rate",
          min: "Low",
          max: "High",
          gradient: "from-[#f87171] via-[#facc15] to-[#4ade80]",
        }
      : colorMode === "views"
        ? {
            label: "Views",
            min: "Low",
            max: "High",
            gradient: "from-[#38bdf8] via-[#eab308] to-[#f43f5e]",
          }
        : colorMode === "battles"
          ? {
              label: "Battles",
              min: "1",
              max: "40+",
              gradient: "from-[#38bdf8] via-[#eab308] to-[#f43f5e]",
            }
          : null;

  const nodesSection = (
    <div className="flex flex-col gap-1">
      {colorScaleMeta && (
        <div className="flex items-center gap-1.5 mb-1">
          <span className="text-[9px] text-neutral-500 uppercase font-semibold tracking-widest shrink-0">
            {colorScaleMeta.label}
          </span>
          <span className="text-[9px] font-mono text-neutral-500 shrink-0">
            {colorScaleMeta.min}
          </span>
          <div
            className={`w-full h-1 bg-linear-to-r ${colorScaleMeta.gradient} rounded-none shrink-0`}
          />
          <span className="text-[9px] font-mono text-neutral-500 shrink-0">
            {colorScaleMeta.max}
          </span>
        </div>
      )}
      <span className="text-[9px] uppercase tracking-widest text-neutral-500 font-semibold mb-0.5">
        Nodes
      </span>
      <div className="flex items-center gap-2 text-[10px] leading-tight text-neutral-300">
        <div className="w-3.5 flex items-center justify-center shrink-0">
          <div
            className={`w-2 h-2 rounded-full ${
              colorMode === "group"
                ? "bg-[#a3a3a3]"
                : "border border-neutral-400"
            }`}
          />
        </div>
        <span>Emcee</span>
      </div>

      {selectedFormats.some((f) => f === "2v2" || f === "handicap") && (
        <div className="flex items-center gap-2 text-[10px] leading-tight text-neutral-300">
          <svg
            viewBox="0 0 14 9"
            className="w-3.5 h-2.5 shrink-0"
            aria-hidden="true"
          >
            <circle cx="4.5" cy="4.5" r="3.5" fill={TEAM_NODE_COLORS.duo} />
            <circle cx="9.5" cy="4.5" r="3.5" fill={TEAM_NODE_COLORS.duo} />
          </svg>
          <span>Team (Duo)</span>
        </div>
      )}

      {selectedFormats.some((f) => f === "3v3" || f === "handicap") && (
        <div className="flex items-center gap-2 text-[10px] leading-tight text-neutral-300">
          <svg
            viewBox="0 0 14 13"
            className="w-3.5 h-3 shrink-0"
            aria-hidden="true"
          >
            <circle cx="7" cy="4.6" r="3.2" fill={TEAM_NODE_COLORS.trio} />
            <circle cx="4.75" cy="8.5" r="3.2" fill={TEAM_NODE_COLORS.trio} />
            <circle cx="9.25" cy="8.5" r="3.2" fill={TEAM_NODE_COLORS.trio} />
          </svg>
          <span>Team (Trio)</span>
        </div>
      )}

      {selectedFormats.some((f) => f === "5v5" || f === "handicap") && (
        <div className="flex items-center gap-2 text-[10px] leading-tight text-neutral-300">
          <svg
            viewBox="0 0 15 15"
            className="w-3.5 h-3.5 shrink-0"
            aria-hidden="true"
          >
            <circle cx="7.5" cy="3.5" r="2.8" fill={TEAM_NODE_COLORS.squad} />
            <circle cx="7.5" cy="11.5" r="2.8" fill={TEAM_NODE_COLORS.squad} />
            <circle cx="3.7" cy="7.5" r="2.8" fill={TEAM_NODE_COLORS.squad} />
            <circle cx="11.3" cy="7.5" r="2.8" fill={TEAM_NODE_COLORS.squad} />
            <circle cx="7.5" cy="7.5" r="2.9" fill={TEAM_NODE_COLORS.squad} />
          </svg>
          <span>Team (Squad)</span>
        </div>
      )}

      {(selectedFormats.includes("royal_rumble") ||
        selectedFormats.includes("3way")) && (
        <div className="flex items-center gap-2 text-[10px] leading-tight text-neutral-300">
          <div className="w-3.5 flex items-center justify-center shrink-0">
            <div className="w-2 h-2 bg-[#eab308] rounded-none rotate-45" />
          </div>
          <span>Royal Rumble / 3-Way</span>
        </div>
      )}
    </div>
  );

  const renderLinksSection = (compactDesktop: boolean) => (
    <div className="flex flex-col gap-1">
      <span className="text-[9px] uppercase tracking-widest text-neutral-500 font-semibold mb-0.5">
        Links
      </span>

      {linkColorMode === "relation" && (
        <>
          <div className="flex items-center gap-2 text-[10px] leading-tight text-neutral-300">
            <div className="w-3 h-0.5 bg-[#0ea5e9] shrink-0" />
            <span>Member Of Team</span>
          </div>
          <div className="flex items-center gap-2 text-[10px] leading-tight text-neutral-300">
            <div className="w-3 h-0.5 bg-[#4ade80] shrink-0" />
            <span>Won (Selected)</span>
          </div>
          <div className="flex items-center gap-2 text-[10px] leading-tight text-neutral-300">
            <div className="w-3 h-0.5 bg-[#f87171] shrink-0" />
            <span>Lost (Selected)</span>
          </div>
          <div className="flex items-center gap-2 text-[10px] leading-tight text-neutral-300">
            <div className="w-3 h-0.5 bg-[#eab308] shrink-0" />
            <span>Tournament / Judged</span>
          </div>
          <div className="flex items-center gap-2 text-[10px] leading-tight text-neutral-300">
            <div className="w-3 h-0.5 bg-[#ec4899] shrink-0" />
            <span>Promo</span>
          </div>
        </>
      )}

      {linkColorMode === "battle_type" && (
        <>
          <div className="flex items-center gap-2 text-[10px] leading-tight text-neutral-300">
            <div className="w-3 h-0.5 bg-[#eab308] shrink-0" />
            <span>Tournament / Judged</span>
          </div>
          <div className="flex items-center gap-2 text-[10px] leading-tight text-neutral-300">
            <div className="w-3 h-0.5 bg-[#ec4899] shrink-0" />
            <span>Promo</span>
          </div>
          <div className="flex items-center gap-2 text-[10px] leading-tight text-neutral-300">
            <div className="w-3 h-0.5 bg-[#3b82f6] shrink-0" />
            <span>Tryout</span>
          </div>
        </>
      )}

      {linkColorMode === "format" && (
        <>
          <div className="flex items-center gap-2 text-[10px] leading-tight text-neutral-300">
            <div className="w-3 h-0.5 bg-[#6b7280] shrink-0" />
            <span>1v1</span>
          </div>
          {selectedFormats.includes("2v2") && (
            <div className="flex items-center gap-2 text-[10px] leading-tight text-neutral-300">
              <div className="w-3 h-0.5 bg-[#a855f7] shrink-0" />
              <span>2v2</span>
            </div>
          )}
          {selectedFormats.includes("3way") && (
            <div className="flex items-center gap-2 text-[10px] leading-tight text-neutral-300">
              <div className="w-3 h-0.5 bg-[#ec4899] shrink-0" />
              <span>3-Way</span>
            </div>
          )}
          {selectedFormats.includes("royal_rumble") && (
            <div className="flex items-center gap-2 text-[10px] leading-tight text-neutral-300">
              <div className="w-3 h-0.5 bg-[#eab308] shrink-0" />
              <span>Royal Rumble</span>
            </div>
          )}
          {(selectedFormats.includes("3v3") ||
            selectedFormats.includes("5v5")) && (
            <div className="flex items-center gap-2 text-[10px] leading-tight text-neutral-300">
              <div className="w-3 h-0.5 bg-[#3b82f6] shrink-0" />
              <span>3v3 / 5v5</span>
            </div>
          )}
          {selectedFormats.includes("handicap") && (
            <div className="flex items-center gap-2 text-[10px] leading-tight text-neutral-300">
              <div className="w-3 h-0.5 bg-[#10b981] shrink-0" />
              <span>Handicap</span>
            </div>
          )}
        </>
      )}

      {linkColorMode === "league" && (
        <div
          onWheel={(ev) => ev.stopPropagation()}
          className={
            compactDesktop
              ? "grid grid-cols-2 gap-x-4 gap-y-1 max-h-24 overflow-y-auto overscroll-contain custom-scrollbar pr-1"
              : "flex flex-col gap-1.5 max-h-40 overflow-y-auto overscroll-contain custom-scrollbar pr-1"
          }
        >
          {legendLeagues.map((league) => (
            <div
              key={league.name}
              className="flex items-center gap-2 text-[10px] leading-tight text-neutral-300 min-w-0"
            >
              <div
                className="w-3 h-0.5 shrink-0"
                style={{ backgroundColor: getLeagueColor(league.name) }}
              />
              <span className="truncate max-w-32">{league.name}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <>
      {/* Desktop Ambient On-Canvas Two-Column Legend (no container, brightens on hover) */}
      <div
        aria-label="Map Legend"
        className="hidden md:flex items-end gap-6 absolute bottom-6 left-6 z-55 pointer-events-auto select-none opacity-45 hover:opacity-100 transition-opacity duration-200 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]"
      >
        {nodesSection}
        {renderLinksSection(true)}
      </div>

      {/* Mobile Minimal Borderless Legend Trigger (< md, safe-area aware) */}
      {!hideMobileTrigger && (
        <div className="md:hidden absolute bottom-[max(1rem,env(safe-area-inset-bottom))] left-4 z-55 pointer-events-auto">
          <button
            type="button"
            onClick={() => onMobileOpenChange(!isMobileOpen)}
            aria-expanded={isMobileOpen}
            aria-label="Open Map Legend"
            className="flex items-center gap-1.5 h-9 px-1 text-[10px] uppercase tracking-wider font-semibold text-neutral-300 opacity-55 active:opacity-100 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)] transition-opacity cursor-pointer"
          >
            <Info
              className="w-3.5 h-3.5 shrink-0"
              strokeWidth={2}
              aria-hidden="true"
            />
            <span>Legend</span>
          </button>
        </div>
      )}

      {/* Mobile Full-Width Legend Bottom Tray (< md) */}
      {isMobileOpen && (
        <div className="md:hidden fixed inset-0 z-70 pointer-events-auto">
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
            <div
              className="flex justify-center pt-2 pb-1 shrink-0"
              aria-hidden="true"
            >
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

            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain custom-scrollbar px-4 pt-3.5 pb-[max(1.25rem,env(safe-area-inset-bottom))] flex flex-col gap-3.5">
              {nodesSection}
              <div className="h-px w-full bg-neutral-800/80" />
              {renderLinksSection(false)}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
