'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  CircleX,
  Crosshair,
  MapPin,
  Swords,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import {
  formatMatchFormat,
  formatMatchType,
  formatViews,
  getTeamTierLabel,
  renderStyledName,
  stripMarkdown,
} from '../utils/helpers';
import { getTeamNodeColor } from '../utils/geometries';
import { getLeagueColor } from '../utils/leagues';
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
function CardActions({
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
        className={`relative p-1.5 md:p-1 transition-colors cursor-pointer focus-visible:outline focus-visible:outline-1 focus-visible:outline-neutral-500 ${shadowClass} ${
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
        className={`p-1.5 md:p-1 transition-colors cursor-pointer focus-visible:outline focus-visible:outline-1 focus-visible:outline-neutral-500 ${shadowClass} ${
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

interface TopBattleItem {
  key: string;
  link: GraphLink;
  battleHubNode: GraphNode | null;
  label: string;
  result: 'W' | 'L' | 'D' | null;
  year: number | null;
  views: number | null;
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
  // Keyed by selectedNode.id so switching nodes automatically resets without setState in useEffect
  const [failedAvatarId, setFailedAvatarId] = useState<string | null>(null);
  const [flippedNodeId, setFlippedNodeId] = useState<string | null>(null);
  const [expandedBioNodeId, setExpandedBioNodeId] = useState<string | null>(null);
  const [expandedMobileNodeId, setExpandedMobileNodeId] = useState<string | null>(null);
  const touchStartYRef = useRef<number | null>(null);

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

  // Fast node lookup map for cross-navigation & profile derivation
  const nodeById = useMemo(() => {
    const map = new Map<string, GraphNode>();
    displayData.nodes.forEach((n) => map.set(n.id, n));
    return map;
  }, [displayData.nodes]);

  // Resolve Team members for Team node cards
  const teamMembers = useMemo(() => {
    if (!selectedNode || selectedNode.group !== 'Team' || !selectedNode.memberIds?.length) {
      return [];
    }
    const idSet = new Set(selectedNode.memberIds);
    return displayData.nodes.filter((n) => idSet.has(n.id));
  }, [selectedNode, displayData.nodes]);

  // Derive active years, leagues, teams, and top 5 battles for Emcee & Team cards
  const nodeProfile = useMemo(() => {
    if (!selectedNode || selectedNode.group === 'Battle') {
      return {
        activeYearsLabel: null as string | null,
        leagues: [] as string[],
        teams: [] as GraphNode[],
        topBattles: [] as TopBattleItem[],
      };
    }

    const teams: GraphNode[] = [];
    const teamIdSet = new Set<string>();

    if (selectedNode.group === 'Emcee') {
      displayData.links.forEach((l) => {
        if (l.type !== 'MEMBER_OF') return;
        const sId = typeof l.source === 'object' ? l.source.id : l.source;
        const tId = typeof l.target === 'object' ? l.target.id : l.target;
        if (sId === selectedNode.id && !teamIdSet.has(tId)) {
          teamIdSet.add(tId);
          const teamNode = nodeById.get(tId);
          if (teamNode) teams.push(teamNode);
        }
      });
    }

    let minYear = Infinity;
    let maxYear = -Infinity;
    const leagueCounts = new Map<string, number>();
    const battlesByKey = new Map<string, TopBattleItem>();

    displayData.links.forEach((link, idx) => {
      if (link.type === 'MEMBER_OF') return;
      const sId = typeof link.source === 'object' ? link.source.id : link.source;
      const tId = typeof link.target === 'object' ? link.target.id : link.target;

      const isSelfSource = sId === selectedNode.id || teamIdSet.has(sId);
      const isSelfTarget = tId === selectedNode.id || teamIdSet.has(tId);
      if (!isSelfSource && !isSelfTarget) return;

      if (typeof link.year === 'number' && link.year > 0) {
        if (link.year < minYear) minYear = link.year;
        if (link.year > maxYear) maxYear = link.year;
      }

      if (Array.isArray(link.leagues)) {
        link.leagues.forEach((lg) => {
          leagueCounts.set(lg, (leagueCounts.get(lg) ?? 0) + 1);
        });
      }

      const battleKey = link.battle_id || `link_${idx}`;
      if (battlesByKey.has(battleKey)) return;

      const otherId = isSelfSource ? tId : sId;
      const otherNode = nodeById.get(otherId) ?? null;
      const isHub = otherNode?.group === 'Battle';

      const winners = link.winner || [];
      const isUnjudged =
        link.match_type === 'promo' ||
        link.match_type === 'tryout' ||
        winners.includes('Unjudged');

      let result: 'W' | 'L' | 'D' | null = null;
      if (!isUnjudged) {
        if (link.type === 'DEFEATED') {
          result = isSelfSource ? 'W' : 'L';
        } else if (link.type === 'WON') {
          result = isSelfSource ? 'W' : 'L';
        } else if (link.type === 'LOST') {
          result = isSelfTarget ? 'L' : 'W';
        } else if (winners.includes('Draw')) {
          result = 'D';
        }
      }

      const label = isHub
        ? link.battle_name || otherNode?.name || formatMatchFormat(link.match_format) || 'Multi-Way'
        : otherNode
          ? `vs ${otherNode.name}`
          : link.battle_name || 'Battle';

      battlesByKey.set(battleKey, {
        key: battleKey,
        link,
        battleHubNode: isHub ? otherNode : null,
        label,
        result,
        year: link.year ?? null,
        views: link.view_count ?? null,
      });
    });

    const activeYearsLabel =
      minYear <= maxYear ? (minYear === maxYear ? `${minYear}` : `${minYear}–${maxYear}`) : null;

    const leagues = Array.from(leagueCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([name]) => name);

    const topBattles = Array.from(battlesByKey.values())
      .sort((a, b) => {
        const viewDiff = (b.views ?? -1) - (a.views ?? -1);
        if (viewDiff !== 0) return viewDiff;
        return (b.year ?? 0) - (a.year ?? 0);
      })
      .slice(0, 5);

    return { activeYearsLabel, leagues, teams, topBattles };
  }, [selectedNode, displayData.links, nodeById]);

  // Resolve clickable endpoints for Link cards
  const linkEndpoints = useMemo(() => {
    if (!selectedLink) return { sourceNode: null, targetNode: null };
    const sourceId = typeof selectedLink.source === 'object' ? selectedLink.source.id : selectedLink.source;
    const targetId = typeof selectedLink.target === 'object' ? selectedLink.target.id : selectedLink.target;
    return {
      sourceNode: nodeById.get(sourceId) ?? null,
      targetNode: nodeById.get(targetId) ?? null,
    };
  }, [selectedLink, nodeById]);

  const activeStats = selectedNode ? nodeStats[selectedNode.id] : undefined;
  const teamMemberCount = selectedNode?.group === 'Team' ? (selectedNode.memberIds?.length ?? 0) : 0;
  const teamColor = selectedNode?.group === 'Team' ? getTeamNodeColor(teamMemberCount) : null;

  const hasHeroPortrait = Boolean(
    selectedNode &&
      selectedNode.group === 'Emcee' &&
      selectedNode.avatar_url &&
      failedAvatarId !== selectedNode.id
  );

  const cleanBio = useMemo(
    () => (selectedNode?.bio ? stripMarkdown(selectedNode.bio) : ''),
    [selectedNode]
  );
  const isBioExpanded = Boolean(selectedNode && expandedBioNodeId === selectedNode.id);

  const hasBackContent = Boolean(
    selectedNode &&
      selectedNode.group !== 'Battle' &&
      (cleanBio ||
        nodeProfile.leagues.length > 0 ||
        nodeProfile.teams.length > 0 ||
        teamMembers.length > 0 ||
        nodeProfile.topBattles.length > 0)
  );

  const isFlipped = Boolean(selectedNode && hasBackContent && flippedNodeId === selectedNode.id);
  const isMobileExpandable = Boolean(hasBackContent || hasHeroPortrait);
  const isMobileExpanded = Boolean(
    selectedNode && isMobileExpandable && expandedMobileNodeId === selectedNode.id
  );

  // Build concise, accurate footer flip/expand label reflecting available details
  const backTriggerLabel = useMemo(() => {
    if (!selectedNode || selectedNode.group === 'Battle') return '';
    const labels: string[] = [];
    if (cleanBio) labels.push('Bio');
    if (selectedNode.group === 'Team' && teamMembers.length > 0) labels.push('Members');
    if (nodeProfile.leagues.length > 0 && labels.length < 2) labels.push('Leagues');
    if (nodeProfile.topBattles.length > 0) labels.push('Battles');
    if (labels.length === 0) return hasHeroPortrait ? 'Full Profile' : 'More Details';
    if (labels.length === 1) return labels[0];
    if (labels.length === 2) return `${labels[0]} & ${labels[1]}`;
    return `${labels[0]}, ${labels[1]} & ${labels[2]}`;
  }, [selectedNode, cleanBio, teamMembers.length, nodeProfile.leagues.length, nodeProfile.topBattles.length, hasHeroPortrait]);

  const subtitleParts: string[] = [];
  if (selectedNode?.hometown) subtitleParts.push(selectedNode.hometown);
  if (nodeProfile.activeYearsLabel) subtitleParts.push(nodeProfile.activeYearsLabel);

  const handleCloseNode = () => {
    setSelectedNodeId(null);
    setIsCameraLocked(true);
  };

  const handleTouchStart = (ev: React.TouchEvent) => {
    touchStartYRef.current = ev.touches[0]?.clientY ?? null;
  };

  const handleNodeSheetTouchEnd = (ev: React.TouchEvent) => {
    const startY = touchStartYRef.current;
    touchStartYRef.current = null;
    if (startY === null || !selectedNode) return;
    const endY = ev.changedTouches[0]?.clientY ?? startY;
    const deltaY = endY - startY;

    if (deltaY < -36 && isMobileExpandable && !isMobileExpanded) {
      setExpandedMobileNodeId(selectedNode.id);
    } else if (deltaY > 40) {
      if (isMobileExpanded) {
        setExpandedMobileNodeId(null);
      } else {
        handleCloseNode();
      }
    }
  };

  const handleDismissableTouchEnd = (ev: React.TouchEvent, onDismiss: () => void) => {
    const startY = touchStartYRef.current;
    touchStartYRef.current = null;
    if (startY === null) return;
    const endY = ev.changedTouches[0]?.clientY ?? startY;
    if (endY - startY > 40) {
      onDismiss();
    }
  };

  // Shared long-form sections (used on Desktop Back Face & Mobile Expanded Sheet)
  const renderExtendedDetails = (node: GraphNode) => (
    <div className="flex flex-col gap-3.5">
      {/* Compact 4-line Bio with inline Read more toggle */}
      {cleanBio && (
        <div>
          <span className="block text-[9px] uppercase tracking-wider text-neutral-500 font-semibold mb-1">
            Bio
          </span>
          <p
            className={`text-[11px] leading-relaxed text-neutral-300/90 ${
              isBioExpanded ? '' : 'line-clamp-4'
            }`}
          >
            {cleanBio}
          </p>
          {cleanBio.length > 190 && (
            <button
              type="button"
              onClick={() => setExpandedBioNodeId(isBioExpanded ? null : node.id)}
              className="mt-1 text-[9px] uppercase tracking-wider font-semibold text-neutral-500 hover:text-neutral-200 transition-colors cursor-pointer"
            >
              {isBioExpanded ? 'Show less' : 'Read more'}
            </button>
          )}
        </div>
      )}

      {/* Flat Inline Leagues List */}
      {nodeProfile.leagues.length > 0 && (
        <div className={cleanBio ? 'pt-3 border-t border-neutral-800/70' : ''}>
          <span className="block text-[9px] uppercase tracking-wider text-neutral-500 font-semibold mb-1.5">
            Leagues
          </span>
          <div className="flex flex-wrap gap-x-3 gap-y-1">
            {nodeProfile.leagues.map((leagueName) => (
              <span
                key={leagueName}
                className="inline-flex items-center gap-1.5 text-[11px] text-neutral-300"
              >
                <span
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  style={{ backgroundColor: getLeagueColor(leagueName) }}
                />
                <span className="truncate max-w-44">{leagueName}</span>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Clickable Teams (Emcee cards) */}
      {node.group === 'Emcee' && nodeProfile.teams.length > 0 && (
        <div
          className={
            cleanBio || nodeProfile.leagues.length > 0
              ? 'pt-3 border-t border-neutral-800/70'
              : ''
          }
        >
          <span className="block text-[9px] uppercase tracking-wider text-neutral-500 font-semibold mb-1.5">
            Teams ({nodeProfile.teams.length})
          </span>
          <div className="flex flex-col divide-y divide-neutral-800/50">
            {nodeProfile.teams.map((team) => {
              const mCount = team.memberIds?.length ?? 2;
              const color = getTeamNodeColor(mCount);
              return (
                <button
                  key={team.id}
                  type="button"
                  onClick={() => onSelectNode(team)}
                  className="group/team w-full flex items-center justify-between gap-2 py-2 md:py-1.5 text-left text-xs md:text-[11px] text-neutral-300 hover:text-white transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Users
                      className="w-3 h-3 shrink-0"
                      style={{ color }}
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                    <span className="truncate">{team.name}</span>
                  </span>
                  <ArrowUpRight
                    className="w-3 h-3 text-neutral-600 group-hover/team:text-neutral-300 shrink-0 transition-colors"
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Clickable Members (Team cards) */}
      {node.group === 'Team' && teamMembers.length > 0 && (
        <div
          className={
            cleanBio || nodeProfile.leagues.length > 0
              ? 'pt-3 border-t border-neutral-800/70'
              : ''
          }
        >
          <span className="block text-[9px] uppercase tracking-wider text-neutral-500 font-semibold mb-1.5">
            Members ({teamMembers.length})
          </span>
          <div className="flex flex-wrap gap-x-3 gap-y-2">
            {teamMembers.map((member) => (
              <button
                key={member.id}
                type="button"
                onClick={() => onSelectNode(member)}
                className="text-xs md:text-[11px] text-neutral-300 hover:text-white hover:underline transition-colors cursor-pointer"
              >
                {member.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Clickable Top 5 Battles (Flat Hairline-Divided List) */}
      {nodeProfile.topBattles.length > 0 && (
        <div
          className={
            cleanBio ||
            nodeProfile.leagues.length > 0 ||
            nodeProfile.teams.length > 0 ||
            teamMembers.length > 0
              ? 'pt-3 border-t border-neutral-800/70'
              : ''
          }
        >
          <span className="block text-[9px] uppercase tracking-wider text-neutral-500 font-semibold mb-1">
            Top Battles
          </span>
          <div className="flex flex-col divide-y divide-neutral-800/50">
            {nodeProfile.topBattles.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  if (item.battleHubNode) {
                    onSelectNode(item.battleHubNode);
                  } else {
                    setSelectedLink(item.link);
                    setSelectedNodeId(null);
                  }
                }}
                className="group/row w-full flex items-center justify-between gap-2 py-2 md:py-1.5 text-left transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-3 text-center text-[10px] font-mono font-bold shrink-0 ${
                      item.result === 'W'
                        ? 'text-[#4ade80]'
                        : item.result === 'L'
                          ? 'text-[#f87171]'
                          : 'text-neutral-500'
                    }`}
                  >
                    {item.result ?? '·'}
                  </span>
                  <span className="text-xs md:text-[11px] text-neutral-300 group-hover/row:text-white truncate transition-colors">
                    {item.label}
                  </span>
                </div>

                <div className="flex items-center gap-1.5 shrink-0 font-mono tabular-nums text-[10px]">
                  {item.year && (
                    <span className="text-neutral-600">&apos;{String(item.year).slice(-2)}</span>
                  )}
                  {item.views != null && (
                    <span className="text-neutral-400 group-hover/row:text-neutral-200 transition-colors">
                      {formatViews(item.views)}
                    </span>
                  )}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );

  // Shared Battle Hub body (used on Desktop card & Mobile bottom sheet)
  const renderBattleBody = (battleNode: GraphNode) => (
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

      {battleParticipants.length > 0 &&
        (() => {
          const winsLink = displayData.links.find(
            (l) => l.battle_id === battleNode.id && l.type === 'WON'
          );
          const winnerId = winsLink
            ? typeof winsLink.source === 'object'
              ? winsLink.source.id
              : winsLink.source
            : null;
          return (
            <div className="px-4 py-3 border-t border-neutral-800/70">
              <span className="block text-[9px] uppercase tracking-wider text-neutral-500 mb-2 font-semibold">
                Participants ({battleParticipants.length})
              </span>
              <div className="flex flex-wrap gap-x-3 gap-y-2">
                {battleParticipants.map((p) => {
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
        })()}
    </>
  );

  // Shared Link Details body (used on Desktop card & Mobile bottom sheet)
  const renderLinkBody = (link: GraphLink) => (
    <>
      <div className="px-4 py-3 border-b border-neutral-800/70 flex justify-between items-center text-center gap-1 text-xs">
        {linkEndpoints.sourceNode ? (
          <button
            type="button"
            onClick={() => onSelectNode(linkEndpoints.sourceNode!)}
            className={`font-bold flex-1 truncate hover:underline cursor-pointer ${
              link.type === 'WON' ? 'text-[#4ade80]' : 'text-white'
            }`}
            title={linkEndpoints.sourceNode.name}
          >
            {renderStyledName(linkEndpoints.sourceNode.name)}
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

        {renderConnectionBadge(link.type)}

        {linkEndpoints.targetNode ? (
          <button
            type="button"
            onClick={() => onSelectNode(linkEndpoints.targetNode!)}
            className={`font-bold flex-1 truncate hover:underline cursor-pointer ${
              link.type === 'DEFEATED' || link.type === 'LOST'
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

          {battleParticipants.length > 0 &&
            (() => {
              const winsLink = displayData.links.find(
                (l) => l.battle_id === link.battle_id && l.type === 'WON'
              );
              const winnerId = winsLink
                ? typeof winsLink.source === 'object'
                  ? winsLink.source.id
                  : winsLink.source
                : link.type === 'DEFEATED'
                  ? typeof link.source === 'object'
                    ? link.source.id
                    : link.source
                  : null;

              return (
                <div className="pt-3 border-t border-neutral-800/70">
                  <span className="block text-[9px] uppercase tracking-wider text-neutral-500 mb-2 font-semibold">
                    Participants ({battleParticipants.length})
                  </span>
                  <div className="flex flex-wrap gap-x-3 gap-y-2">
                    {battleParticipants.map((p) => {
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
            })()}
        </div>
      )}
    </>
  );

  return (
    <>
      {/* ==================== DESKTOP NODE DETAILS (md+) ==================== */}
      {selectedNode && !selectedLink && (
        <div className="hidden md:block pulso-flip-scene absolute top-24 left-6 z-[60] w-[292px] pointer-events-none">
          {selectedNode.group === 'Battle' ? (
            <div className="pointer-events-auto max-h-[calc(100dvh-10.5rem)] overflow-y-auto overscroll-contain custom-scrollbar bg-[#0d0d0d]/95 backdrop-blur-md border border-neutral-800 text-neutral-200 shadow-2xl rounded-none">
              <div className="flex items-start justify-between gap-2 px-4 pt-4 pb-3 border-b border-neutral-800/70">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-none bg-neutral-900 border border-neutral-800/80 flex items-center justify-center shrink-0 text-[#eab308]">
                    <Swords className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-bold text-sm leading-snug text-white break-words">
                      {renderStyledName(selectedNode.name)}
                    </h3>
                    <span className="block mt-0.5 text-[9px] uppercase tracking-widest text-[#eab308] font-semibold">
                      {selectedNode.match_format === '3way'
                        ? '3-Way Battle'
                        : selectedNode.match_format === 'royal_rumble'
                          ? 'Royal Rumble'
                          : 'Battle'}
                    </span>
                  </div>
                </div>
                <CardActions
                  isCameraLocked={isCameraLocked}
                  onToggleLock={() => setIsCameraLocked(!isCameraLocked)}
                  onClose={handleCloseNode}
                />
              </div>
              {renderBattleBody(selectedNode)}
            </div>
          ) : (
            /* 2-Sided 3D Flip Card for Emcees & Teams */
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
                  <div className="relative w-full h-52 bg-neutral-950 overflow-hidden select-none">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      key={selectedNode.id}
                      src={selectedNode.avatar_url!}
                      alt={selectedNode.name}
                      onError={() => setFailedAvatarId(selectedNode.id)}
                      className="w-full h-full object-cover object-[50%_20%]"
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black/65 via-black/20 to-transparent pointer-events-none"
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#0d0d0d] via-[#0d0d0d]/85 via-35% to-transparent pointer-events-none"
                    />
                    <div className="absolute top-3 left-4 right-3 flex items-center justify-between gap-2">
                      <span className="text-[9px] uppercase tracking-widest font-semibold text-white/80 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
                        {selectedNode.group}
                      </span>
                      <CardActions
                        isCameraLocked={isCameraLocked}
                        onToggleLock={() => setIsCameraLocked(!isCameraLocked)}
                        onClose={handleCloseNode}
                        overImage
                      />
                    </div>
                    <div className="absolute bottom-0 inset-x-0 px-4 pb-2">
                      <h3 className="font-bold text-lg leading-tight tracking-tight text-white break-words">
                        {renderStyledName(selectedNode.name)}
                      </h3>
                      {subtitleParts.length > 0 && (
                        <div className="mt-0.5 flex items-center gap-1 text-[11px] text-neutral-400">
                          {selectedNode.hometown && (
                            <MapPin className="w-3 h-3 text-neutral-500 shrink-0" strokeWidth={2} aria-hidden="true" />
                          )}
                          <span className="truncate">{subtitleParts.join(' · ')}</span>
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-2 px-4 pt-4 pb-3 border-b border-neutral-800/70">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="w-10 h-10 rounded-none bg-neutral-900 border border-neutral-800/80 flex items-center justify-center text-sm font-bold shrink-0"
                        style={{ color: teamColor ?? '#a3a3a3' }}
                      >
                        {selectedNode.group === 'Team' ? (
                          <Users className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                        ) : (
                          selectedNode.name.charAt(0).toUpperCase()
                        )}
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-bold text-[15px] leading-snug text-white break-words">
                          {renderStyledName(selectedNode.name)}
                        </h3>
                        <div className="mt-0.5 flex items-center gap-1.5 text-[9px] uppercase tracking-widest font-semibold">
                          <span style={{ color: teamColor ?? '#737373' }}>
                            {selectedNode.group === 'Team'
                              ? `Team · ${getTeamTierLabel(teamMemberCount)}`
                              : selectedNode.group}
                          </span>
                          {!selectedNode.hometown && nodeProfile.activeYearsLabel && (
                            <span className="text-neutral-500 font-mono tracking-normal">
                              &middot; {nodeProfile.activeYearsLabel}
                            </span>
                          )}
                        </div>
                        {selectedNode.hometown && (
                          <div className="mt-1 flex items-center gap-1 text-[11px] text-neutral-400">
                            <MapPin className="w-3 h-3 text-neutral-500 shrink-0" strokeWidth={2} aria-hidden="true" />
                            <span className="truncate">{subtitleParts.join(' · ')}</span>
                          </div>
                        )}
                      </div>
                    </div>
                    <CardActions
                      isCameraLocked={isCameraLocked}
                      onToggleLock={() => setIsCameraLocked(!isCameraLocked)}
                      onClose={handleCloseNode}
                    />
                  </div>
                )}

                {(selectedNode.total_views != null || selectedNode.battleCount != null) && (
                  <div className="px-4 py-3 grid grid-cols-2 gap-3">
                    {selectedNode.total_views != null && (
                      <div>
                        <span className="block text-[9px] uppercase tracking-wider text-neutral-500">
                          Total Views
                        </span>
                        <span
                          className="block mt-0.5 text-sm font-semibold font-mono tabular-nums text-neutral-100"
                          title={selectedNode.total_views.toLocaleString()}
                        >
                          {formatViews(selectedNode.total_views)}
                        </span>
                      </div>
                    )}
                    {selectedNode.battleCount != null && selectedNode.group !== 'Event' && (
                      <div>
                        <span className="block text-[9px] uppercase tracking-wider text-neutral-500">
                          Total Battles
                        </span>
                        <span className="block mt-0.5 text-sm font-semibold font-mono tabular-nums text-neutral-100">
                          {selectedNode.battleCount.toLocaleString()}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {activeStats && (
                  <div className="border-t border-neutral-800/70 px-4 pt-3 pb-3.5">
                    <div className="grid grid-cols-4 text-center">
                      <div>
                        <span className="block text-[#4ade80] text-xs font-bold font-mono tabular-nums">
                          {activeStats.wins}
                        </span>
                        <span className="text-[9px] text-neutral-500 uppercase tracking-wider">Wins</span>
                      </div>
                      <div>
                        <span className="block text-[#f87171] text-xs font-bold font-mono tabular-nums">
                          {activeStats.losses}
                        </span>
                        <span className="text-[9px] text-neutral-500 uppercase tracking-wider">Losses</span>
                      </div>
                      <div>
                        <span className="block text-neutral-400 text-xs font-bold font-mono tabular-nums">
                          {activeStats.draws}
                        </span>
                        <span className="text-[9px] text-neutral-500 uppercase tracking-wider">Draws</span>
                      </div>
                      <div>
                        <span className="block text-neutral-100 text-xs font-bold font-mono tabular-nums">
                          {((activeStats.winRate || 0) * 100).toFixed(0)}%
                        </span>
                        <span className="text-[9px] text-neutral-500 uppercase tracking-wider">Win Rate</span>
                      </div>
                    </div>
                    {activeStats.total > 0 && (
                      <div className="mt-2.5 flex h-[2px] w-full bg-neutral-900 overflow-hidden" aria-hidden="true">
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

                {hasBackContent && (
                  <button
                    type="button"
                    onClick={() => setFlippedNodeId(selectedNode.id)}
                    className="group/flip w-full border-t border-neutral-800/70 px-4 py-2.5 flex items-center justify-between text-[10px] uppercase tracking-wider font-semibold text-neutral-400 hover:text-white hover:bg-neutral-900/50 transition-colors cursor-pointer focus-visible:outline focus-visible:outline-1 focus-visible:outline-neutral-500"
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
                      onClick={() => setFlippedNodeId(null)}
                      className="group/back flex items-center gap-1.5 min-w-0 text-left text-xs font-semibold text-neutral-300 hover:text-white transition-colors cursor-pointer focus-visible:outline focus-visible:outline-1 focus-visible:outline-neutral-500"
                    >
                      <ArrowLeft
                        className="w-3.5 h-3.5 text-neutral-500 group-hover/back:text-white group-hover/back:-translate-x-0.5 transition-all shrink-0"
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                      <span className="truncate">{selectedNode.name}</span>
                    </button>

                    <CardActions
                      isCameraLocked={isCameraLocked}
                      onToggleLock={() => setIsCameraLocked(!isCameraLocked)}
                      onClose={handleCloseNode}
                    />
                  </div>

                  <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain custom-scrollbar px-4 pt-3.5 pb-4">
                    {renderExtendedDetails(selectedNode)}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ==================== MOBILE NODE BOTTOM SHEET (< md) ==================== */}
      {selectedNode && !selectedLink && (
        <div
          onWheel={(ev) => ev.stopPropagation()}
          className="md:hidden fixed inset-x-0 bottom-0 z-[65] pointer-events-auto bg-[#0d0d0d] border-t border-neutral-800 text-neutral-200 shadow-2xl rounded-none flex flex-col max-h-[78dvh]"
        >
          {selectedNode.group === 'Battle' ? (
            <>
              <div
                onTouchStart={handleTouchStart}
                onTouchEnd={(ev) => handleDismissableTouchEnd(ev, handleCloseNode)}
                className="shrink-0 border-b border-neutral-800/70"
              >
                <div className="flex justify-center pt-2 pb-1" aria-hidden="true">
                  <div className="w-8 h-0.5 bg-neutral-700" />
                </div>
                <div className="flex items-start justify-between gap-2 px-4 pt-1 pb-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-none bg-neutral-900 border border-neutral-800/80 flex items-center justify-center shrink-0 text-[#eab308]">
                      <Swords className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-bold text-sm leading-snug text-white break-words">
                        {renderStyledName(selectedNode.name)}
                      </h3>
                      <span className="block mt-0.5 text-[9px] uppercase tracking-widest text-[#eab308] font-semibold">
                        {selectedNode.match_format === '3way'
                          ? '3-Way Battle'
                          : selectedNode.match_format === 'royal_rumble'
                            ? 'Royal Rumble'
                            : 'Battle'}
                      </span>
                    </div>
                  </div>
                  <CardActions
                    isCameraLocked={isCameraLocked}
                    onToggleLock={() => setIsCameraLocked(!isCameraLocked)}
                    onClose={handleCloseNode}
                  />
                </div>
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain custom-scrollbar pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                {renderBattleBody(selectedNode)}
              </div>
            </>
          ) : isMobileExpanded ? (
            /* Stage 2: Expanded Sheet (Full-Bleed Portrait Hero + Scrollable Stats & Details) */
            <>
              {hasHeroPortrait ? (
                <div
                  onTouchStart={handleTouchStart}
                  onTouchEnd={handleNodeSheetTouchEnd}
                  className="relative w-full h-48 bg-neutral-950 overflow-hidden select-none shrink-0"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    key={selectedNode.id}
                    src={selectedNode.avatar_url!}
                    alt={selectedNode.name}
                    onError={() => setFailedAvatarId(selectedNode.id)}
                    className="w-full h-full object-cover object-[50%_20%]"
                  />
                  <div
                    aria-hidden="true"
                    className="absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black/70 via-black/25 to-transparent pointer-events-none"
                  />
                  <div
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#0d0d0d] via-[#0d0d0d]/85 via-35% to-transparent pointer-events-none"
                  />
                  <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setExpandedMobileNodeId(null)}
                      aria-label="Collapse profile sheet"
                      className="inline-flex items-center gap-1 p-1 text-[10px] uppercase tracking-wider font-semibold text-white/80 hover:text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)] cursor-pointer"
                    >
                      <ChevronDown className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
                      <span>Collapse</span>
                    </button>
                    <CardActions
                      isCameraLocked={isCameraLocked}
                      onToggleLock={() => setIsCameraLocked(!isCameraLocked)}
                      onClose={handleCloseNode}
                      overImage
                    />
                  </div>
                  <div className="absolute bottom-0 inset-x-0 px-4 pb-2">
                    <h3 className="font-bold text-lg leading-tight tracking-tight text-white break-words">
                      {renderStyledName(selectedNode.name)}
                    </h3>
                    {subtitleParts.length > 0 && (
                      <div className="mt-0.5 flex items-center gap-1 text-[11px] text-neutral-400">
                        {selectedNode.hometown && (
                          <MapPin className="w-3 h-3 text-neutral-500 shrink-0" strokeWidth={2} aria-hidden="true" />
                        )}
                        <span className="truncate">{subtitleParts.join(' · ')}</span>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div
                  onTouchStart={handleTouchStart}
                  onTouchEnd={handleNodeSheetTouchEnd}
                  className="shrink-0 border-b border-neutral-800/70"
                >
                  <div className="flex justify-center pt-2 pb-1" aria-hidden="true">
                    <div className="w-8 h-0.5 bg-neutral-700" />
                  </div>
                  <div className="flex items-center justify-between gap-2 px-4 pt-1 pb-3">
                    <button
                      type="button"
                      onClick={() => setExpandedMobileNodeId(null)}
                      className="flex items-center gap-1.5 min-w-0 text-left text-sm font-bold text-white cursor-pointer"
                    >
                      <ChevronDown className="w-4 h-4 text-neutral-400 shrink-0" strokeWidth={2} aria-hidden="true" />
                      <span className="truncate">{selectedNode.name}</span>
                    </button>
                    <CardActions
                      isCameraLocked={isCameraLocked}
                      onToggleLock={() => setIsCameraLocked(!isCameraLocked)}
                      onClose={handleCloseNode}
                    />
                  </div>
                </div>
              )}

              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain custom-scrollbar pb-[max(1.25rem,env(safe-area-inset-bottom))]">
                {(selectedNode.total_views != null || selectedNode.battleCount != null) && (
                  <div className="px-4 py-3 grid grid-cols-2 gap-3">
                    {selectedNode.total_views != null && (
                      <div>
                        <span className="block text-[9px] uppercase tracking-wider text-neutral-500">
                          Total Views
                        </span>
                        <span className="block mt-0.5 text-sm font-semibold font-mono tabular-nums text-neutral-100">
                          {formatViews(selectedNode.total_views)}
                        </span>
                      </div>
                    )}
                    {selectedNode.battleCount != null && selectedNode.group !== 'Event' && (
                      <div>
                        <span className="block text-[9px] uppercase tracking-wider text-neutral-500">
                          Total Battles
                        </span>
                        <span className="block mt-0.5 text-sm font-semibold font-mono tabular-nums text-neutral-100">
                          {selectedNode.battleCount.toLocaleString()}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {activeStats && (
                  <div className="border-t border-neutral-800/70 px-4 pt-3 pb-3.5">
                    <div className="grid grid-cols-4 text-center">
                      <div>
                        <span className="block text-[#4ade80] text-xs font-bold font-mono tabular-nums">
                          {activeStats.wins}
                        </span>
                        <span className="text-[9px] text-neutral-500 uppercase tracking-wider">Wins</span>
                      </div>
                      <div>
                        <span className="block text-[#f87171] text-xs font-bold font-mono tabular-nums">
                          {activeStats.losses}
                        </span>
                        <span className="text-[9px] text-neutral-500 uppercase tracking-wider">Losses</span>
                      </div>
                      <div>
                        <span className="block text-neutral-400 text-xs font-bold font-mono tabular-nums">
                          {activeStats.draws}
                        </span>
                        <span className="text-[9px] text-neutral-500 uppercase tracking-wider">Draws</span>
                      </div>
                      <div>
                        <span className="block text-neutral-100 text-xs font-bold font-mono tabular-nums">
                          {((activeStats.winRate || 0) * 100).toFixed(0)}%
                        </span>
                        <span className="text-[9px] text-neutral-500 uppercase tracking-wider">Win Rate</span>
                      </div>
                    </div>
                    {activeStats.total > 0 && (
                      <div className="mt-2.5 flex h-[2px] w-full bg-neutral-900 overflow-hidden" aria-hidden="true">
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

                {hasBackContent && (
                  <div className="border-t border-neutral-800/70 px-4 pt-3.5">
                    {renderExtendedDetails(selectedNode)}
                  </div>
                )}
              </div>
            </>
          ) : (
            /* Stage 1: Compact Peek Bottom Sheet (~155px tall — leaves top ~70% 3D canvas open!) */
            <div
              onTouchStart={handleTouchStart}
              onTouchEnd={handleNodeSheetTouchEnd}
              className="pb-[env(safe-area-inset-bottom)]"
            >
              <div className="flex justify-center pt-2 pb-1" aria-hidden="true">
                <div className="w-8 h-0.5 bg-neutral-700" />
              </div>

              <div className="px-4 pt-1 pb-2.5 flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-3 min-w-0">
                  {hasHeroPortrait ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      key={selectedNode.id}
                      src={selectedNode.avatar_url!}
                      alt={selectedNode.name}
                      onError={() => setFailedAvatarId(selectedNode.id)}
                      className="w-12 h-12 rounded-none object-cover object-[50%_20%] border border-neutral-800 shrink-0"
                    />
                  ) : (
                    <div
                      className="w-11 h-11 rounded-none bg-neutral-900 border border-neutral-800/80 flex items-center justify-center text-sm font-bold shrink-0"
                      style={{ color: teamColor ?? '#a3a3a3' }}
                    >
                      {selectedNode.group === 'Team' ? (
                        <Users className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                      ) : (
                        selectedNode.name.charAt(0).toUpperCase()
                      )}
                    </div>
                  )}

                  <div className="min-w-0">
                    <h3 className="font-bold text-[15px] leading-tight text-white truncate">
                      {renderStyledName(selectedNode.name)}
                    </h3>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-neutral-400 truncate">
                      <span
                        className="uppercase tracking-wider font-semibold text-[9px] shrink-0"
                        style={{ color: teamColor ?? '#737373' }}
                      >
                        {selectedNode.group === 'Team'
                          ? `Team · ${getTeamTierLabel(teamMemberCount)}`
                          : selectedNode.group}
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
                  onToggleLock={() => setIsCameraLocked(!isCameraLocked)}
                  onClose={handleCloseNode}
                />
              </div>

              {/* Compact Scannable Inline Metrics + 2px W/D/L Bar */}
              <div className="px-4 pb-3">
                <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-neutral-400">
                  <div className="flex items-center gap-2.5">
                    {selectedNode.total_views != null && (
                      <span>
                        <strong className="text-neutral-100 font-semibold">
                          {formatViews(selectedNode.total_views)}
                        </strong>{' '}
                        <span className="text-[9px] uppercase text-neutral-500 font-sans">views</span>
                      </span>
                    )}
                    {selectedNode.battleCount != null && selectedNode.group !== 'Event' && (
                      <span>
                        <strong className="text-neutral-100 font-semibold">
                          {selectedNode.battleCount.toLocaleString()}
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

                {activeStats && activeStats.total > 0 && (
                  <div className="mt-2 flex h-[2px] w-full bg-neutral-900 overflow-hidden" aria-hidden="true">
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

              {isMobileExpandable && (
                <button
                  type="button"
                  onClick={() => setExpandedMobileNodeId(selectedNode.id)}
                  className="w-full border-t border-neutral-800/70 px-4 py-2.5 flex items-center justify-between text-[10px] uppercase tracking-wider font-semibold text-neutral-400 active:bg-neutral-900 hover:text-white transition-colors cursor-pointer"
                >
                  <span>{backTriggerLabel}</span>
                  <ChevronUp className="w-3.5 h-3.5 text-neutral-500" strokeWidth={2} aria-hidden="true" />
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* ==================== DESKTOP LINK DETAILS (md+) ==================== */}
      {selectedLink && (
        <div className="hidden md:block absolute top-24 left-6 z-[60] w-[292px] max-h-[calc(100dvh-10.5rem)] overflow-y-auto overscroll-contain custom-scrollbar bg-[#0d0d0d]/95 backdrop-blur-md border border-neutral-800 text-neutral-200 shadow-2xl pointer-events-auto rounded-none">
          <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-neutral-800/70">
            <span className="text-[10px] uppercase tracking-wider text-neutral-400 font-semibold">
              Connection Details
            </span>
            <button
              type="button"
              onClick={() => setSelectedLink(null)}
              className="p-1 text-neutral-500 hover:text-white transition-colors cursor-pointer focus-visible:outline focus-visible:outline-1 focus-visible:outline-neutral-500"
              aria-label="Close connection details"
            >
              <X className="w-3.5 h-3.5" strokeWidth={1.9} aria-hidden="true" />
            </button>
          </div>
          {renderLinkBody(selectedLink)}
        </div>
      )}

      {/* ==================== MOBILE LINK BOTTOM SHEET (< md) ==================== */}
      {selectedLink && (
        <div
          onWheel={(ev) => ev.stopPropagation()}
          className="md:hidden fixed inset-x-0 bottom-0 z-[65] pointer-events-auto bg-[#0d0d0d] border-t border-neutral-800 text-neutral-200 shadow-2xl rounded-none flex flex-col max-h-[65dvh]"
        >
          <div
            onTouchStart={handleTouchStart}
            onTouchEnd={(ev) => handleDismissableTouchEnd(ev, () => setSelectedLink(null))}
            className="shrink-0 border-b border-neutral-800/70"
          >
            <div className="flex justify-center pt-2 pb-1" aria-hidden="true">
              <div className="w-8 h-0.5 bg-neutral-700" />
            </div>
            <div className="flex items-center justify-between gap-2 px-4 pt-1 pb-2.5">
              <span className="text-[10px] uppercase tracking-wider text-neutral-400 font-semibold">
                Connection Details
              </span>
              <button
                type="button"
                onClick={() => setSelectedLink(null)}
                className="p-1.5 text-neutral-400 hover:text-white transition-colors cursor-pointer"
                aria-label="Close connection details"
              >
                <X className="w-4 h-4" strokeWidth={1.9} aria-hidden="true" />
              </button>
            </div>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain custom-scrollbar pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            {renderLinkBody(selectedLink)}
          </div>
        </div>
      )}
    </>
  );
}
