'use client';

import React from 'react';
import { formatMatchType, formatViews } from '../../utils/helpers';
import type { GraphNode } from '../../types/graph';
import { MobileBottomSheet, SheetDragHandle } from '../ui/MobileBottomSheet';
import { BattleHeader, ParticipantsList } from './DetailPrimitives';

interface BattleDetailViewProps {
  battleNode: GraphNode;
  participants: GraphNode[];
  winnerId: string | null;
  isDesktop: boolean;
  isCameraLocked: boolean;
  onToggleLock: () => void;
  onClose: () => void;
  onSelectNode: (node: GraphNode) => void;
  onTouchStart: (ev: React.TouchEvent) => void;
  onTouchEnd: (ev: React.TouchEvent) => void;
}

function BattleBody({
  battleNode,
  participants,
  winnerId,
  onSelectNode,
}: {
  battleNode: GraphNode;
  participants: GraphNode[];
  winnerId: string | null;
  onSelectNode: (node: GraphNode) => void;
}) {
  return (
    <>
      <div className="px-4 py-3 grid grid-cols-2 gap-y-2.5 gap-x-3 text-xs text-neutral-400">
        {Array.isArray(battleNode.leagues) && battleNode.leagues.length > 0 && (
          <div className="col-span-2">
            <span className="block text-[9px] uppercase tracking-wider text-neutral-500 mb-0.5">
              League
            </span>
            <span className="text-neutral-200">{battleNode.leagues.join(' × ')}</span>
          </div>
        )}
        {battleNode.event_name && (
          <div>
            <span className="block text-[9px] uppercase tracking-wider text-neutral-500 mb-0.5">
              Event
            </span>
            <span className="text-neutral-200">
              {battleNode.event_name}{' '}
              {battleNode.year ? `('${String(battleNode.year).slice(-2)})` : ''}
            </span>
          </div>
        )}
        {battleNode.match_type && (
          <div>
            <span className="block text-[9px] uppercase tracking-wider text-neutral-500 mb-0.5">
              Type
            </span>
            <span className="text-neutral-200">{formatMatchType(battleNode.match_type)}</span>
          </div>
        )}
        {battleNode.total_views != null && (
          <div>
            <span className="block text-[9px] uppercase tracking-wider text-neutral-500 mb-0.5">
              Views
            </span>
            <span
              className="text-neutral-200 font-mono tabular-nums"
              title={battleNode.total_views.toLocaleString()}
            >
              {formatViews(battleNode.total_views)}
            </span>
          </div>
        )}
      </div>

      <ParticipantsList
        participants={participants}
        winnerId={winnerId}
        onSelectNode={onSelectNode}
      />
    </>
  );
}

export function BattleDetailView({
  battleNode,
  participants,
  winnerId,
  isDesktop,
  isCameraLocked,
  onToggleLock,
  onClose,
  onSelectNode,
  onTouchStart,
  onTouchEnd,
}: BattleDetailViewProps) {
  if (isDesktop) {
    return (
      <div className="hidden md:block pulso-flip-scene absolute top-24 left-6 z-60 w-73 pointer-events-none">
        <div className="pointer-events-auto max-h-[calc(100dvh-10.5rem)] overflow-y-auto overscroll-contain custom-scrollbar bg-[#0d0d0d]/95 backdrop-blur-md border border-neutral-800 text-neutral-200 shadow-2xl rounded-none">
          <BattleHeader
            battleNode={battleNode}
            isCameraLocked={isCameraLocked}
            onToggleLock={onToggleLock}
            onClose={onClose}
            className="px-4 pt-4 pb-3 border-b border-neutral-800/70"
          />
          <BattleBody
            battleNode={battleNode}
            participants={participants}
            winnerId={winnerId}
            onSelectNode={onSelectNode}
          />
        </div>
      </div>
    );
  }

  return (
    <MobileBottomSheet maxHeightClass="max-h-[78dvh]">
      <div
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
        className="shrink-0 border-b border-neutral-800/70"
      >
        <SheetDragHandle />
        <BattleHeader
          battleNode={battleNode}
          isCameraLocked={isCameraLocked}
          onToggleLock={onToggleLock}
          onClose={onClose}
          className="px-4 pt-1 pb-3"
        />
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain custom-scrollbar pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <BattleBody
          battleNode={battleNode}
          participants={participants}
          winnerId={winnerId}
          onSelectNode={onSelectNode}
        />
      </div>
    </MobileBottomSheet>
  );
}
