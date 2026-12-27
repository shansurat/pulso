'use client';

import React from 'react';
import { ArrowUpRight, Users } from 'lucide-react';
import { formatViews } from '../../utils/helpers';
import { getTeamNodeColor } from '../../utils/graphPalette';
import { getLeagueColor } from '../../utils/leagues';
import type { GraphLink, GraphNode } from '../../types/graph';
import type { NodeProfileData } from './useNodeProfile';

interface ExtendedDetailsProps {
  node: GraphNode;
  cleanBio: string;
  isBioExpanded: boolean;
  onToggleBio: () => void;
  nodeProfile: NodeProfileData;
  teamMembers: GraphNode[];
  onSelectNode: (node: GraphNode) => void;
  onSelectLink: (link: GraphLink) => void;
}

export function ExtendedDetails({
  node,
  cleanBio,
  isBioExpanded,
  onToggleBio,
  nodeProfile,
  teamMembers,
  onSelectNode,
  onSelectLink,
}: ExtendedDetailsProps) {
  return (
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
              onClick={onToggleBio}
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
                    onSelectLink(item.link);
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
}
