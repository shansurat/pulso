import { useMemo } from 'react';
import { formatMatchFormat, stripMarkdown } from '../../utils/helpers';
import { buildNodeMap, getEndpointId } from '../../utils/graph';
import type { GraphLink, GraphNode } from '../../types/graph';

export interface TopBattleItem {
  key: string;
  link: GraphLink;
  battleHubNode: GraphNode | null;
  label: string;
  result: 'W' | 'L' | 'D' | null;
  year: number | null;
  views: number | null;
}

export interface NodeProfileData {
  activeYearsLabel: string | null;
  leagues: string[];
  teams: GraphNode[];
  topBattles: TopBattleItem[];
}

interface UseNodeProfileParams {
  selectedNode: GraphNode | null;
  selectedLink: GraphLink | null;
  displayData: { nodes: GraphNode[]; links: GraphLink[] };
  nodeById?: Map<string, GraphNode>;
  hasHeroPortrait: boolean;
}

export function useNodeProfile({
  selectedNode,
  selectedLink,
  displayData,
  nodeById: externalNodeById,
  hasHeroPortrait,
}: UseNodeProfileParams) {
  const fallbackNodeById = useMemo(
    () => (externalNodeById ? null : buildNodeMap(displayData.nodes)),
    [externalNodeById, displayData.nodes]
  );
  const nodeById = externalNodeById ?? fallbackNodeById!;

  // O(M) Team member lookup via nodeById
  const teamMembers = useMemo(() => {
    if (!selectedNode || selectedNode.group !== 'Team' || !selectedNode.memberIds?.length) {
      return [];
    }
    const members: GraphNode[] = [];
    for (let i = 0; i < selectedNode.memberIds.length; i++) {
      const member = nodeById.get(selectedNode.memberIds[i]);
      if (member) members.push(member);
    }
    return members;
  }, [selectedNode, nodeById]);

  // Derive active years, leagues, teams, and top 5 battles for Emcee & Team cards
  const nodeProfile = useMemo<NodeProfileData>(() => {
    if (!selectedNode || selectedNode.group === 'Battle') {
      return {
        activeYearsLabel: null,
        leagues: [],
        teams: [],
        topBattles: [],
      };
    }

    const teams: GraphNode[] = [];
    const teamIdSet = new Set<string>();

    if (selectedNode.group === 'Emcee') {
      for (let i = 0; i < displayData.links.length; i++) {
        const l = displayData.links[i];
        if (l.type !== 'MEMBER_OF') continue;
        const sId = getEndpointId(l.source);
        const tId = getEndpointId(l.target);
        if (sId === selectedNode.id && !teamIdSet.has(tId)) {
          teamIdSet.add(tId);
          const teamNode = nodeById.get(tId);
          if (teamNode) teams.push(teamNode);
        }
      }
    }

    let minYear = Infinity;
    let maxYear = -Infinity;
    const leagueCounts = new Map<string, number>();
    const battlesByKey = new Map<string, TopBattleItem>();

    for (let idx = 0; idx < displayData.links.length; idx++) {
      const link = displayData.links[idx];
      if (link.type === 'MEMBER_OF') continue;
      const sId = getEndpointId(link.source);
      const tId = getEndpointId(link.target);

      const isSelfSource = sId === selectedNode.id || teamIdSet.has(sId);
      const isSelfTarget = tId === selectedNode.id || teamIdSet.has(tId);
      if (!isSelfSource && !isSelfTarget) continue;

      if (typeof link.year === 'number' && link.year > 0) {
        if (link.year < minYear) minYear = link.year;
        if (link.year > maxYear) maxYear = link.year;
      }

      if (Array.isArray(link.leagues)) {
        for (let k = 0; k < link.leagues.length; k++) {
          const lg = link.leagues[k];
          leagueCounts.set(lg, (leagueCounts.get(lg) ?? 0) + 1);
        }
      }

      const battleKey = link.battle_id || `link_${idx}`;
      if (battlesByKey.has(battleKey)) continue;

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
    }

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
    return {
      sourceNode: nodeById.get(getEndpointId(selectedLink.source)) ?? null,
      targetNode: nodeById.get(getEndpointId(selectedLink.target)) ?? null,
    };
  }, [selectedLink, nodeById]);

  // Memoize winner ID for Battle Hub cards & Link cards (avoids inline IIFE scans on render)
  const battleWinnerId = useMemo(() => {
    if (selectedLink) {
      if (selectedLink.battle_id) {
        const winsLink = displayData.links.find(
          (l) => l.battle_id === selectedLink.battle_id && l.type === 'WON'
        );
        if (winsLink) return getEndpointId(winsLink.source);
      }
      if (selectedLink.type === 'DEFEATED') {
        return getEndpointId(selectedLink.source);
      }
      return null;
    }

    if (selectedNode && selectedNode.group === 'Battle') {
      const winsLink = displayData.links.find(
        (l) => l.battle_id === selectedNode.id && l.type === 'WON'
      );
      return winsLink ? getEndpointId(winsLink.source) : null;
    }

    return null;
  }, [selectedLink, selectedNode, displayData.links]);

  const cleanBio = useMemo(
    () => (selectedNode?.bio ? stripMarkdown(selectedNode.bio) : ''),
    [selectedNode]
  );

  const hasBackContent = Boolean(
    selectedNode &&
      selectedNode.group !== 'Battle' &&
      (cleanBio ||
        nodeProfile.leagues.length > 0 ||
        nodeProfile.teams.length > 0 ||
        teamMembers.length > 0 ||
        nodeProfile.topBattles.length > 0)
  );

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
  }, [
    selectedNode,
    cleanBio,
    teamMembers.length,
    nodeProfile.leagues.length,
    nodeProfile.topBattles.length,
    hasHeroPortrait,
  ]);

  const subtitleParts = useMemo(() => {
    const parts: string[] = [];
    if (selectedNode?.hometown) parts.push(selectedNode.hometown);
    if (nodeProfile.activeYearsLabel) parts.push(nodeProfile.activeYearsLabel);
    return parts;
  }, [selectedNode, nodeProfile.activeYearsLabel]);

  return {
    teamMembers,
    nodeProfile,
    linkEndpoints,
    battleWinnerId,
    cleanBio,
    hasBackContent,
    backTriggerLabel,
    subtitleParts,
  };
}
