import type {
  BattleRow,
  CombatEdgeSpec,
  EmceeRow,
  EventRow,
  ParticipantRow,
  TeamSpec,
} from './types';

function unwrapFirst<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? value[0] ?? null : value;
}

export function extractAvatarUrl(avatar: EmceeRow['avatar']): string | null {
  if (!avatar) return null;
  if (Array.isArray(avatar)) return avatar[0]?.public_url ?? null;
  return avatar.public_url ?? null;
}

export function formatTeamId(sortedMemberIds: string[]): string {
  return `team_${sortedMemberIds.join('_')}`;
}

/**
 * Groups battle participants by `team_side`, filters to valid emcee IDs, and returns
 * canonically sorted member ID lists per side alongside guest skip count.
 */
export function resolveSideMemberIds(
  participants: ReadonlyArray<Pick<ParticipantRow, 'emcee_id' | 'team_side'>>,
  allowedEmceeIds?: ReadonlyMap<string, unknown>
): { sides: Map<string, string[]>; guestSkipped: number } {
  const sides = new Map<string, string[]>();
  let guestSkipped = 0;

  for (const p of participants) {
    if (!p.team_side) continue;
    if (!p.emcee_id) {
      guestSkipped++;
      continue;
    }
    if (allowedEmceeIds && !allowedEmceeIds.has(p.emcee_id)) {
      continue;
    }
    let list = sides.get(p.team_side);
    if (!list) {
      list = [];
      sides.set(p.team_side, list);
    }
    list.push(p.emcee_id);
  }

  for (const [sideName, memberIds] of sides.entries()) {
    if (memberIds.length === 0) {
      sides.delete(sideName);
    } else if (memberIds.length > 1) {
      memberIds.sort((a, b) => a.localeCompare(b));
    }
  }

  return { sides, guestSkipped };
}

/**
 * Accumulates a battle's view count onto every solo emcee, synthetic team hub,
 * and individual member of multi-member teams.
 */
export function accumulateBattleViewsForSides(
  sides: ReadonlyMap<string, string[]>,
  battleViews: number,
  targetViewsMap: Map<string, number>,
  onlyExistingKeys = false
): void {
  const credit = (id: string) => {
    if (onlyExistingKeys && !targetViewsMap.has(id)) return;
    targetViewsMap.set(id, (targetViewsMap.get(id) || 0) + battleViews);
  };

  for (const sortedMemberIds of sides.values()) {
    if (sortedMemberIds.length === 1) {
      credit(sortedMemberIds[0]);
    } else if (sortedMemberIds.length > 1) {
      credit(formatTeamId(sortedMemberIds));
      for (const memberId of sortedMemberIds) {
        credit(memberId);
      }
    }
  }
}

export function buildCombatEdgesForBattle(
  battle: Pick<BattleRow, 'id' | 'winner'>,
  participants: ParticipantRow[],
  emceesMap: Map<string, Pick<EmceeRow, 'id' | 'stage_name' | 'slug'>>,
  teamsMap: Map<string, TeamSpec>,
  combatantViewsMap: Map<string, number>,
  battleViews: number
): { edges: CombatEdgeSpec[]; guestSkipped: number } {
  const { sides, guestSkipped } = resolveSideMemberIds(participants, emceesMap);
  const combatantIds = new Map<string, string>();

  for (const [sideName, memberIds] of sides.entries()) {
    if (memberIds.length === 1) {
      combatantIds.set(sideName, memberIds[0]);
      continue;
    }

    const teamId = formatTeamId(memberIds);
    if (!teamsMap.has(teamId)) {
      const members = memberIds.map((id) => emceesMap.get(id)!);
      teamsMap.set(teamId, {
        id: teamId,
        stage_name: members.map((m) => m.stage_name || 'Unknown').join(' & '),
        slug: members.map((m) => m.slug || m.id).join('-and-'),
        memberIds,
      });
    }
    combatantIds.set(sideName, teamId);
  }

  accumulateBattleViewsForSides(sides, battleViews, combatantViewsMap, false);

  const edges: CombatEdgeSpec[] = [];
  const sideNames = Array.from(combatantIds.keys());
  if (sideNames.length < 2) {
    return { edges, guestSkipped };
  }

  const winners = Array.isArray(battle.winner) ? battle.winner : [];

  for (let i = 0; i < sideNames.length; i++) {
    for (let j = i + 1; j < sideNames.length; j++) {
      const side1 = sideNames[i];
      const side2 = sideNames[j];
      const cid1 = combatantIds.get(side1)!;
      const cid2 = combatantIds.get(side2)!;
      if (cid1 === cid2) continue;

      const side1Won = winners.includes(side1) && !winners.includes(side2);
      const side2Won = winners.includes(side2) && !winners.includes(side1);

      if (side1Won) {
        edges.push({ sourceId: cid1, targetId: cid2, type: 'DEFEATED', battleId: battle.id });
      } else if (side2Won) {
        edges.push({ sourceId: cid2, targetId: cid1, type: 'DEFEATED', battleId: battle.id });
      } else {
        edges.push({ sourceId: cid1, targetId: cid2, type: 'BATTLED', battleId: battle.id });
        edges.push({ sourceId: cid2, targetId: cid1, type: 'BATTLED', battleId: battle.id });
      }
    }
  }

  return { edges, guestSkipped };
}

