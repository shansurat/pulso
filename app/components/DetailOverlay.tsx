'use client';

import React, { useEffect, useMemo } from 'react';
import { CircleX, Crosshair, Swords, Trophy, Users, X } from 'lucide-react';
import {
  formatMatchFormat,
  formatMatchType,
  formatViews,
  getTeamTierLabel,
  renderStyledName,
} from '../utils/helpers';
import { getTeamNodeColor } from '../utils/geometries';
import { GraphNode, GraphLink } from '../hooks/useGraphData';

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

function renderConnectionBadge(type: string) {
  const badge = CONNECTION_BADGES[type] ?? CONNECTION_BADGES.MEMBER_OF;
  return (
    <span className="inline-flex items-center gap-1 text-[10px] tracking-wider uppercase font-semibold text-neutral-400 px-1.5 whitespace-nowrap shrink-0">
      {badge.icon}
      <span>{badge.label}</span>
    </span>
  );
}

interface DetailOverlayProps {
  selectedNode: GraphNode | null;
  selectedLink: GraphLink | null;
  setSelectedNodeId: (id: string | null) => void;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  setSelectedLink: (link: any | null) => void;
  onSelectNode: (node: GraphNode) => void;
  nodeStats: Record<string, { wins: number; losses: number; draws: number; total: number; winRate: number }>;
  battleParticipants: GraphNode[];
  displayData: { nodes: GraphNode[]; links: GraphLink[] };
  isCameraLocked: boolean;
  setIsCameraLocked: (locked: boolean) => void;
}

