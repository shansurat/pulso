import { useMemo } from 'react';
import { UNASSIGNED_LEAGUE } from '../utils/leagues';
import { formatMatchFormat } from '../utils/helpers';
import {
  GraphData,
  GraphLink,
  GraphNode,
  LeagueOption,
  NodeStats,
} from '../types/graph';
import {
  buildNodeMap,
  collectNodeNeighborhood,
  getEndpointId,
} from '../utils/graph';
import { computeEquilibriumPositions } from '../utils/graphPhysics';

export type { GraphData, GraphLink, GraphNode, LeagueOption, NodeStats };

export interface UseGraphDataProps {
  graphData: GraphData;
  selectedLeagues: string[] | null;
  selectedFormats: string[];
  selectedYear: string;
  selectedMatchType: string;
  officialOnly: boolean;
  searchQuery: string;
  sortBy?: 'name' | 'winRate' | 'views' | 'wins' | 'losses';
  selectedNodeId: string | null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  selectedLink: any | null;
}

const HUB_FORMATS = new Set(['royal_rumble', '3way']);
const DEFAULT_GENERIC_HUB_NAMES = new Set(['Royal Rumble', '3-Way Battle', '3way', 'royal_rumble']);

export function useGraphData({
  graphData,
  selectedLeagues,
  selectedFormats,
  selectedYear,
  selectedMatchType,
  officialOnly,
  searchQuery,
  sortBy = 'name',
  selectedNodeId,
  selectedLink,
}: UseGraphDataProps) {
  const availableLeagues = useMemo<LeagueOption[]>(() => {
    const counts = new Map<string, Set<string>>();
    graphData.links.forEach((link, idx) => {
      if (link.type === 'MEMBER_OF') return;
      const battleKey = link.battle_id || `link_${idx}`;
      const leagues = Array.isArray(link.leagues) && link.leagues.length > 0
        ? link.leagues
        : [UNASSIGNED_LEAGUE];
      leagues.forEach((league) => {
        if (!counts.has(league)) counts.set(league, new Set());
        counts.get(league)!.add(battleKey);
      });
    });

    return Array.from(counts.entries())
      .map(([name, set]) => ({ name, count: set.size }))
      .sort((a, b) => {
        if (a.name === UNASSIGNED_LEAGUE) return 1;
        if (b.name === UNASSIGNED_LEAGUE) return -1;
        if (b.count !== a.count) return b.count - a.count;
        return a.name.localeCompare(b.name);
      });
  }, [graphData]);

  const availableYears = useMemo(() => {
    const years = new Set<number>();
    graphData.links.forEach(link => { if (link.year != null) years.add(link.year); });
    return Array.from(years).sort((a, b) => b - a);
  }, [graphData]);

  const availableMatchTypes = useMemo(() => {
    const types = new Set<string>();
    graphData.links.forEach(link => {
      if (link.match_type && ['regular', 'promo', 'tryout'].includes(link.match_type)) types.add(link.match_type);
    });
    return Array.from(types).sort();
  }, [graphData]);

  const displayData = useMemo(() => {
    const rawNodeById = buildNodeMap(graphData.nodes);
    const selectedYearNum = selectedYear === 'All' ? null : parseInt(selectedYear, 10);
    const selectedLeaguesSet = selectedLeagues !== null ? new Set(selectedLeagues) : null;
    const selectedFormatsSet = new Set(selectedFormats);

    // 1. Filter links based on selected filters (League, Year, Match Type, and Match Format list)
    const initialLinks = graphData.links.filter(link => {
      if (link.type === 'MEMBER_OF') return true;

      if (officialOnly) {
        const winners = link.winner || [];
        const isUnjudged = winners.includes('Unjudged');
        const hasResult = winners.length > 0;
        if (isUnjudged || !hasResult) return false;
      }

      if (selectedLeaguesSet !== null) {
        const linkLeagues = Array.isArray(link.leagues) && link.leagues.length > 0
          ? link.leagues
          : [UNASSIGNED_LEAGUE];
        if (!linkLeagues.some(l => selectedLeaguesSet.has(l))) return false;
      }

      if (selectedYearNum !== null && link.year !== selectedYearNum) return false;

      if (selectedMatchType !== 'All' && link.match_type !== selectedMatchType) return false;

      const format = link.match_format || '1v1';
      return selectedFormatsSet.has(format);
    });

    // 2. Scan links to find royal rumbles / 3-way matches and group them
    const battleHubs: Record<string, {
      id: string;
      name: string;
      event_name: string;
      year: number;
      winnerId: string | null;
      participants: Set<string>;
      view_count: number | null;
      match_type: string;
      match_format: string;
      winner: string[] | null;
      leagues: string[];
    }> = {};

    for (let i = 0; i < initialLinks.length; i++) {
      const link = initialLinks[i];
      if (link.type === 'MEMBER_OF') continue;
      if (HUB_FORMATS.has(link.match_format || '')) {
        const battleId = link.battle_id;
        if (!battleId) continue;

        if (!battleHubs[battleId]) {
          const defaultName = link.match_format === '3way' ? '3-Way Battle' : 'Royal Rumble';
          battleHubs[battleId] = {
            id: battleId,
            name: link.battle_name || defaultName,
            event_name: link.event_name || '',
            year: link.year || 0,
            winnerId: null,
            participants: new Set<string>(),
            view_count: link.view_count || null,
            match_type: link.match_type || 'other',
            match_format: link.match_format || 'royal_rumble',
            winner: link.winner || null,
            leagues: Array.isArray(link.leagues) ? link.leagues : [],
          };
        }

        const sId = getEndpointId(link.source);
        const tId = getEndpointId(link.target);

        battleHubs[battleId].participants.add(sId);
        battleHubs[battleId].participants.add(tId);

        if (link.type === 'DEFEATED') {
          battleHubs[battleId].winnerId = sId;
        }
      }
    }

    const getBattleName = (hub: typeof battleHubs[string]) => {
      const hasSpecificName = hub.name && !DEFAULT_GENERIC_HUB_NAMES.has(hub.name);
      if (hasSpecificName) return hub.name;

      const names = Array.from(hub.participants).map(pId => rawNodeById.get(pId)?.name ?? pId);

      if (hub.winnerId) {
        const winnerName = rawNodeById.get(hub.winnerId)?.name ?? hub.winnerId;
        const otherNames = names.filter(n => n !== winnerName);
        return [winnerName, ...otherNames].join(' vs ');
      }

      return names.sort().join(' vs ');
    };

    // 3. Separate standard links from hub links, and generate redirected links
    const nonRumbleLinks = initialLinks.filter(
      link => !HUB_FORMATS.has(link.match_format || '') || link.type === 'MEMBER_OF'
    );
    const rumbleRedirectedLinks: GraphLink[] = [];
    const resolvedHubNames = new Map<string, string>();

    Object.values(battleHubs).forEach(rumble => {
      const resolvedBattleName = getBattleName(rumble);
      resolvedHubNames.set(rumble.id, resolvedBattleName);

      rumble.participants.forEach(participantId => {
        const isWinner = rumble.winnerId === participantId;
        const linkType = isWinner ? 'WON' : 'LOST';
        const type = rumble.winnerId ? linkType : 'PARTICIPATED_IN';

        rumbleRedirectedLinks.push({
          source: isWinner ? participantId : rumble.id,
          target: isWinner ? rumble.id : participantId,
          type,
          battle_id: rumble.id,
          match_format: rumble.match_format,
          battle_name: resolvedBattleName,
          event_name: rumble.event_name,
          year: rumble.year,
          view_count: rumble.view_count,
          match_type: rumble.match_type,
          winner: rumble.winner,
          leagues: rumble.leagues,
        });
      });
    });

    let links = [...nonRumbleLinks, ...rumbleRedirectedLinks];

    // 4. Initial node filter (Emcees and Teams)
    let nodes = graphData.nodes.filter(node => node.group === 'Emcee' || node.group === 'Team');

    // If '1v1' is the ONLY checked format, hide teams and member links completely
    const showTeams = selectedFormats.some(f => f !== '1v1');
    if (!showTeams) {
      nodes = nodes.filter(node => node.group !== 'Team');
      links = links.filter(link => link.type !== 'MEMBER_OF');
    }

    // 5. Keep only links connecting valid nodes (or connecting valid nodes to active Battle nodes)
    const validNodeIds = new Set(nodes.map(n => n.id));
    const activeBattleIds = new Set(Object.keys(battleHubs));

    links = links.filter(link => {
      const sId = getEndpointId(link.source);
      const tId = getEndpointId(link.target);
      const isSourceValid = validNodeIds.has(sId) || activeBattleIds.has(sId);
      const isTargetValid = validNodeIds.has(tId) || activeBattleIds.has(tId);
      return isSourceValid && isTargetValid;
    });

    // 6. Prune Teams and MEMBER_OF links if the team has no active battles
    const activeTeamIds = new Set<string>();
    for (let i = 0; i < links.length; i++) {
      const link = links[i];
      if (link.type !== 'MEMBER_OF') {
        const sId = getEndpointId(link.source);
        const tId = getEndpointId(link.target);
        if (sId.startsWith('team_')) activeTeamIds.add(sId);
        if (tId.startsWith('team_')) activeTeamIds.add(tId);
      }
    }

    // Prune MEMBER_OF links whose team has no active battles
    links = links.filter(link => {
      if (link.type === 'MEMBER_OF') {
        return activeTeamIds.has(getEndpointId(link.target));
      }
      return true;
    });

    // Single pass over active links: collect connected IDs, degree counts, team↔member indices, and league counts
    const connectedNodeIds = new Set<string>();
    const degreeCount = new Map<string, number>();
    const teamMembers = new Map<string, string[]>();
    const emceeTeams = new Map<string, Set<string>>();
    const nodeLeagueCounts = new Map<string, Map<string, number>>();

    const addNodeLeague = (id: string, lg: string, weight = 1) => {
      let map = nodeLeagueCounts.get(id);
      if (!map) {
        map = new Map<string, number>();
        nodeLeagueCounts.set(id, map);
      }
      map.set(lg, (map.get(lg) ?? 0) + weight);
    };

    for (let i = 0; i < links.length; i++) {
      const link = links[i];
      const sId = getEndpointId(link.source);
      const tId = getEndpointId(link.target);
      connectedNodeIds.add(sId);
      connectedNodeIds.add(tId);

      if (link.type === 'MEMBER_OF') {
        let members = teamMembers.get(tId);
        if (!members) {
          members = [];
          teamMembers.set(tId, members);
        }
        members.push(sId);

        let teams = emceeTeams.get(sId);
        if (!teams) {
          teams = new Set<string>();
          emceeTeams.set(sId, teams);
        }
        teams.add(tId);
      } else {
        degreeCount.set(sId, (degreeCount.get(sId) ?? 0) + 1);
        degreeCount.set(tId, (degreeCount.get(tId) ?? 0) + 1);
        const linkLeagues =
          Array.isArray(link.leagues) && link.leagues.length > 0
            ? link.leagues
            : [UNASSIGNED_LEAGUE];
        for (let j = 0; j < linkLeagues.length; j++) {
          const lg = linkLeagues[j]?.trim() || UNASSIGNED_LEAGUE;
          addNodeLeague(sId, lg, 1);
          addNodeLeague(tId, lg, 1);
        }
      }
    }

    // Propagate team league affinities onto member Emcees (0.5x weight)
    emceeTeams.forEach((teams, emceeId) => {
      teams.forEach((teamId) => {
        const teamMap = nodeLeagueCounts.get(teamId);
        if (!teamMap) return;
        teamMap.forEach((cnt, lg) => addNodeLeague(emceeId, lg, cnt * 0.5));
      });
    });

    const resolvePrimaryLeague = (id: string): string | null => {
      const map = nodeLeagueCounts.get(id);
      if (!map || map.size === 0) return null;
      let bestLg: string | null = null;
      let bestCnt = -1;
      map.forEach((cnt, lg) => {
        if (lg === UNASSIGNED_LEAGUE) return;
        if (cnt > bestCnt || (cnt === bestCnt && bestLg !== null && lg < bestLg)) {
          bestLg = lg;
          bestCnt = cnt;
        }
      });
      return bestLg ?? (map.has(UNASSIGNED_LEAGUE) ? UNASSIGNED_LEAGUE : null);
    };

    // Prune inactive nodes and compute true battleCount + primaryLeague in O(N)
    nodes = nodes
      .filter(node =>
        node.group === 'Team' ? activeTeamIds.has(node.id) : connectedNodeIds.has(node.id)
      )
      .map(node => {
        let trueCount = degreeCount.get(node.id) ?? 0;
        if (node.group === 'Emcee') {
          const joinedTeams = emceeTeams.get(node.id);
          if (joinedTeams) {
            joinedTeams.forEach(teamId => {
              trueCount += degreeCount.get(teamId) ?? 0;
            });
          }
        }
        return {
          ...node,
          battleCount: trueCount,
          primaryLeague: resolvePrimaryLeague(node.id),
          ...(node.group === 'Team' ? { memberIds: teamMembers.get(node.id) ?? [] } : {}),
        };
      });

    // 7. Inject Battle nodes into the nodes array with centroid coordinates (O(1) participant lookup)
    const activeNodeById = buildNodeMap(nodes);

    Object.values(battleHubs).forEach(rumble => {
      const battleNodeName = resolvedHubNames.get(rumble.id) ?? getBattleName(rumble);

      let sumX = 0, sumY = 0, sumZ = 0, coordCount = 0;
      rumble.participants.forEach(pId => {
        const pNode = activeNodeById.get(pId);
        if (pNode && typeof pNode.x === 'number' && typeof pNode.y === 'number' && typeof pNode.z === 'number') {
          sumX += pNode.x;
          sumY += pNode.y;
          sumZ += pNode.z;
          coordCount++;
        }
      });

      const battleNode: GraphNode = {
        id: rumble.id,
        name: battleNodeName,
        group: 'Battle',
        val: 3.5,
        total_views: rumble.view_count,
        hometown: null,
        avatar_url: null,
        event_name: rumble.event_name || null,
        year: rumble.year || null,
        match_format: rumble.match_format || null,
        match_type: rumble.match_type || null,
        leagues: rumble.leagues.length > 0 ? rumble.leagues : null,
        ...(coordCount > 0 ? {
          x: sumX / coordCount,
          y: sumY / coordCount,
          z: sumZ / coordCount,
        } : {}),
      };

      nodes.push(battleNode);
    });

    // 8. Ensure links have string IDs for source and target to prevent react-force-graph crashes
    links = links.map(link => ({
      ...link,
      source: getEndpointId(link.source),
      target: getEndpointId(link.target),
    }));

    // 9. Compute a balanced equilibrium layout for focused filtered subsets (<= 220 nodes),
    //    or preserve the converged server equilibrium coordinates on full/large views.
    const isFilteredSubset =
      selectedLeagues !== null ||
      selectedYear !== 'All' ||
      selectedMatchType !== 'All' ||
      officialOnly ||
      !showTeams;

    if (isFilteredSubset && nodes.length > 0 && nodes.length <= 220) {
      const subsetCoords = computeEquilibriumPositions(nodes, links, {
        preserveSeedPositions: true,
      });
      nodes = nodes.map(node => {
        const c = subsetCoords.get(node.id);
        if (!c) return node;
        return {
          ...node,
          x: c.x,
          y: c.y,
          z: c.z,
          targetX: c.x,
          targetY: c.y,
          targetZ: c.z,
        };
      });
    } else {
      nodes = nodes.map(node => ({
        ...node,
        targetX: node.x,
        targetY: node.y,
        targetZ: node.z,
      }));
    }

    return { nodes, links };
  }, [graphData, selectedLeagues, selectedYear, selectedMatchType, selectedFormats, officialOnly]);

  const nodeById = useMemo(() => buildNodeMap(displayData.nodes), [displayData.nodes]);

  const nodeStats = useMemo(() => {
    const stats: Record<string, NodeStats> = {};
    const teamMembersByTeamId = new Map<string, string[]>();

    for (let i = 0; i < displayData.nodes.length; i++) {
      const node = displayData.nodes[i];
      stats[node.id] = { wins: 0, losses: 0, draws: 0, total: 0, winRate: 0.5 };
      if (node.group === 'Team' && node.memberIds && node.memberIds.length > 0) {
        teamMembersByTeamId.set(node.id, node.memberIds);
      }
    }

    const applyStatToId = (uId: string, result: 'win' | 'loss' | 'draw') => {
      let entry = stats[uId];
      if (!entry) {
        entry = { wins: 0, losses: 0, draws: 0, total: 0, winRate: 0.5 };
        stats[uId] = entry;
      }
      if (result === 'win') entry.wins += 1;
      else if (result === 'loss') entry.losses += 1;
      else entry.draws += 1;
      entry.total += 1;
    };

    const applyStats = (id: string, result: 'win' | 'loss' | 'draw') => {
      applyStatToId(id, result);
      const members = teamMembersByTeamId.get(id);
      if (members) {
        for (let m = 0; m < members.length; m++) {
          applyStatToId(members[m], result);
        }
      }
    };

    for (let i = 0; i < displayData.links.length; i++) {
      const link = displayData.links[i];
      if (link.type === 'MEMBER_OF' || link.type === 'ATTENDED') continue;
      if (link.match_type === 'promo' || link.match_type === 'tryout') continue;

      const winners = link.winner || [];
      if (winners.includes('Unjudged')) continue;

      const sourceId = getEndpointId(link.source);
      const targetId = getEndpointId(link.target);

      if (!stats[sourceId]) stats[sourceId] = { wins: 0, losses: 0, draws: 0, total: 0, winRate: 0.5 };
      if (!stats[targetId]) stats[targetId] = { wins: 0, losses: 0, draws: 0, total: 0, winRate: 0.5 };

      if (link.type === 'DEFEATED') {
        applyStats(sourceId, 'win');
        applyStats(targetId, 'loss');
      } else if (link.type === 'BATTLED') {
        if (winners.includes('Draw')) {
          applyStats(sourceId, 'draw');
          applyStats(targetId, 'draw');
        }
      } else if (link.type === 'WON') {
        applyStats(sourceId, 'win');
      } else if (link.type === 'LOST') {
        applyStats(targetId, 'loss');
      } else if (link.type === 'PARTICIPATED_IN') {
        if (winners.includes('Draw')) {
          applyStats(sourceId, 'draw');
        }
      }
    }

    Object.values(stats).forEach(stat => {
      if (stat.total > 0) stat.winRate = stat.wins / stat.total;
    });
    return stats;
  }, [displayData]);

  const filteredEmceesList = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return [];

    const searchable = displayData.nodes.filter(n => {
      if (n.group !== 'Emcee' && n.group !== 'Team' && n.group !== 'Battle') return false;
      if (n.name.toLowerCase().includes(query)) return true;
      if (n.group === 'Battle') {
        if (n.event_name && n.event_name.toLowerCase().includes(query)) return true;
        const fmtLabel = formatMatchFormat(n.match_format).toLowerCase();
        if (fmtLabel && fmtLabel.includes(query)) return true;
      }
      return false;
    });

    const groupOrder: Record<string, number> = { Emcee: 0, Team: 1, Battle: 2 };

    return searchable.sort((a, b) => {
      const aStarts = a.name.toLowerCase().startsWith(query) ? 0 : 1;
      const bStarts = b.name.toLowerCase().startsWith(query) ? 0 : 1;
      if (aStarts !== bStarts) return aStarts - bStarts;
      const aGroup = groupOrder[a.group ?? ''] ?? 3;
      const bGroup = groupOrder[b.group ?? ''] ?? 3;
      if (aGroup !== bGroup) return aGroup - bGroup;

      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'winRate') return (nodeStats[b.id]?.winRate ?? 0) - (nodeStats[a.id]?.winRate ?? 0);
      if (sortBy === 'views') return (b.total_views ?? 0) - (a.total_views ?? 0);
      if (sortBy === 'wins') return (nodeStats[b.id]?.wins ?? 0) - (nodeStats[a.id]?.wins ?? 0);
      if (sortBy === 'losses') return (nodeStats[b.id]?.losses ?? 0) - (nodeStats[a.id]?.losses ?? 0);
      return 0;
    });
  }, [displayData.nodes, searchQuery, sortBy, nodeStats]);

  const visibleStats = useMemo(() => {
    let emceeCount = 0;
    let teamCount = 0;
    let battleHubCount = 0;
    displayData.nodes.forEach(n => {
      if (n.group === 'Emcee') emceeCount++;
      else if (n.group === 'Team') teamCount++;
      else if (n.group === 'Battle') battleHubCount++;
    });

    const uniqueBattleKeys = new Set<string>();
    displayData.links.forEach((link, idx) => {
      if (link.type === 'MEMBER_OF') return;
      uniqueBattleKeys.add(link.battle_id || `link_${idx}`);
    });

    return {
      emceeCount,
      teamCount,
      battleHubCount,
      nodeCount: emceeCount + teamCount,
      battleCount: uniqueBattleKeys.size,
    };
  }, [displayData]);

  const selectedNode = useMemo(() => {
    if (!selectedNodeId) return null;
    return nodeById.get(selectedNodeId) ?? null;
  }, [selectedNodeId, nodeById]);

  const battleParticipants = useMemo(() => {
    let battleId: string | null = null;
    if (selectedLink && selectedLink.battle_id) {
      battleId = selectedLink.battle_id;
    } else if (selectedNode && selectedNode.group === 'Battle') {
      battleId = selectedNode.id;
    }

    if (!battleId) return [];

    const participantIds = new Set<string>();
    for (let i = 0; i < displayData.links.length; i++) {
      const link = displayData.links[i];
      if (link.battle_id !== battleId) continue;
      const sId = getEndpointId(link.source);
      const tId = getEndpointId(link.target);
      if (sId !== battleId) participantIds.add(sId);
      if (tId !== battleId) participantIds.add(tId);
    }

    const participants: GraphNode[] = [];
    participantIds.forEach(id => {
      const node = nodeById.get(id);
      if (node) participants.push(node);
    });
    return participants;
  }, [selectedLink, selectedNode, displayData.links, nodeById]);

  const { highlightNodes, highlightLinks } = useMemo(() => {
    if (selectedLink) {
      const hNodes = new Set<string>([
        getEndpointId(selectedLink.source),
        getEndpointId(selectedLink.target),
      ]);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const hLinks = new Set<any>([selectedLink]);
      return { highlightNodes: hNodes, highlightLinks: hLinks };
    }

    if (selectedNodeId) {
      const neighborhood = collectNodeNeighborhood(selectedNodeId, nodeById, displayData.links);
      return {
        highlightNodes: neighborhood.nodeIds,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        highlightLinks: neighborhood.links as Set<any>,
      };
    }

    return {
      highlightNodes: new Set<string>(),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      highlightLinks: new Set<any>(),
    };
  }, [selectedNodeId, selectedLink, displayData.links, nodeById]);

  return {
    availableLeagues,
    availableYears,
    availableMatchTypes,
    displayData,
    nodeById,
    nodeStats,
    filteredEmceesList,
    visibleStats,
    selectedNode,
    battleParticipants,
    highlightNodes,
    highlightLinks,
  };
}