export function extractEventLeagues(row: EventRow): {
  leagueIds: string[];
  leagueNames: string[];
  primaryId: string | null;
  primaryName: string | null;
} {
  const sortedJoins = Array.isArray(row.event_organizations)
    ? [...row.event_organizations].sort((a, b) => {
        const primaryDiff = (b.is_primary ? 1 : 0) - (a.is_primary ? 1 : 0);
        if (primaryDiff !== 0) return primaryDiff;
        return (a.sort_order ?? 0) - (b.sort_order ?? 0);
      })
    : [];

  const seen = new Set<string>();
  const resolved: Array<{ id: string; name: string }> = [];

  for (const joinRow of sortedJoins) {
    const org = unwrapFirst(joinRow.organization);
    const id = org?.id || joinRow.organization_id;
    const name = org?.name?.trim();
    if (!id || !name || seen.has(id)) continue;
    seen.add(id);
    resolved.push({ id, name });
  }

  if (resolved.length === 0) {
    const fallbackOrg = unwrapFirst(row.organization);
    if (fallbackOrg?.id && fallbackOrg.name?.trim()) {
      resolved.push({ id: fallbackOrg.id, name: fallbackOrg.name.trim() });
    }
  }

  return {
    leagueIds: resolved.map((r) => r.id),
    leagueNames: resolved.map((r) => r.name),
    primaryId: resolved[0]?.id ?? null,
    primaryName: resolved[0]?.name ?? null,
  };
}

export function extractBattleFallbackLeagues(row: BattleRow): {
  leagueIds: string[];
  leagueNames: string[];
} {
  const seen = new Set<string>();
  const resolved: Array<{ id: string; name: string }> = [];

  for (const tb of row.tournament_battles ?? []) {
    const t = unwrapFirst(tb.tournament);
    const org = unwrapFirst(t?.organization);
    if (org?.id && org.name?.trim() && !seen.has(org.id)) {
      seen.add(org.id);
      resolved.push({ id: org.id, name: org.name.trim() });
    }
  }

  if (resolved.length === 0) {
    for (const yp of row.battle_youtube_parts ?? []) {
      const vid = unwrapFirst(yp.youtube_video);
      const ch = unwrapFirst(vid?.youtube_channel);
      const org = unwrapFirst(ch?.organization);
      if (org?.id && org.name?.trim() && !seen.has(org.id)) {
        seen.add(org.id);
        resolved.push({ id: org.id, name: org.name.trim() });
      }
    }
  }

  return {
    leagueIds: resolved.map((r) => r.id),
    leagueNames: resolved.map((r) => r.name),
  };
}

export function buildEmceeProps(row: EmceeRow, totalViews: number) {
  return {
    id: row.id,
    stage_name: row.stage_name ?? null,
    created_at: row.created_at ?? null,
    gender_identity: row.gender_identity ?? null,
    slug: row.slug ?? null,
    status: row.status ?? null,
    updated_at: row.updated_at ?? null,
    hometown: row.hometown ?? null,
    bio_markdown: row.bio_markdown ?? null,
    avatar_id: row.avatar_id ?? null,
    avatar_url: extractAvatarUrl(row.avatar),
    total_views: totalViews,
    is_team: false,
  };
}

export function buildBattleProps(row: BattleRow) {
  const fallbackLeagues = extractBattleFallbackLeagues(row);
  return {
    id: row.id,
    created_at: row.created_at ?? null,
    slug: row.slug ?? null,
    name: row.name ?? null,
    status: row.status ?? null,
    updated_at: row.updated_at ?? null,
    match_format: row.match_format ?? null,
    primary_language: row.primary_language ?? null,
    vocal_format: row.vocal_format ?? null,
    host_id: row.host_id ?? null,
    event_id: row.event_id ?? null,
    is_promo: Boolean(row.is_promo),
    is_tryout: Boolean(row.is_tryout),
    winner: Array.isArray(row.winner) ? row.winner : null,
    view_count: Number(row.view_count) || 0,
    league_ids: fallbackLeagues.leagueIds,
    league_names: fallbackLeagues.leagueNames,
  };
}

export function buildEventProps(row: EventRow) {
  const leagues = extractEventLeagues(row);
  return {
    id: row.id,
    event_name: row.event_name ?? null,
    year: row.year != null ? Number(row.year) : null,
    slug: row.slug ?? null,
    status: row.status ?? null,
    created_at: row.created_at ?? null,
    updated_at: row.updated_at ?? null,
    league_id: leagues.primaryId,
    league_name: leagues.primaryName,
    league_ids: leagues.leagueIds,
    league_names: leagues.leagueNames,
  };
}