export function DetailOverlay({
  selectedNode,
  selectedLink,
  setSelectedNodeId,
  setSelectedLink,
  onSelectNode,
  nodeStats,
  battleParticipants,
  displayData,
  isCameraLocked,
  setIsCameraLocked,
}: DetailOverlayProps) {
  // Dismiss selected node or link card with Escape (respecting higher-priority popovers)
  useEffect(() => {
    if (!selectedNode && !selectedLink) return;
    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && !ev.defaultPrevented) {
        ev.preventDefault();
        setSelectedNodeId(null);
        setSelectedLink(null);
        setIsCameraLocked(true);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [selectedNode, selectedLink, setSelectedNodeId, setSelectedLink, setIsCameraLocked]);

  // Resolve Team members for Team node cards
  const teamMembers = useMemo(() => {
    if (!selectedNode || selectedNode.group !== 'Team' || !selectedNode.memberIds?.length) {
      return [];
    }
    const idSet = new Set(selectedNode.memberIds);
    return displayData.nodes.filter((n) => idSet.has(n.id));
  }, [selectedNode, displayData.nodes]);

  // Resolve clickable endpoints for Link cards
  const linkEndpoints = useMemo(() => {
    if (!selectedLink) return { sourceNode: null, targetNode: null };
    const sourceId = typeof selectedLink.source === 'object' ? selectedLink.source.id : selectedLink.source;
    const targetId = typeof selectedLink.target === 'object' ? selectedLink.target.id : selectedLink.target;
    return {
      sourceNode: displayData.nodes.find((n) => n.id === sourceId) ?? null,
      targetNode: displayData.nodes.find((n) => n.id === targetId) ?? null,
    };
  }, [selectedLink, displayData.nodes]);

  const activeStats = selectedNode ? nodeStats[selectedNode.id] : undefined;
  const teamMemberCount = selectedNode?.group === 'Team' ? (selectedNode.memberIds?.length ?? 0) : 0;
  const teamColor = selectedNode?.group === 'Team' ? getTeamNodeColor(teamMemberCount) : null;

  return (
    <>
      {/* Node Details Overlay */}
      {selectedNode && !selectedLink && (
        <div className="absolute top-24 left-6 max-md:top-28 max-md:left-1/2 max-md:-translate-x-1/2 z-[60] w-72 max-w-[calc(100vw-2rem)] max-h-[calc(100dvh-10.5rem)] overflow-y-auto custom-scrollbar bg-[#0d0d0d]/95 backdrop-blur-md border border-neutral-800 p-4 text-neutral-200 shadow-2xl pointer-events-auto rounded-none">
          {/* Header with dedicated non-overlapping action controls */}
          <div className="flex items-start justify-between gap-2 pb-3 mb-3 border-b border-neutral-800">
            <div className="flex items-center gap-3 min-w-0">
              {selectedNode.avatar_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={selectedNode.avatar_url}
                  alt=""
                  className="w-11 h-11 rounded-none object-cover border border-neutral-800 shrink-0"
                />
              ) : (
                <div
                  className="w-11 h-11 rounded-none bg-neutral-900 border border-neutral-800 flex items-center justify-center text-base font-bold shrink-0"
                  style={{
                    color:
                      selectedNode.group === 'Battle'
                        ? '#eab308'
                        : teamColor ?? '#a3a3a3',
                  }}
                >
                  {selectedNode.group === 'Battle' ? (
                    <Swords className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
                  ) : selectedNode.group === 'Team' ? (
                    <Users className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
                  ) : (
                    selectedNode.name.charAt(0).toUpperCase()
                  )}
                </div>
              )}

              <div className="min-w-0">
                <h3 className="font-bold text-sm leading-snug text-white break-words">
                  {renderStyledName(selectedNode.name)}
                </h3>
                {selectedNode.group === 'Battle' ? (
                  <span className="inline-block mt-1 text-[9px] uppercase tracking-wider bg-[#eab308]/10 border border-[#eab308]/30 text-[#eab308] px-1.5 py-0.5 font-semibold">
                    {selectedNode.match_format === '3way'
                      ? '3-Way Battle'
                      : selectedNode.match_format === 'royal_rumble'
                        ? 'Royal Rumble'
                        : 'Battle'}
                  </span>
                ) : selectedNode.group === 'Team' && teamColor ? (
                  <span
                    className="inline-block mt-1 text-[9px] uppercase tracking-wider border px-1.5 py-0.5 font-semibold"
                    style={{
                      color: teamColor,
                      borderColor: `${teamColor}4d`,
                      backgroundColor: `${teamColor}1a`,
                    }}
                  >
                    Team &middot; {getTeamTierLabel(teamMemberCount)}
                  </span>
                ) : (
                  <span className="inline-block mt-1 text-[9px] uppercase tracking-wider bg-neutral-900 border border-neutral-800 text-neutral-400 px-1.5 py-0.5 font-semibold">
                    {selectedNode.group}
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setIsCameraLocked(!isCameraLocked)}
                className={`p-1 border transition-colors cursor-pointer focus-visible:outline focus-visible:outline-1 focus-visible:outline-neutral-500 ${
                  isCameraLocked
                    ? 'bg-neutral-800 border-neutral-700 text-white'
                    : 'bg-transparent border-transparent text-neutral-500 hover:text-neutral-300 hover:bg-neutral-900'
                }`}
                title={
                  isCameraLocked
                    ? 'Camera locked to node — click to unlock'
                    : 'Lock camera to node'
                }
                aria-label={isCameraLocked ? 'Unlock Camera' : 'Lock Camera to Node'}
                aria-pressed={isCameraLocked}
              >
                <Crosshair className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedNodeId(null);
                  setIsCameraLocked(true);
                }}
                className="p-1 text-neutral-500 hover:text-white hover:bg-neutral-900 transition-colors cursor-pointer focus-visible:outline focus-visible:outline-1 focus-visible:outline-neutral-500"
                aria-label="Close node details"
              >
                <X className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Metadata Grid */}
          {selectedNode.group === 'Battle' ? (
            <div className="grid grid-cols-2 gap-y-3 gap-x-2 text-xs text-neutral-400">
              {Array.isArray(selectedNode.leagues) && selectedNode.leagues.length > 0 && (
                <div className="col-span-2">
                  <span className="block text-[9px] uppercase tracking-wider text-neutral-500 mb-0.5">
                    League
                  </span>
                  <span className="text-neutral-200">{selectedNode.leagues.join(' × ')}</span>
                </div>
              )}
              {selectedNode.event_name && (
                <div>
                  <span className="block text-[9px] uppercase tracking-wider text-neutral-500 mb-0.5">
                    Event
                  </span>
                  <span className="text-neutral-200">
                    {selectedNode.event_name}{' '}
                    {selectedNode.year ? `('${String(selectedNode.year).slice(-2)})` : ''}
                  </span>
                </div>
              )}
              {selectedNode.match_type && (
                <div>
                  <span className="block text-[9px] uppercase tracking-wider text-neutral-500 mb-0.5">
                    Type
                  </span>
                  <span className="text-neutral-200">{formatMatchType(selectedNode.match_type)}</span>
                </div>
              )}
              {selectedNode.total_views != null && (
                <div>
                  <span className="block text-[9px] uppercase tracking-wider text-neutral-500 mb-0.5">
                    Views
                  </span>
                  <span
                    className="text-neutral-200 font-mono tabular-nums"
                    title={selectedNode.total_views.toLocaleString()}
                  >
                    {formatViews(selectedNode.total_views)}
                  </span>
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-y-2.5 gap-x-2 text-xs text-neutral-400 mb-3.5">
              {selectedNode.hometown && (
                <div className="col-span-2">
                  <span className="block text-[9px] uppercase tracking-wider text-neutral-500 mb-0.5">
                    Hometown
                  </span>
                  <span className="text-neutral-200">{selectedNode.hometown}</span>
                </div>
              )}
              {selectedNode.total_views != null && (
                <div>
                  <span className="block text-[9px] uppercase tracking-wider text-neutral-500 mb-0.5">
                    Total Views
                  </span>
                  <span
                    className="text-neutral-200 font-mono tabular-nums"
                    title={selectedNode.total_views.toLocaleString()}
                  >
                    {formatViews(selectedNode.total_views)}
                  </span>
                </div>
              )}
              {selectedNode.battleCount != null && selectedNode.group !== 'Event' && (
                <div>
                  <span className="block text-[9px] uppercase tracking-wider text-neutral-500 mb-0.5">
                    Total Battles
                  </span>
                  <span className="text-neutral-200 font-mono tabular-nums">
                    {selectedNode.battleCount.toLocaleString()}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Emcee / Team Win-Loss-Draw Record + Visual Ratio Bar */}
          {selectedNode.group !== 'Battle' && activeStats && (
            <div className="bg-neutral-900/50 border border-neutral-800">
              <div className="p-2 flex justify-between text-center text-xs">
                <div>
                  <span className="block text-[#4ade80] font-bold font-mono tabular-nums">
                    {activeStats.wins}
                  </span>
                  <span className="text-[9px] text-neutral-500 uppercase">Wins</span>
                </div>
                <div>
                  <span className="block text-[#f87171] font-bold font-mono tabular-nums">
                    {activeStats.losses}
                  </span>
                  <span className="text-[9px] text-neutral-500 uppercase">Losses</span>
                </div>
                <div>
                  <span className="block text-neutral-400 font-bold font-mono tabular-nums">
                    {activeStats.draws}
                  </span>
                  <span className="text-[9px] text-neutral-500 uppercase">Draws</span>
                </div>
                <div>
                  <span className="block text-neutral-200 font-bold font-mono tabular-nums">
                    {((activeStats.winRate || 0) * 100).toFixed(0)}%
                  </span>
                  <span className="text-[9px] text-neutral-500 uppercase">Win Rate</span>
                </div>
              </div>
              {activeStats.total > 0 && (
                <div className="flex h-0.5 w-full bg-neutral-900 overflow-hidden" aria-hidden="true">
                  {activeStats.wins > 0 && (
                    <div
                      className="h-full bg-[#4ade80]"
                      style={{ width: `${(activeStats.wins / activeStats.total) * 100}%` }}
                    />
                  )}
                  {activeStats.draws > 0 && (
                    <div
                      className="h-full bg-neutral-500"
                      style={{ width: `${(activeStats.draws / activeStats.total) * 100}%` }}
                    />
                  )}
                  {activeStats.losses > 0 && (
                    <div
                      className="h-full bg-[#f87171]"
                      style={{ width: `${(activeStats.losses / activeStats.total) * 100}%` }}
                    />
                  )}
                </div>
              )}
            </div>
          )}

          {/* Clickable Team Members */}
          {selectedNode.group === 'Team' && teamMembers.length > 0 && (
            <div className="mt-3 pt-3 border-t border-neutral-800">
              <span className="block text-[9px] uppercase tracking-wider text-neutral-500 mb-1.5">
                Members ({teamMembers.length})
              </span>
              <div className="flex flex-wrap gap-1">
                {teamMembers.map((member) => (
                  <button
                    key={member.id}
                    type="button"
                    onClick={() => onSelectNode(member)}
                    className="text-[10px] px-2 py-0.5 border bg-neutral-900 border-neutral-800 text-neutral-300 hover:bg-neutral-800 hover:border-neutral-600 hover:text-white transition-colors cursor-pointer"
                  >
                    {member.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Clickable Battle Participants */}
          {selectedNode.group === 'Battle' &&
            battleParticipants.length > 0 &&
            (() => {
              const winsLink = displayData.links.find(
                (l) => l.battle_id === selectedNode.id && l.type === 'WON'
              );
              const winnerId = winsLink
                ? typeof winsLink.source === 'object'
                  ? winsLink.source.id
                  : winsLink.source
                : null;
              return (
                <div className="mt-3 pt-3 border-t border-neutral-800">
                  <span className="block text-[9px] uppercase tracking-wider text-neutral-500 mb-1.5">
                    Participants ({battleParticipants.length})
                  </span>
                  <div className="flex flex-wrap gap-1">
                    {battleParticipants.map((p) => {
                      const isWinner = p.id === winnerId;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => onSelectNode(p)}
                          className={`text-[10px] px-2 py-0.5 border flex items-center gap-1 transition-colors cursor-pointer ${
                            isWinner
                              ? 'bg-green-950/30 border-green-800/40 text-green-400 font-semibold hover:bg-green-950/60 hover:border-green-700'
                              : 'bg-neutral-900 border-neutral-800 text-neutral-300 hover:bg-neutral-800 hover:border-neutral-600 hover:text-white'
                          }`}
                        >
                          {isWinner && (
                            <Trophy className="w-3 h-3 text-green-400 shrink-0" strokeWidth={2} aria-hidden="true" />
                          )}
                          <span>{p.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })()}
        </div>
      )}

      {/* Link Details Overlay */}
      {selectedLink && (
        <div className="absolute top-24 left-6 max-md:top-28 max-md:left-1/2 max-md:-translate-x-1/2 z-[60] w-72 max-w-[calc(100vw-2rem)] max-h-[calc(100dvh-10.5rem)] overflow-y-auto custom-scrollbar bg-[#0d0d0d]/95 backdrop-blur-md border border-neutral-800 p-4 text-neutral-200 shadow-2xl pointer-events-auto rounded-none">
          <div className="flex items-center justify-between gap-2 mb-3 border-b border-neutral-800 pb-2">
            <span className="text-[10px] uppercase tracking-wider text-neutral-400 font-semibold">
              Connection Details
            </span>
            <button
              type="button"
              onClick={() => setSelectedLink(null)}
              className="p-0.5 text-neutral-500 hover:text-white hover:bg-neutral-900 transition-colors cursor-pointer focus-visible:outline focus-visible:outline-1 focus-visible:outline-neutral-500"
              aria-label="Close connection details"
            >
              <X className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
            </button>
          </div>

          {/* Clickable Matchup Header */}
          <div className="flex flex-col gap-1 mb-3.5 text-xs bg-neutral-900/50 p-2 border border-neutral-800">
            <div className="flex justify-between items-center text-center gap-1">
              {linkEndpoints.sourceNode ? (
                <button
                  type="button"
                  onClick={() => onSelectNode(linkEndpoints.sourceNode!)}
                  className={`font-bold flex-1 truncate hover:underline cursor-pointer ${
                    selectedLink.type === 'WON' ? 'text-[#4ade80]' : 'text-white'
                  }`}
                  title={linkEndpoints.sourceNode.name}
                >
                  {renderStyledName(linkEndpoints.sourceNode.name)}
                </button>
              ) : (
                <span
                  className={`font-bold flex-1 truncate ${
                    selectedLink.type === 'WON' ? 'text-[#4ade80]' : 'text-white'
                  }`}
                >
                  {renderStyledName(selectedLink.source.name || selectedLink.source)}
                </span>
              )}

              {renderConnectionBadge(selectedLink.type)}

              {linkEndpoints.targetNode ? (
                <button
                  type="button"
                  onClick={() => onSelectNode(linkEndpoints.targetNode!)}
                  className={`font-bold flex-1 truncate hover:underline cursor-pointer ${
                    selectedLink.type === 'DEFEATED' || selectedLink.type === 'LOST'
                      ? 'text-[#f87171]'
                      : 'text-white'
                  }`}
                  title={linkEndpoints.targetNode.name}
                >
                  {renderStyledName(linkEndpoints.targetNode.name)}
                </button>
              ) : (
                <span
                  className={`font-bold flex-1 truncate ${
                    selectedLink.type === 'DEFEATED' || selectedLink.type === 'LOST'
                      ? 'text-[#f87171]'
                      : 'text-white'
                  }`}
                >
                  {renderStyledName(selectedLink.target.name || selectedLink.target)}
                </span>
              )}
            </div>
          </div>

          {selectedLink.type !== 'MEMBER_OF' && (
            <div className="space-y-3 text-xs text-neutral-400">
              {selectedLink.battle_name && (
                <div>
                  <span className="block text-[9px] uppercase tracking-wider text-neutral-500 mb-0.5">
                    Battle Name
                  </span>
                  <span className="text-white font-medium">
                    {renderStyledName(selectedLink.battle_name)}
                  </span>
                </div>
              )}
              <div className="grid grid-cols-2 gap-y-3 gap-x-2">
                {Array.isArray(selectedLink.leagues) && selectedLink.leagues.length > 0 && (
                  <div className="col-span-2">
                    <span className="block text-[9px] uppercase tracking-wider text-neutral-500 mb-0.5">
                      League
                    </span>
                    <span className="text-neutral-200">{selectedLink.leagues.join(' × ')}</span>
                  </div>
                )}
                {selectedLink.event_name && (
                  <div>
                    <span className="block text-[9px] uppercase tracking-wider text-neutral-500 mb-0.5">
                      Event
                    </span>
                    <span className="text-neutral-200">
                      {selectedLink.event_name}{' '}
                      {selectedLink.year ? `('${String(selectedLink.year).slice(-2)})` : ''}
                    </span>
                  </div>
                )}
                {selectedLink.match_format && (
                  <div>
                    <span className="block text-[9px] uppercase tracking-wider text-neutral-500 mb-0.5">
                      Format
                    </span>
                    <span className="text-neutral-200">
                      {formatMatchFormat(selectedLink.match_format)}
                    </span>
                  </div>
                )}
                {selectedLink.match_type && (
                  <div>
                    <span className="block text-[9px] uppercase tracking-wider text-neutral-500 mb-0.5">
                      Type
                    </span>
                    <span className="text-neutral-200">
                      {formatMatchType(selectedLink.match_type)}
                    </span>
                  </div>
                )}
                {selectedLink.view_count != null && (
                  <div>
                    <span className="block text-[9px] uppercase tracking-wider text-neutral-500 mb-0.5">
                      Views
                    </span>
                    <span
                      className="text-neutral-200 font-mono tabular-nums"
                      title={selectedLink.view_count.toLocaleString()}
                    >
                      {formatViews(selectedLink.view_count)}
                    </span>
                  </div>
                )}
              </div>

              {battleParticipants.length > 0 &&
                (() => {
                  const winsLink = displayData.links.find(
                    (l) => l.battle_id === selectedLink.battle_id && l.type === 'WON'
                  );
                  const winnerId = winsLink
                    ? typeof winsLink.source === 'object'
                      ? winsLink.source.id
                      : winsLink.source
                    : selectedLink.type === 'DEFEATED'
                      ? typeof selectedLink.source === 'object'
                        ? selectedLink.source.id
                        : selectedLink.source
                      : null;

                  return (
                    <div className="mt-3 pt-3 border-t border-neutral-800">
                      <span className="block text-[9px] uppercase tracking-wider text-neutral-500 mb-1.5">
                        Participants ({battleParticipants.length})
                      </span>
                      <div className="flex flex-wrap gap-1">
                        {battleParticipants.map((p) => {
                          const isWinner = p.id === winnerId;
                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => onSelectNode(p)}
                              className={`text-[10px] px-2 py-0.5 border flex items-center gap-1 transition-colors cursor-pointer ${
                                isWinner
                                  ? 'bg-green-950/30 border-green-800/40 text-green-400 font-semibold hover:bg-green-950/60 hover:border-green-700'
                                  : 'bg-neutral-900 border-neutral-800 text-neutral-300 hover:bg-neutral-800 hover:border-neutral-600 hover:text-white'
                              }`}
                            >
                              {isWinner && (
                                <Trophy className="w-3 h-3 text-green-400 shrink-0" strokeWidth={2} aria-hidden="true" />
                              )}
                              <span>{p.name}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}
            </div>
          )}
        </div>
      )}
    </>
  );
}
