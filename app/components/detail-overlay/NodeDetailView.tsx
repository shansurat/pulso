'use client';

import React from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  MapPin,
  Users,
} from 'lucide-react';
import {
  formatViews,
  getTeamTierLabel,
  renderStyledName,
} from '../../utils/helpers';
import type { GraphLink, GraphNode, NodeStats } from '../../types/graph';
import { MobileBottomSheet, SheetDragHandle } from '../ui/MobileBottomSheet';
import {
  CardActions,
  NodeMetricsGrid,
  PortraitHero,
  WdlProgressBar,
  WinLossStatsBlock,
} from './DetailPrimitives';
import { ExtendedDetails } from './ExtendedDetails';
import type { NodeProfileData } from './useNodeProfile';

interface NodeDetailViewProps {
  node: GraphNode;
  activeStats: NodeStats | undefined;
  teamMemberCount: number;
  teamColor: string | null;
  hasHeroPortrait: boolean;
  subtitleParts: string[];
  cleanBio: string;
  isBioExpanded: boolean;
  onToggleBio: () => void;
  nodeProfile: NodeProfileData;
  teamMembers: GraphNode[];
  hasBackContent: boolean;
  backTriggerLabel: string;
  isDesktop: boolean;
  isFlipped: boolean;
  onFlip: (flipped: boolean) => void;
  isMobileExpandable: boolean;
  isMobileExpanded: boolean;
  onMobileExpandedChange: (expanded: boolean) => void;
  isCameraLocked: boolean;
  onToggleLock: () => void;
  onClose: () => void;
  onAvatarError: () => void;
  onSelectNode: (node: GraphNode) => void;
  onSelectLink: (link: GraphLink) => void;
  onTouchStart: (ev: React.TouchEvent) => void;
  onTouchEnd: (ev: React.TouchEvent) => void;
}

