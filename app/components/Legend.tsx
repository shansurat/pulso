"use client";

import React, { useCallback } from "react";
import { Info, X } from "lucide-react";
import { getLeagueColor, getLeagueLinkColor } from "../utils/leagues";
import {
  LINK_PALETTE,
  SELECTED_LINK_PALETTE,
  TEAM_NODE_COLORS,
} from "../utils/graphPalette";
import { useDismissableOverlay } from "../hooks/useDismissableOverlay";
import type { LeagueOption } from "../types/graph";
import type { LinkColorMode, NodeColorMode } from "../hooks/useGraphConfig";
import { MobileBottomSheet, SheetDragHandle } from "./ui/MobileBottomSheet";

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

function LegendLineItem({ color, label }: { color: string; label: string }) {
  return (
    <div className="flex items-center gap-2 text-[10px] leading-tight text-neutral-300">
      <div className="w-3 h-0.5 shrink-0" style={{ backgroundColor: color }} />
      <span>{label}</span>
    </div>
  );
}

function LegendComponent({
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

  const handleCloseMobile = useCallback(
    () => onMobileOpenChange(false),
    [onMobileOpenChange]
  );

  useDismissableOverlay({
    isOpen: isMobileOpen,
    onDismiss: handleCloseMobile,
    dismissOnEscape: true,
  });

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

  const showLeagueSwatchListInNodes = colorMode === "league" && linkColorMode !== "league";
  const isUnifiedLeagueLegend = colorMode === "league" && linkColorMode === "league";

  const renderLeagueList = (compactDesktop: boolean, styleMode: "dots" | "bars" | "dual") => (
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
          {styleMode === "dual" ? (
            <div className="flex items-center gap-1 shrink-0">
              <div
                className="w-2 h-2 rounded-full"
                style={{ backgroundColor: getLeagueColor(league.name) }}
              />
              <div
                className="w-2.5 h-0.5"
                style={{ backgroundColor: getLeagueLinkColor(league.name) }}
              />
            </div>
          ) : styleMode === "dots" ? (
            <div
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: getLeagueColor(league.name) }}
            />
          ) : (
            <div
              className="w-3 h-0.5 shrink-0"
              style={{ backgroundColor: getLeagueLinkColor(league.name) }}
            />
          )}
          <span className="truncate max-w-32">{league.name}</span>
        </div>
      ))}
    </div>
  );

  const renderNodesSection = (compactDesktop: boolean) => (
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

      {showLeagueSwatchListInNodes && (
        <div className="mt-1.5 flex flex-col gap-1">
          <span className="text-[9px] uppercase tracking-widest text-neutral-500 font-semibold">
            Leagues
          </span>
          {renderLeagueList(compactDesktop, "dots")}
        </div>
      )}
    </div>
  );

  const renderLinksSection = (compactDesktop: boolean) => (
    <div className="flex flex-col gap-1">
      <span className="text-[9px] uppercase tracking-widest text-neutral-500 font-semibold mb-0.5">
        {isUnifiedLeagueLegend ? "Leagues" : "Links"}
      </span>

      {linkColorMode === "relation" && (
        <>
          <LegendLineItem color={LINK_PALETTE.memberOf} label="Member Of Team" />
          <LegendLineItem color={SELECTED_LINK_PALETTE.won} label="Won (Selected)" />
          <LegendLineItem color={SELECTED_LINK_PALETTE.lost} label="Lost (Selected)" />
          <LegendLineItem color={LINK_PALETTE.judged} label="Tournament / Judged" />
          <LegendLineItem color={LINK_PALETTE.promo} label="Promo" />
        </>
      )}

      {linkColorMode === "battle_type" && (
        <>
          <LegendLineItem color={LINK_PALETTE.judged} label="Tournament / Judged" />
          <LegendLineItem color={LINK_PALETTE.promo} label="Promo" />
          <LegendLineItem color={LINK_PALETTE.tryout} label="Tryout" />
        </>
      )}

      {linkColorMode === "format" && (
        <>
          <LegendLineItem color={LINK_PALETTE.neutral} label="1v1" />
          {selectedFormats.includes("2v2") && (
            <LegendLineItem color={LINK_PALETTE.format2v2} label="2v2" />
          )}
          {selectedFormats.includes("3way") && (
            <LegendLineItem color={LINK_PALETTE.format3way} label="3-Way" />
          )}
          {selectedFormats.includes("royal_rumble") && (
            <LegendLineItem color={LINK_PALETTE.formatRoyalRumble} label="Royal Rumble" />
          )}
          {(selectedFormats.includes("3v3") ||
            selectedFormats.includes("5v5")) && (
            <LegendLineItem color={LINK_PALETTE.formatTeam} label="3v3 / 5v5" />
          )}
          {selectedFormats.includes("handicap") && (
            <LegendLineItem color={LINK_PALETTE.formatHandicap} label="Handicap" />
          )}
        </>
      )}

      {linkColorMode === "league" &&
        renderLeagueList(compactDesktop, isUnifiedLeagueLegend ? "dual" : "bars")}
    </div>
  );

  return (
    <>
      {/* Desktop Ambient On-Canvas Two-Column Legend (no container, brightens on hover) */}
      <div
        aria-label="Map Legend"
        className="hidden md:flex items-end gap-6 absolute bottom-6 left-6 z-55 pointer-events-auto select-none opacity-45 hover:opacity-100 transition-opacity duration-200 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]"
      >
        {renderNodesSection(true)}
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
        <MobileBottomSheet
          ariaLabel="Map Legend"
          onBackdropClick={handleCloseMobile}
          maxHeightClass="max-h-[60dvh]"
        >
          <SheetDragHandle />

          <div className="flex items-center justify-between gap-2 px-4 pt-1 pb-2.5 border-b border-neutral-800/80 shrink-0">
            <span className="text-[10px] uppercase tracking-wider text-neutral-300 font-semibold">
              Map Legend
            </span>
            <button
              type="button"
              onClick={handleCloseMobile}
              aria-label="Close Legend"
              className="p-1.5 text-neutral-400 hover:text-white transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain custom-scrollbar px-4 pt-3.5 pb-[max(1.25rem,env(safe-area-inset-bottom))] flex flex-col gap-3.5">
            {renderNodesSection(false)}
            <div className="h-px w-full bg-neutral-800/80" />
            {renderLinksSection(false)}
          </div>
        </MobileBottomSheet>
      )}
    </>
  );
}

export const Legend = React.memo(LegendComponent);
