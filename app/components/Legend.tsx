import React from 'react';
import { getLeagueColor } from '../utils/leagues';
import { TEAM_NODE_COLORS } from '../utils/geometries';
import { LeagueOption } from '../hooks/useGraphData';

interface LegendProps {
  selectedFormats: string[];
  selectedLeagues: string[] | null;
  availableLeagues: LeagueOption[];
  colorMode: 'group' | 'winRate' | 'views' | 'battles';
  linkColorMode: 'relation' | 'battle_type' | 'format' | 'league';
}

export function Legend({
  selectedFormats,
  selectedLeagues,
  availableLeagues,
  colorMode,
  linkColorMode,
}: LegendProps) {
  const legendLeagues =
    selectedLeagues === null
      ? availableLeagues
      : availableLeagues.filter((l) => selectedLeagues.includes(l.name));
  return (
    <div className="absolute bottom-6 left-6 z-[55] pointer-events-none hidden md:flex flex-col gap-3 bg-transparent p-1 opacity-60">
      <span className="text-[9px] uppercase tracking-wider text-neutral-500 font-semibold pb-1">Legend</span>

      {colorMode === 'winRate' && (
        <div className="flex flex-col gap-1.5">
          <span className="text-[9px] uppercase tracking-wider text-neutral-500 font-semibold">Win Rate</span>
          <div className="w-full h-1 bg-gradient-to-r from-[#f87171] via-[#facc15] to-[#4ade80] rounded-none"></div>
          <div className="flex justify-between text-[9px] text-neutral-600">
            <span>Low</span><span>Avg</span><span>High</span>
          </div>
        </div>
      )}

      {colorMode === 'views' && (
        <div className="flex flex-col gap-1.5">
          <span className="text-[9px] uppercase tracking-wider text-neutral-500 font-semibold">Total Views</span>
          <div className="w-full h-1 bg-gradient-to-r from-[#38bdf8] via-[#eab308] to-[#f43f5e] rounded-none"></div>
          <div className="flex justify-between text-[9px] text-neutral-600">
            <span>Low</span><span>High</span>
          </div>
        </div>
      )}

      {colorMode === 'battles' && (
        <div className="flex flex-col gap-1.5">
          <span className="text-[9px] uppercase tracking-wider text-neutral-500 font-semibold">Total Battles</span>
          <div className="w-full h-1 bg-gradient-to-r from-[#38bdf8] via-[#eab308] to-[#f43f5e] rounded-none"></div>
          <div className="flex justify-between text-[9px] text-neutral-600">
            <span>1</span><span>40+</span>
          </div>
        </div>
      )}

      <div className="flex flex-col gap-1.5 mt-1">
        <div className="flex items-center gap-2 text-[10px] text-neutral-400">
          <div className="w-2 h-2 rounded-full border border-neutral-700"></div> Individual Emcee
        </div>
        {selectedFormats.some(f => f === '2v2' || f === 'handicap') && (
          <div className="flex items-center gap-2 text-[10px] text-neutral-400">
            <svg viewBox="0 0 14 9" className="w-3.5 h-2.5 shrink-0" aria-hidden="true">
              <circle cx="4.5" cy="4.5" r="3.5" fill={TEAM_NODE_COLORS.duo} />
              <circle cx="9.5" cy="4.5" r="3.5" fill={TEAM_NODE_COLORS.duo} />
            </svg>
            <span>Team (Duo)</span>
          </div>
        )}
        {selectedFormats.some(f => f === '3v3' || f === 'handicap') && (
          <div className="flex items-center gap-2 text-[10px] text-neutral-400">
            <svg viewBox="0 0 14 13" className="w-3.5 h-3 shrink-0" aria-hidden="true">
              <circle cx="7" cy="4.6" r="3.2" fill={TEAM_NODE_COLORS.trio} />
              <circle cx="4.75" cy="8.5" r="3.2" fill={TEAM_NODE_COLORS.trio} />
              <circle cx="9.25" cy="8.5" r="3.2" fill={TEAM_NODE_COLORS.trio} />
            </svg>
            <span>Team (Trio)</span>
          </div>
        )}
        {selectedFormats.some(f => f === '5v5' || f === 'handicap') && (
          <div className="flex items-center gap-2 text-[10px] text-neutral-400">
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
          <div className="flex items-center gap-2 text-[10px] text-neutral-400">
            <div className="w-2.5 h-2.5 bg-[#eab308] border border-[#eab308]/20 rounded-none rotate-45 shrink-0"></div> Royal Rumble / 3-Way Battle
          </div>
        )}

        <div className="h-px w-full my-1"></div>

        {linkColorMode === 'relation' && (
          <>
            <div className="flex items-center gap-2 text-[10px] text-neutral-400">
              <div className="w-3 h-0.5 bg-[#0ea5e9]"></div> Member Of Team
            </div>
            <div className="flex items-center gap-2 text-[10px] text-neutral-400">
              <div className="w-3 h-0.5 bg-[#4ade80]"></div> Won Battle (Selected)
            </div>
            <div className="flex items-center gap-2 text-[10px] text-neutral-400">
              <div className="w-3 h-0.5 bg-[#f87171]"></div> Lost Battle (Selected)
            </div>
            <div className="flex items-center gap-2 text-[10px] text-neutral-400">
              <div className="w-3 h-0.5 bg-[#eab308]"></div> Tournament / Judged
            </div>
            <div className="flex items-center gap-2 text-[10px] text-neutral-400">
              <div className="w-3 h-0.5 bg-[#ec4899]"></div> Promo
            </div>
          </>
        )}

        {linkColorMode === 'battle_type' && (
          <>
            <div className="flex items-center gap-2 text-[10px] text-neutral-400">
              <div className="w-3 h-0.5 bg-[#eab308]"></div> Tournament / Judged
            </div>
            <div className="flex items-center gap-2 text-[10px] text-neutral-400">
              <div className="w-3 h-0.5 bg-[#ec4899]"></div> Promo
            </div>
            <div className="flex items-center gap-2 text-[10px] text-neutral-400">
              <div className="w-3 h-0.5 bg-[#3b82f6]"></div> Tryout
            </div>
          </>
        )}

        {linkColorMode === 'format' && (
          <>
            <div className="flex items-center gap-2 text-[10px] text-neutral-400">
              <div className="w-3 h-0.5 bg-[#6b7280]"></div> 1v1
            </div>
            {selectedFormats.includes('2v2') && (
              <div className="flex items-center gap-2 text-[10px] text-neutral-400">
                <div className="w-3 h-0.5 bg-[#a855f7]"></div> 2v2
              </div>
            )}
            {selectedFormats.includes('3way') && (
              <div className="flex items-center gap-2 text-[10px] text-neutral-400">
                <div className="w-3 h-0.5 bg-[#ec4899]"></div> 3-Way
              </div>
            )}
            {selectedFormats.includes('royal_rumble') && (
              <div className="flex items-center gap-2 text-[10px] text-neutral-400">
                <div className="w-3 h-0.5 bg-[#eab308]"></div> Royal Rumble
              </div>
            )}
            {(selectedFormats.includes('3v3') || selectedFormats.includes('5v5')) && (
              <div className="flex items-center gap-2 text-[10px] text-neutral-400">
                <div className="w-3 h-0.5 bg-[#3b82f6]"></div> 3v3 / 5v5
              </div>
            )}
            {selectedFormats.includes('handicap') && (
              <div className="flex items-center gap-2 text-[10px] text-neutral-400">
                <div className="w-3 h-0.5 bg-[#10b981]"></div> Handicap
              </div>
            )}
          </>
        )}

        {linkColorMode === 'league' && (
          <>
            {legendLeagues.map((league) => (
              <div key={league.name} className="flex items-center gap-2 text-[10px] text-neutral-400">
                <div
                  className="w-3 h-0.5 shrink-0"
                  style={{ backgroundColor: getLeagueColor(league.name) }}
                ></div>
                <span className="truncate max-w-[170px]">{league.name}</span>
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  );
}