export function NodeDetailView({
  node,
  activeStats,
  teamMemberCount,
  teamColor,
  hasHeroPortrait,
  subtitleParts,
  cleanBio,
  isBioExpanded,
  onToggleBio,
  nodeProfile,
  teamMembers,
  hasBackContent,
  backTriggerLabel,
  isDesktop,
  isFlipped,
  onFlip,
  isMobileExpandable,
  isMobileExpanded,
  onMobileExpandedChange,
  isCameraLocked,
  onToggleLock,
  onClose,
  onAvatarError,
  onSelectNode,
  onSelectLink,
  onTouchStart,
  onTouchEnd,
}: NodeDetailViewProps) {
  const extendedDetails = (
    <ExtendedDetails
      node={node}
      cleanBio={cleanBio}
      isBioExpanded={isBioExpanded}
      onToggleBio={onToggleBio}
      nodeProfile={nodeProfile}
      teamMembers={teamMembers}
      onSelectNode={onSelectNode}
      onSelectLink={onSelectLink}
    />
  );

  if (isDesktop) {
    return (
      <div className="hidden md:block pulso-flip-scene absolute top-24 left-6 z-60 w-73 pointer-events-none">
        <div data-flipped={isFlipped} className="pulso-flip-card w-full">
          {/* FRONT FACE */}
          <div
            aria-hidden={isFlipped}
            className={`pulso-flip-face pulso-flip-front w-full bg-[#0d0d0d] border border-neutral-800 text-neutral-200 shadow-2xl rounded-none ${
              isFlipped
                ? 'absolute top-0 inset-x-0 pointer-events-none'
                : 'relative pointer-events-auto'
            }`}
          >
            {hasHeroPortrait ? (
              <PortraitHero
                node={node}
                subtitleParts={subtitleParts}
                topLeft={
                  <span className="text-[9px] uppercase tracking-widest font-semibold text-white/80 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
                    {node.group}
                  </span>
                }
                isCameraLocked={isCameraLocked}
                onToggleLock={onToggleLock}
                onClose={onClose}
                onAvatarError={onAvatarError}
                heightClass="h-52"
                topBarClass="top-3 left-4 right-3"
                topFadeClass="bg-linear-to-b from-black/65 via-black/20 to-transparent"
                bottomFadeClass="h-28"
              />
            ) : (
              <div className="flex items-start justify-between gap-2 px-4 pt-4 pb-3 border-b border-neutral-800/70">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className="w-10 h-10 rounded-none bg-neutral-900 border border-neutral-800/80 flex items-center justify-center text-sm font-bold shrink-0"
                    style={{ color: teamColor ?? '#a3a3a3' }}
                  >
                    {node.group === 'Team' ? (
                      <Users className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    ) : (
                      node.name.charAt(0).toUpperCase()
                    )}
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-bold text-[15px] leading-snug text-white wrap-break-word">
                      {renderStyledName(node.name)}
                    </h3>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[9px] uppercase tracking-widest font-semibold">
                      <span style={{ color: teamColor ?? '#737373' }}>
                        {node.group === 'Team'
                          ? `Team · ${getTeamTierLabel(teamMemberCount)}`
                          : node.group}
                      </span>
                      {!node.hometown && nodeProfile.activeYearsLabel && (
                        <span className="text-neutral-500 font-mono tracking-normal">
                          &middot; {nodeProfile.activeYearsLabel}
                        </span>
                      )}
                    </div>
                    {node.hometown && (
                      <div className="mt-1 flex items-center gap-1 text-[11px] text-neutral-400">
                        <MapPin className="w-3 h-3 text-neutral-500 shrink-0" strokeWidth={2} aria-hidden="true" />
                        <span className="truncate">{subtitleParts.join(' · ')}</span>
                      </div>
                    )}
                  </div>
                </div>
                <CardActions
                  isCameraLocked={isCameraLocked}
                  onToggleLock={onToggleLock}
                  onClose={onClose}
                />
              </div>
            )}

            <NodeMetricsGrid node={node} />
            {activeStats && <WinLossStatsBlock stats={activeStats} />}

            {hasBackContent && (
              <button
                type="button"
                onClick={() => onFlip(true)}
                className="group/flip w-full border-t border-neutral-800/70 px-4 py-2.5 flex items-center justify-between text-[10px] uppercase tracking-wider font-semibold text-neutral-400 hover:text-white hover:bg-neutral-900/50 transition-colors cursor-pointer focus-visible:outline focus-visible:outline-neutral-500"
              >
                <span>{backTriggerLabel}</span>
                <ArrowRight
                  className="w-3 h-3 text-neutral-500 group-hover/flip:text-white group-hover/flip:translate-x-0.5 transition-all"
                  strokeWidth={2}
                  aria-hidden="true"
                />
              </button>
            )}
          </div>

          {/* BACK FACE */}
          {hasBackContent && (
            <div
              aria-hidden={!isFlipped}
              onWheel={(ev) => ev.stopPropagation()}
              className={`pulso-flip-face pulso-flip-back w-full flex flex-col bg-[#0d0d0d] border border-neutral-800 text-neutral-200 shadow-2xl rounded-none ${
                isFlipped
                  ? 'relative max-h-[calc(100dvh-10.5rem)] pointer-events-auto'
                  : 'absolute inset-0 overflow-hidden pointer-events-none'
              }`}
            >
              <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-neutral-800/70 shrink-0">
                <button
                  type="button"
                  onClick={() => onFlip(false)}
                  className="group/back flex items-center gap-1.5 min-w-0 text-left text-xs font-semibold text-neutral-300 hover:text-white transition-colors cursor-pointer focus-visible:outline focus-visible:outline-neutral-500"
                >
                  <ArrowLeft
                    className="w-3.5 h-3.5 text-neutral-500 group-hover/back:text-white group-hover/back:-translate-x-0.5 transition-all shrink-0"
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                  <span className="truncate">{node.name}</span>
                </button>

                <CardActions
                  isCameraLocked={isCameraLocked}
                  onToggleLock={onToggleLock}
                  onClose={onClose}
                />
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain custom-scrollbar px-4 pt-3.5 pb-4">
                {extendedDetails}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <MobileBottomSheet maxHeightClass="max-h-[78dvh]">
      {isMobileExpanded ? (
        /* Stage 2: Expanded Sheet (Full-Bleed Portrait Hero + Scrollable Stats & Details) */
        <>
          {hasHeroPortrait ? (
            <PortraitHero
              node={node}
              subtitleParts={subtitleParts}
              topLeft={
                <button
                  type="button"
                  onClick={() => onMobileExpandedChange(false)}
                  aria-label="Collapse profile sheet"
                  className="inline-flex items-center gap-1 p-1 text-[10px] uppercase tracking-wider font-semibold text-white/80 hover:text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)] cursor-pointer"
                >
                  <ChevronDown className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
                  <span>Collapse</span>
                </button>
              }
              isCameraLocked={isCameraLocked}
              onToggleLock={onToggleLock}
              onClose={onClose}
              onAvatarError={onAvatarError}
              heightClass="h-48"
              topBarClass="top-3 left-3 right-3"
              topFadeClass="bg-linear-to-b from-black/70 via-black/25 to-transparent"
              bottomFadeClass="h-24"
              onTouchStart={onTouchStart}
              onTouchEnd={onTouchEnd}
            />
          ) : (
            <div
              onTouchStart={onTouchStart}
              onTouchEnd={onTouchEnd}
              className="shrink-0 border-b border-neutral-800/70"
            >
              <SheetDragHandle />
              <div className="flex items-center justify-between gap-2 px-4 pt-1 pb-3">
                <button
                  type="button"
                  onClick={() => onMobileExpandedChange(false)}
                  className="flex items-center gap-1.5 min-w-0 text-left text-sm font-bold text-white cursor-pointer"
                >
                  <ChevronDown className="w-4 h-4 text-neutral-400 shrink-0" strokeWidth={2} aria-hidden="true" />
                  <span className="truncate">{node.name}</span>
                </button>
                <CardActions
                  isCameraLocked={isCameraLocked}
                  onToggleLock={onToggleLock}
                  onClose={onClose}
                />
              </div>
            </div>
          )}

          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain custom-scrollbar pb-[max(1.25rem,env(safe-area-inset-bottom))]">
            <NodeMetricsGrid node={node} />
            {activeStats && <WinLossStatsBlock stats={activeStats} />}
            {hasBackContent && (
              <div className="border-t border-neutral-800/70 px-4 pt-3.5">
                {extendedDetails}
              </div>
            )}
          </div>
        </>
      ) : (
        /* Stage 1: Compact Peek Bottom Sheet (~155px tall — leaves top ~70% 3D canvas open) */
        <div
          onTouchStart={onTouchStart}
          onTouchEnd={onTouchEnd}
          className="pb-[env(safe-area-inset-bottom)]"
        >
          <SheetDragHandle />

          <div className="px-4 pt-1 pb-2.5 flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-3 min-w-0">
              {hasHeroPortrait ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={node.id}
                  src={node.avatar_url!}
                  alt={node.name}
                  onError={onAvatarError}
                  className="w-12 h-12 rounded-none object-cover object-[50%_20%] border border-neutral-800 shrink-0"
                />
              ) : (
                <div
                  className="w-11 h-11 rounded-none bg-neutral-900 border border-neutral-800/80 flex items-center justify-center text-sm font-bold shrink-0"
                  style={{ color: teamColor ?? '#a3a3a3' }}
                >
                  {node.group === 'Team' ? (
                    <Users className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  ) : (
                    node.name.charAt(0).toUpperCase()
                  )}
                </div>
              )}

              <div className="min-w-0">
                <h3 className="font-bold text-[15px] leading-tight text-white truncate">
                  {renderStyledName(node.name)}
                </h3>
                <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-neutral-400 truncate">
                  <span
                    className="uppercase tracking-wider font-semibold text-[9px] shrink-0"
                    style={{ color: teamColor ?? '#737373' }}
                  >
                    {node.group === 'Team'
                      ? `Team · ${getTeamTierLabel(teamMemberCount)}`
                      : node.group}
                  </span>
                  {subtitleParts.length > 0 && (
                    <span className="truncate text-neutral-500">
                      &middot; {subtitleParts.join(' · ')}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <CardActions
              isCameraLocked={isCameraLocked}
              onToggleLock={onToggleLock}
              onClose={onClose}
            />
          </div>

          {/* Compact Scannable Inline Metrics + 2px W/D/L Bar */}
          <div className="px-4 pb-3">
            <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-neutral-400">
              <div className="flex items-center gap-2.5">
                {node.total_views != null && (
                  <span>
                    <strong className="text-neutral-100 font-semibold">
                      {formatViews(node.total_views)}
                    </strong>{' '}
                    <span className="text-[9px] uppercase text-neutral-500 font-sans">views</span>
                  </span>
                )}
                {node.battleCount != null && node.group !== 'Event' && (
                  <span>
                    <strong className="text-neutral-100 font-semibold">
                      {node.battleCount.toLocaleString()}
                    </strong>{' '}
                    <span className="text-[9px] uppercase text-neutral-500 font-sans">battles</span>
                  </span>
                )}
              </div>
              {activeStats && (
                <div className="flex items-center gap-1.5 shrink-0">
                  <span>
                    <span className="text-[#4ade80] font-semibold">{activeStats.wins}</span>
                    <span className="text-neutral-600">-</span>
                    <span className="text-[#f87171] font-semibold">{activeStats.losses}</span>
                    {activeStats.draws > 0 && (
                      <>
                        <span className="text-neutral-600">-</span>
                        <span className="text-neutral-400">{activeStats.draws}</span>
                      </>
                    )}
                  </span>
                  <span className="text-neutral-200 font-semibold">
                    {((activeStats.winRate || 0) * 100).toFixed(0)}%
                  </span>
                </div>
              )}
            </div>

            {activeStats && <WdlProgressBar stats={activeStats} className="mt-2" />}
          </div>

          {isMobileExpandable && (
            <button
              type="button"
              onClick={() => onMobileExpandedChange(true)}
              className="w-full border-t border-neutral-800/70 px-4 py-2.5 flex items-center justify-between text-[10px] uppercase tracking-wider font-semibold text-neutral-400 active:bg-neutral-900 hover:text-white transition-colors cursor-pointer"
            >
              <span>{backTriggerLabel}</span>
              <ChevronUp className="w-3.5 h-3.5 text-neutral-500" strokeWidth={2} aria-hidden="true" />
            </button>
          )}
        </div>
      )}
    </MobileBottomSheet>
  );
}
