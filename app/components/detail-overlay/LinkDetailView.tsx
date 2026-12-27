'use client';

import React from 'react';
import { X } from 'lucide-react';
import {
  formatMatchFormat,
  formatMatchType,
  formatViews,
  renderStyledName,
} from '../../utils/helpers';
import type { GraphLink, GraphNode } from '../../types/graph';
import { MobileBottomSheet, SheetDragHandle } from '../ui/MobileBottomSheet';
import { ConnectionBadge, ParticipantsList } from './DetailPrimitives';

interface LinkDetailViewProps {
  link: GraphLink;
  sourceNode: GraphNode | null;
  targetNode: GraphNode | null;
  participants: GraphNode[];
  winnerId: string | null;
  isDesktop: boolean;
  onClose: () => void;
  onSelectNode: (node: GraphNode) => void;
  onTouchStart: (ev: React.TouchEvent) => void;
  onTouchEnd: (ev: React.TouchEvent) => void;
}

function LinkBody({
  link,
  sourceNode,
  targetNode,
  participants,
  winnerId,
  onSelectNode,
}: {
  link: GraphLink;
  sourceNode: GraphNode | null;
  targetNode: GraphNode | null;
  participants: GraphNode[];
  winnerId: string | null;
  onSelectNode: (node: GraphNode) => void;
}) {
  return (
    <>
      <div className="px-4 py-3 border-b border-neutral-800/70 flex justify-between items-center text-center gap-1 text-xs">
        {sourceNode ? (
          <button
            type="button"
            onClick={() => onSelectNode(sourceNode)}
            className={`font-bold flex-1 truncate hover:underline cursor-pointer ${
              link.type === 'WON' ? 'text-[#4ade80]' : 'text-white'
            }`}
            title={sourceNode.name}
          >
            {renderStyledName(sourceNode.name)}
          </button>
        ) : (
          <span
            className={`font-bold flex-1 truncate ${
              link.type === 'WON' ? 'text-[#4ade80]' : 'text-white'
            }`}
          >
            {renderStyledName(link.source.name || link.source)}
          </span>
        )}

        <ConnectionBadge type={link.type} />

        {targetNode ? (
          <button
            type="button"
            onClick={() => onSelectNode(targetNode)}
            className={`font-bold flex-1 truncate hover:underline cursor-pointer ${
              link.type === 'DEFEATED' || link.type === 'LOST'
                ? 'text-[#f87171]'
                : 'text-white'
            }`}
            title={targetNode.name}
          >
            {renderStyledName(targetNode.name)}
          </button>
        ) : (
          <span
            className={`font-bold flex-1 truncate ${
              link.type === 'DEFEATED' || link.type === 'LOST'
                ? 'text-[#f87171]'
                : 'text-white'
            }`}
          >
            {renderStyledName(link.target.name || link.target)}
          </span>
        )}
      </div>

      {link.type !== 'MEMBER_OF' && (
        <div className="px-4 py-3 space-y-3 text-xs text-neutral-400">
          {link.battle_name && (
            <div>
              <span className="block text-[9px] uppercase tracking-wider text-neutral-500 mb-0.5">
                Battle Name
              </span>
              <span className="text-white font-medium">
                {renderStyledName(link.battle_name)}
              </span>
            </div>
          )}
          <div className="grid grid-cols-2 gap-y-2.5 gap-x-3">
            {Array.isArray(link.leagues) && link.leagues.length > 0 && (
              <div className="col-span-2">
                <span className="block text-[9px] uppercase tracking-wider text-neutral-500 mb-0.5">
                  League
                </span>
                <span className="text-neutral-200">{link.leagues.join(' × ')}</span>
              </div>
            )}
            {link.event_name && (
              <div>
                <span className="block text-[9px] uppercase tracking-wider text-neutral-500 mb-0.5">
                  Event
                </span>
                <span className="text-neutral-200">
                  {link.event_name}{' '}
                  {link.year ? `('${String(link.year).slice(-2)})` : ''}
                </span>
              </div>
            )}
            {link.match_format && (
              <div>
                <span className="block text-[9px] uppercase tracking-wider text-neutral-500 mb-0.5">
                  Format
                </span>
                <span className="text-neutral-200">
                  {formatMatchFormat(link.match_format)}
                </span>
              </div>
            )}
            {link.match_type && (
              <div>
                <span className="block text-[9px] uppercase tracking-wider text-neutral-500 mb-0.5">
                  Type
                </span>
                <span className="text-neutral-200">
                  {formatMatchType(link.match_type)}
                </span>
              </div>
            )}
            {link.view_count != null && (
              <div>
                <span className="block text-[9px] uppercase tracking-wider text-neutral-500 mb-0.5">
                  Views
                </span>
                <span
                  className="text-neutral-200 font-mono tabular-nums"
                  title={link.view_count.toLocaleString()}
                >
                  {formatViews(link.view_count)}
                </span>
              </div>
            )}
          </div>

          <ParticipantsList
            participants={participants}
            winnerId={winnerId}
            onSelectNode={onSelectNode}
            className="pt-3 border-t border-neutral-800/70"
          />
        </div>
      )}
    </>
  );
}

export function LinkDetailView({
  link,
  sourceNode,
  targetNode,
  participants,
  winnerId,
  isDesktop,
  onClose,
  onSelectNode,
  onTouchStart,
  onTouchEnd,
}: LinkDetailViewProps) {
  if (isDesktop) {
    return (
      <div className="hidden md:block absolute top-24 left-6 z-60 w-73 max-h-[calc(100dvh-10.5rem)] overflow-y-auto overscroll-contain custom-scrollbar bg-[#0d0d0d]/95 backdrop-blur-md border border-neutral-800 text-neutral-200 shadow-2xl pointer-events-auto rounded-none">
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-neutral-800/70">
          <span className="text-[10px] uppercase tracking-wider text-neutral-400 font-semibold">
            Connection Details
          </span>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-neutral-500 hover:text-white transition-colors cursor-pointer focus-visible:outline focus-visible:outline-neutral-500"
            aria-label="Close connection details"
          >
            <X className="w-3.5 h-3.5" strokeWidth={1.9} aria-hidden="true" />
          </button>
        </div>
        <LinkBody
          link={link}
          sourceNode={sourceNode}
          targetNode={targetNode}
          participants={participants}
          winnerId={winnerId}
          onSelectNode={onSelectNode}
        />
      </div>
    );
  }

  return (
    <MobileBottomSheet maxHeightClass="max-h-[65dvh]">
      <div
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
        className="shrink-0 border-b border-neutral-800/70"
      >
        <SheetDragHandle />
        <div className="flex items-center justify-between gap-2 px-4 pt-1 pb-2.5">
          <span className="text-[10px] uppercase tracking-wider text-neutral-400 font-semibold">
            Connection Details
          </span>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-neutral-400 hover:text-white transition-colors cursor-pointer"
            aria-label="Close connection details"
          >
            <X className="w-4 h-4" strokeWidth={1.9} aria-hidden="true" />
          </button>
        </div>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain custom-scrollbar pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <LinkBody
          link={link}
          sourceNode={sourceNode}
          targetNode={targetNode}
          participants={participants}
          winnerId={winnerId}
          onSelectNode={onSelectNode}
        />
      </div>
    </MobileBottomSheet>
  );
}
