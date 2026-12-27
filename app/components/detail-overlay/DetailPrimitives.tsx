'use client';

import React from 'react';
import {
  CircleX,
  Crosshair,
  MapPin,
  Swords,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { formatViews, renderStyledName } from '../../utils/helpers';
import type { GraphNode, NodeStats } from '../../types/graph';

const CONNECTION_BADGES: Record<string, { label: string; icon: React.ReactNode }> = {
  DEFEATED: {
    label: 'DEFEATED',
    icon: <Trophy className="w-3 h-3 text-[#eab308] shrink-0" strokeWidth={2} aria-hidden="true" />,
  },
  WON: {
    label: 'WON',
    icon: <Trophy className="w-3 h-3 text-[#4ade80] shrink-0" strokeWidth={2} aria-hidden="true" />,
  },
  LOST: {
    label: 'LOST',
    icon: <CircleX className="w-3 h-3 text-[#f87171] shrink-0" strokeWidth={2} aria-hidden="true" />,
  },
  PARTICIPATED_IN: {
    label: 'PARTICIPATED IN',
    icon: <Swords className="w-3 h-3 text-neutral-400 shrink-0" strokeWidth={2} aria-hidden="true" />,
  },
  BATTLED: {
    label: 'BATTLED',
    icon: <Swords className="w-3 h-3 text-neutral-400 shrink-0" strokeWidth={2} aria-hidden="true" />,
  },
  MEMBER_OF: {
    label: 'MEMBER OF',
    icon: <Users className="w-3 h-3 text-[#0ea5e9] shrink-0" strokeWidth={2} aria-hidden="true" />,
  },
};

export function ConnectionBadge({ type }: { type: string }) {
  const badge = CONNECTION_BADGES[type] ?? CONNECTION_BADGES.MEMBER_OF;
  return (
    <span className="inline-flex items-center gap-1 text-[9px] tracking-wider uppercase font-semibold text-neutral-400 px-1.5 whitespace-nowrap shrink-0">
      {badge.icon}
      <span>{badge.label}</span>
    </span>
  );
}

interface CardActionsProps {
  isCameraLocked: boolean;
  onToggleLock: () => void;
  onClose: () => void;
  overImage?: boolean;
}

/** Unified whisper-subtle bare icon controls shared identically across every card face. */
export function CardActions({
  isCameraLocked,
  onToggleLock,
  onClose,
  overImage = false,
}: CardActionsProps) {
  const shadowClass = overImage ? 'drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]' : '';
  return (
    <div className="flex items-center gap-1.5 shrink-0">
      <button
        type="button"
        onClick={onToggleLock}
        className={`relative p-1.5 md:p-1 transition-colors cursor-pointer focus-visible:outline focus-visible:outline-neutral-500 ${shadowClass} ${
          isCameraLocked
            ? 'text-white'
            : overImage
              ? 'text-white/50 hover:text-white'
              : 'text-neutral-600 hover:text-neutral-300'
        }`}
        title={
          isCameraLocked
            ? 'Camera locked to node — click to unlock'
            : 'Lock camera to node'
        }
        aria-label={isCameraLocked ? 'Unlock Camera' : 'Lock Camera to Node'}
        aria-pressed={isCameraLocked}
      >
        <Crosshair className="w-4 h-4 md:w-3.5 md:h-3.5" strokeWidth={1.9} aria-hidden="true" />
        {isCameraLocked && (
          <span
            aria-hidden="true"
            className="absolute bottom-0.5 md:bottom-0 left-1/2 -translate-x-1/2 w-1.5 h-px bg-white/80"
          />
        )}
      </button>
      <button
        type="button"
        onClick={onClose}
        className={`p-1.5 md:p-1 transition-colors cursor-pointer focus-visible:outline focus-visible:outline-neutral-500 ${shadowClass} ${
          overImage
            ? 'text-white/70 hover:text-white'
            : 'text-neutral-500 hover:text-white'
        }`}
        aria-label="Close details"
      >
        <X className="w-4 h-4 md:w-3.5 md:h-3.5" strokeWidth={1.9} aria-hidden="true" />
      </button>
    </div>
  );
}

interface PortraitHeroProps {
  node: GraphNode;
  subtitleParts: string[];
  topLeft: React.ReactNode;
  isCameraLocked: boolean;
  onToggleLock: () => void;
  onClose: () => void;
  onAvatarError: () => void;
  heightClass: string;
  topBarClass: string;
  topFadeClass: string;
  bottomFadeClass: string;
  onTouchStart?: (ev: React.TouchEvent) => void;
  onTouchEnd?: (ev: React.TouchEvent) => void;
}

export function PortraitHero({
  node,
  subtitleParts,
  topLeft,
  isCameraLocked,
  onToggleLock,
  onClose,
  onAvatarError,
  heightClass,
  topBarClass,
  topFadeClass,
  bottomFadeClass,
  onTouchStart,
  onTouchEnd,
}: PortraitHeroProps) {
  return (
    <div
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
      className={`relative w-full ${heightClass} bg-neutral-950 overflow-hidden select-none shrink-0`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        key={node.id}
        src={node.avatar_url!}
        alt={node.name}
        onError={onAvatarError}
        className="w-full h-full object-cover object-[50%_20%]"
      />
      <div
        aria-hidden="true"
        className={`absolute inset-x-0 top-0 h-16 ${topFadeClass} pointer-events-none`}
      />
      <div
        aria-hidden="true"
        className={`absolute inset-x-0 bottom-0 ${bottomFadeClass} bg-linear-to-t from-[#0d0d0d] via-[#0d0d0d]/85 via-35% to-transparent pointer-events-none`}
      />
      <div className={`absolute ${topBarClass} flex items-center justify-between gap-2`}>
        {topLeft}
        <CardActions
          isCameraLocked={isCameraLocked}
          onToggleLock={onToggleLock}
          onClose={onClose}
          overImage
        />
      </div>
      <div className="absolute bottom-0 inset-x-0 px-4 pb-2">
        <h3 className="font-bold text-lg leading-tight tracking-tight text-white wrap-break-word">
          {renderStyledName(node.name)}
        </h3>
        {subtitleParts.length > 0 && (
          <div className="mt-0.5 flex items-center gap-1 text-[11px] text-neutral-400">
            {node.hometown && (
              <MapPin className="w-3 h-3 text-neutral-500 shrink-0" strokeWidth={2} aria-hidden="true" />
            )}
            <span className="truncate">{subtitleParts.join(' · ')}</span>
          </div>
        )}
      </div>
    </div>
  );
}

export function WdlProgressBar({ stats, className = 'mt-2.5' }: { stats: NodeStats; className?: string }) {
  if (stats.total <= 0) return null;
  return (
    <div className={`${className} flex h-0.5 w-full bg-neutral-900 overflow-hidden`} aria-hidden="true">
      {stats.wins > 0 && (
        <div
          className="h-full bg-[#4ade80]"
          style={{ width: `${(stats.wins / stats.total) * 100}%` }}
        />
      )}
      {stats.draws > 0 && (
        <div
          className="h-full bg-neutral-500"
          style={{ width: `${(stats.draws / stats.total) * 100}%` }}
        />
      )}
      {stats.losses > 0 && (
        <div
          className="h-full bg-[#f87171]"
          style={{ width: `${(stats.losses / stats.total) * 100}%` }}
        />
      )}
    </div>
  );
}

export function NodeMetricsGrid({ node }: { node: GraphNode }) {
  if (node.total_views == null && node.battleCount == null) return null;
  return (
    <div className="px-4 py-3 grid grid-cols-2 gap-3">
      {node.total_views != null && (
        <div>
          <span className="block text-[9px] uppercase tracking-wider text-neutral-500">
            Total Views
          </span>
          <span
            className="block mt-0.5 text-sm font-semibold font-mono tabular-nums text-neutral-100"
            title={node.total_views.toLocaleString()}
          >
            {formatViews(node.total_views)}
          </span>
        </div>
      )}
      {node.battleCount != null && node.group !== 'Event' && (
        <div>
          <span className="block text-[9px] uppercase tracking-wider text-neutral-500">
            Total Battles
          </span>
          <span className="block mt-0.5 text-sm font-semibold font-mono tabular-nums text-neutral-100">
            {node.battleCount.toLocaleString()}
          </span>
        </div>
      )}
    </div>
  );
}

export function WinLossStatsBlock({ stats }: { stats: NodeStats }) {
  return (
    <div className="border-t border-neutral-800/70 px-4 pt-3 pb-3.5">
      <div className="grid grid-cols-4 text-center">
        <div>
          <span className="block text-[#4ade80] text-xs font-bold font-mono tabular-nums">
            {stats.wins}
          </span>
          <span className="text-[9px] text-neutral-500 uppercase tracking-wider">Wins</span>
        </div>
        <div>
          <span className="block text-[#f87171] text-xs font-bold font-mono tabular-nums">
            {stats.losses}
          </span>
          <span className="text-[9px] text-neutral-500 uppercase tracking-wider">Losses</span>
        </div>
        <div>
          <span className="block text-neutral-400 text-xs font-bold font-mono tabular-nums">
            {stats.draws}
          </span>
          <span className="text-[9px] text-neutral-500 uppercase tracking-wider">Draws</span>
        </div>
        <div>
          <span className="block text-neutral-100 text-xs font-bold font-mono tabular-nums">
            {((stats.winRate || 0) * 100).toFixed(0)}%
          </span>
          <span className="text-[9px] text-neutral-500 uppercase tracking-wider">Win Rate</span>
        </div>
      </div>
      <WdlProgressBar stats={stats} />
    </div>
  );
}

interface BattleHeaderProps {
  battleNode: GraphNode;
  isCameraLocked: boolean;
  onToggleLock: () => void;
  onClose: () => void;
  className: string;
}

export function BattleHeader({
  battleNode,
  isCameraLocked,
  onToggleLock,
  onClose,
  className,
}: BattleHeaderProps) {
  return (
    <div className={`flex items-start justify-between gap-2 ${className}`}>
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-10 h-10 rounded-none bg-neutral-900 border border-neutral-800/80 flex items-center justify-center shrink-0 text-[#eab308]">
          <Swords className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h3 className="font-bold text-sm leading-snug text-white wrap-break-word">
            {renderStyledName(battleNode.name)}
          </h3>
          <span className="block mt-0.5 text-[9px] uppercase tracking-widest text-[#eab308] font-semibold">
            {battleNode.match_format === '3way'
              ? '3-Way Battle'
              : battleNode.match_format === 'royal_rumble'
                ? 'Royal Rumble'
                : 'Battle'}
          </span>
        </div>
      </div>
      <CardActions
        isCameraLocked={isCameraLocked}
        onToggleLock={onToggleLock}
        onClose={onClose}
      />
    </div>
  );
}

interface ParticipantsListProps {
  participants: GraphNode[];
  winnerId: string | null;
  onSelectNode: (node: GraphNode) => void;
  className?: string;
}

export function ParticipantsList({
  participants,
  winnerId,
  onSelectNode,
  className = 'px-4 py-3 border-t border-neutral-800/70',
}: ParticipantsListProps) {
  if (participants.length === 0) return null;
  return (
    <div className={className}>
      <span className="block text-[9px] uppercase tracking-wider text-neutral-500 mb-2 font-semibold">
        Participants ({participants.length})
      </span>
      <div className="flex flex-wrap gap-x-3 gap-y-2">
        {participants.map((p) => {
          const isWinner = p.id === winnerId;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => onSelectNode(p)}
              className={`inline-flex items-center gap-1 text-xs md:text-[11px] transition-colors cursor-pointer ${
                isWinner
                  ? 'text-[#4ade80] font-semibold hover:underline'
                  : 'text-neutral-300 hover:text-white hover:underline'
              }`}
            >
              {isWinner && (
                <Trophy className="w-3 h-3 text-[#4ade80] shrink-0" strokeWidth={2} aria-hidden="true" />
              )}
              <span>{p.name}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
