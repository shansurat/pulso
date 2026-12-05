import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Session } from 'neo4j-driver';
import { getNeo4jSession, isNeo4jConfigured } from '@/lib/neo4j';
import { getSupabaseServerClient } from '@/lib/supabase-admin';
import { redis } from '@/lib/redis';
import { invalidateFreshGraphCache } from '@/lib/graph-cache';
import { fetchGraphDataForVisualization } from '@/app/actions';

const SYNC_LOCK_KEY = 'pulso:neo4j_sync_lock';
const SYNC_LOCK_TTL_SECONDS = 120;
const BATCH_SIZE = 200;
const PAGE_SIZE = 1000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const BATTLES_SELECT =
  'id, created_at, slug, name, status, updated_at, match_format, primary_language, vocal_format, host_id, event_id, is_promo, is_tryout, winner, view_count, tournament_battles(tournament:tournaments(organization:organization_id(id, name))), battle_youtube_parts(youtube_video:youtube_video_id(youtube_channel:youtube_channel_id(organization:organization_id(id, name))))';
const EVENTS_SELECT =
  'id, event_name, year, slug, status, created_at, updated_at, organization_id, organization:organization_id(id, name), event_organizations(organization_id, is_primary, sort_order, organization:organization_id(id, name))';

interface OrgRef {
  id: string;
  name: string | null;
}

interface EventOrgJoin {
  organization_id: string | null;
  is_primary: boolean | null;
  sort_order: number | null;
  organization?: OrgRef | OrgRef[] | null;
}

interface EmceeRow {
  id: string;
  stage_name: string | null;
  created_at: string | null;
  gender_identity: string | null;
  slug: string | null;
  status: string | null;
  updated_at: string | null;
  hometown: string | null;
  bio_markdown: string | null;
  avatar_id: string | null;
  avatar?: { public_url?: string | null } | Array<{ public_url?: string | null }> | null;
}

interface EventRow {
  id: string;
  event_name: string | null;
  year: number | null;
  slug: string | null;
  status: string | null;
  created_at: string | null;
  updated_at: string | null;
  organization_id?: string | null;
  organization?: OrgRef | OrgRef[] | null;
  event_organizations?: EventOrgJoin[] | null;
}

interface BattleRow {
  id: string;
  created_at: string | null;
  slug: string | null;
  name: string | null;
  status: string | null;
  updated_at: string | null;
  match_format: string | null;
  primary_language: string | null;
  vocal_format: string | null;
  host_id: string | null;
  event_id: string | null;
  is_promo: boolean | null;
  is_tryout: boolean | null;
  winner: string[] | null;
  view_count: number | null;
  tournament_battles?: Array<{
    tournament?: { organization?: OrgRef | OrgRef[] | null } | Array<{ organization?: OrgRef | OrgRef[] | null }> | null;
  }> | null;
  battle_youtube_parts?: Array<{
    youtube_video?: { youtube_channel?: { organization?: OrgRef | OrgRef[] | null } | Array<{ organization?: OrgRef | OrgRef[] | null }> | null } | Array<{ youtube_channel?: { organization?: OrgRef | OrgRef[] | null } | Array<{ organization?: OrgRef | OrgRef[] | null }> | null }> | null;
  }> | null;
}

interface ParticipantRow {
  id: string;
  battle_id: string;
  emcee_id: string | null;
  guest_name: string | null;
  team_side: string | null;
  is_unofficial: boolean | null;
}

interface TeamSpec {
  id: string;
  stage_name: string;
  slug: string;
  memberIds: string[];
}

interface CombatEdgeSpec {
  sourceId: string;
  targetId: string;
  type: 'DEFEATED' | 'BATTLED';
  battleId: string;
}

export interface FullSyncSummary {
  ok: boolean;
  durationMs: number;
  emceesSynced: number;
  teamsSynced: number;
  eventsSynced: number;
  battlesSynced: number;
  edgesMerged: number;
  edgesRemoved: number;
  nodesPruned: number;
  guestParticipantsSkipped: number;
  cacheRefreshed: boolean;
  error?: string;
}

export interface ViewRefreshSummary {
  ok: boolean;
  durationMs: number;
  battlesUpdated: number;
  combatantsUpdated: number;
  cacheRefreshed: boolean;
  error?: string;
}

export interface TargetedSyncSummary {
  ok: boolean;
  entityType: 'battle' | 'emcee' | 'event';
  entityId: string;
  label: string;
  action: 'upserted' | 'deleted';
  durationMs: number;
  cacheRefreshed: boolean;
  error?: string;
}

export interface SyncDriftReport {
  ok: boolean;
  checkedAt: string;
  inSync: boolean;
  supabase: {
    emcees: number;
    battles: number;
    events: number;
  };
  neo4j: {
    reachable: boolean;
    emcees: number;
    teams: number;
    battles: number;
    events: number;
    battlesMissingName: number;
    battlesMissingViews: number;
    error?: string;
  };
  error?: string;
}

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

function toJsNumber(value: unknown): number {
  if (value == null) return 0;
  if (typeof value === 'number') return value;
  if (
    typeof value === 'object' &&
    'toNumber' in value &&
    typeof (value as { toNumber: () => number }).toNumber === 'function'
  ) {
    return (value as { toNumber: () => number }).toNumber();
  }
  const n = Number(value);
  return Number.isNaN(n) ? 0 : n;
}

function extractAvatarUrl(avatar: EmceeRow['avatar']): string | null {
  if (!avatar) return null;
  if (Array.isArray(avatar)) return avatar[0]?.public_url ?? null;
  return avatar.public_url ?? null;
}

function requireClients(): { supabase: SupabaseClient } {
  const supabase = getSupabaseServerClient();
  if (!supabase) {
    throw new Error('Supabase server credentials are not configured');
  }
  if (!isNeo4jConfigured()) {
    throw new Error('Neo4j environment variables are not configured');
  }
  return { supabase };
}

async function findRecordByIdOrSlug<T>(
  supabase: SupabaseClient,
  table: string,
  selectColumns: string,
  target: string
): Promise<T | null> {
  const byId = await supabase
    .from(table)
    .select(selectColumns)
    .eq('id', target)
    .maybeSingle<T>();
  if (byId.error) throw new Error(`Failed to load ${table} by id: ${byId.error.message}`);
  if (byId.data) return byId.data;

  const bySlug = await supabase
    .from(table)
    .select(selectColumns)
    .eq('slug', target)
    .maybeSingle<T>();
  if (bySlug.error) throw new Error(`Failed to load ${table} by slug: ${bySlug.error.message}`);
  return bySlug.data ?? null;
}

async function fetchAllRows<T>(
  supabase: SupabaseClient,
  table: string,
  selectColumns: string,
  filterPublished = false
): Promise<T[]> {
  const rows: T[] = [];
  let page = 0;

  while (true) {
    let query = supabase
      .from(table)
      .select(selectColumns)
      .range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);

    if (filterPublished) {
      query = query.eq('status', 'published');
    }

    const { data, error } = await query;
    if (error) {
      throw new Error(`Supabase fetch failed on ${table} (page ${page}): ${error.message}`);
    }

    const batch = (data ?? []) as T[];
    rows.push(...batch);

    if (batch.length < PAGE_SIZE) {
      break;
    }
    page++;
  }

  return rows;
}

async function withSyncLock<T>(fn: () => Promise<T>): Promise<T> {
  if (!redis) {
    return fn();
  }

  const token = randomUUID();
  const acquired = await redis.set(SYNC_LOCK_KEY, token, {
    nx: true,
    ex: SYNC_LOCK_TTL_SECONDS,
  });

  if (acquired !== 'OK') {
    throw new Error('A Neo4j sync is already in progress. Please wait a moment and try again.');
  }

  try {
    return await fn();
  } finally {
    try {
      const current = await redis.get<string>(SYNC_LOCK_KEY);
      if (current === token) {
        await redis.del(SYNC_LOCK_KEY);
      }
    } catch (err) {
      console.warn('Failed to release sync lock:', err);
    }
  }
}

async function writeSyncLog(
  supabase: SupabaseClient,
  entry: {
    table_name: string;
    operation_type: string;
    status: 'SUCCESS' | 'ERROR';
    record_id?: string | null;
    error_message?: string | null;
  }
): Promise<void> {
  try {
    // neo4j_sync_logs.record_id is typed as uuid in Postgres, whereas entity IDs may be prefixed strings (e.g. btl-...).
    const safeUuid = entry.record_id && UUID_RE.test(entry.record_id) ? entry.record_id : null;
    const note = !safeUuid && entry.record_id ? `target=${entry.record_id}` : null;
    const combinedMessage = [entry.error_message, note].filter(Boolean).join(' | ') || null;

    const { error } = await supabase.from('neo4j_sync_logs').insert({
      table_name: entry.table_name,
      operation_type: entry.operation_type,
      status: entry.status,
      record_id: safeUuid,
      error_message: combinedMessage,
    });
    if (error) {
      console.warn('Failed to write neo4j_sync_logs row:', error.message);
    }
  } catch (err) {
    console.warn('Failed to write neo4j_sync_logs row:', err);
  }
}

async function refreshVisualizationCache(): Promise<boolean> {
  await invalidateFreshGraphCache();
  const res = await fetchGraphDataForVisualization({ bypassFreshCache: true });
  return Boolean(res.success && !res.isStale);
}

function buildCombatEdgesForBattle(
  battle: Pick<BattleRow, 'id' | 'winner'>,
  participants: ParticipantRow[],
  emceesMap: Map<string, Pick<EmceeRow, 'id' | 'stage_name' | 'slug'>>,
  teamsMap: Map<string, TeamSpec>,
  combatantViewsMap: Map<string, number>,
  battleViews: number
): { edges: CombatEdgeSpec[]; guestSkipped: number } {
  const sidesMap = new Map<string, ParticipantRow[]>();
  let guestSkipped = 0;

  for (const p of participants) {
    if (!p.team_side) continue;
    if (!p.emcee_id) {
      guestSkipped++;
      continue;
    }
    if (!sidesMap.has(p.team_side)) {
      sidesMap.set(p.team_side, []);
    }
    sidesMap.get(p.team_side)!.push(p);
  }

  const combatantIds = new Map<string, string>();
  for (const [sideName, sideMembers] of sidesMap.entries()) {
    if (sideMembers.length === 1) {
      const emceeId = sideMembers[0].emcee_id;
      if (emceeId && emceesMap.has(emceeId)) {
        combatantIds.set(sideName, emceeId);
        combatantViewsMap.set(emceeId, (combatantViewsMap.get(emceeId) || 0) + battleViews);
      }
      continue;
    }

    const sortedMembers = sideMembers
      .map((p) => (p.emcee_id ? emceesMap.get(p.emcee_id) : undefined))
      .filter((m): m is Pick<EmceeRow, 'id' | 'stage_name' | 'slug'> => Boolean(m))
      .sort((a, b) => a.id.localeCompare(b.id));

    if (sortedMembers.length === 0) continue;

    if (sortedMembers.length === 1) {
      const emceeId = sortedMembers[0].id;
      combatantIds.set(sideName, emceeId);
      combatantViewsMap.set(emceeId, (combatantViewsMap.get(emceeId) || 0) + battleViews);
      continue;
    }

    const memberIds = sortedMembers.map((m) => m.id);
    const teamId = `team_${memberIds.join('_')}`;

    if (!teamsMap.has(teamId)) {
      teamsMap.set(teamId, {
        id: teamId,
        stage_name: sortedMembers.map((m) => m.stage_name || 'Unknown').join(' & '),
        slug: sortedMembers.map((m) => m.slug || m.id).join('-and-'),
        memberIds,
      });
    }

    combatantIds.set(sideName, teamId);
    combatantViewsMap.set(teamId, (combatantViewsMap.get(teamId) || 0) + battleViews);
    for (const mId of memberIds) {
      combatantViewsMap.set(mId, (combatantViewsMap.get(mId) || 0) + battleViews);
    }
  }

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

function buildEmceeProps(row: EmceeRow, totalViews: number) {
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

function unwrapFirst<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? value[0] ?? null : value;
}

function extractEventLeagues(row: EventRow): {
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

function extractBattleFallbackLeagues(row: BattleRow): { leagueIds: string[]; leagueNames: string[] } {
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

function buildBattleProps(row: BattleRow) {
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

function buildEventProps(row: EventRow) {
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

async function mergeTeamsAndMembers(session: Session, teams: TeamSpec[], combatantViewsMap: Map<string, number>) {
  for (const batch of chunkArray(teams, BATCH_SIZE)) {
    const teamRows = batch.map((team) => ({
      id: team.id,
      props: {
        id: team.id,
        stage_name: team.stage_name,
        slug: team.slug,
        status: 'published',
        total_views: combatantViewsMap.get(team.id) || 0,
        avatar_url: null,
        hometown: null,
        is_team: true,
      },
    }));

    await session.executeWrite((tx) =>
      tx.run(
        `
        UNWIND $rows AS row
        MERGE (t:Emcee:Team {id: row.id})
        SET t += row.props
        `,
        { rows: teamRows }
      )
    );

    const memberLinks = batch.flatMap((team) =>
      team.memberIds.map((memberId) => ({ memberId, teamId: team.id }))
    );

    if (memberLinks.length > 0) {
      await session.executeWrite((tx) =>
        tx.run(
          `
          UNWIND $rows AS row
          MATCH (m:Emcee {id: row.memberId}), (t:Emcee:Team {id: row.teamId})
          MERGE (m)-[:MEMBER_OF]->(t)
          `,
          { rows: memberLinks }
        )
      );
    }
  }
}

async function computeCombatantViewsFromSupabase(
  supabase: SupabaseClient,
  combatantIds: string[]
): Promise<Map<string, number>> {
  const viewsByCombatant = new Map<string, number>();
  const neededEmcees = new Set<string>();

  for (const cid of combatantIds) {
    viewsByCombatant.set(cid, 0);
    if (cid.startsWith('team_')) {
      for (const mId of cid.slice('team_'.length).split('_')) {
        if (mId) neededEmcees.add(mId);
      }
    } else {
      neededEmcees.add(cid);
    }
  }

  if (neededEmcees.size === 0) return viewsByCombatant;

  const { data: relatedParts, error: partErr } = await supabase
    .from('battle_participants')
    .select('battle_id')
    .in('emcee_id', Array.from(neededEmcees));

  if (partErr) {
    throw new Error(`Failed to fetch participant battles for view calculation: ${partErr.message}`);
  }

  const battleIds = Array.from(
    new Set((relatedParts ?? []).map((p: { battle_id: string }) => p.battle_id).filter(Boolean))
  );
  if (battleIds.length === 0) return viewsByCombatant;

  const [{ data: battlesData, error: bErr }, { data: allPartsData, error: apErr }] = await Promise.all([
    supabase.from('battles').select('id, view_count').in('id', battleIds),
    supabase
      .from('battle_participants')
      .select('battle_id, emcee_id, team_side')
      .in('battle_id', battleIds),
  ]);

  if (bErr) throw new Error(`Failed to fetch battle views: ${bErr.message}`);
  if (apErr) throw new Error(`Failed to fetch battle sides for view calculation: ${apErr.message}`);

  const battleViewsMap = new Map<string, number>();
  for (const b of battlesData ?? []) {
    battleViewsMap.set(b.id, Number(b.view_count) || 0);
  }

  const partsByBattle = new Map<string, Array<{ emcee_id: string | null; team_side: string | null }>>();
  for (const p of allPartsData ?? []) {
    if (!partsByBattle.has(p.battle_id)) partsByBattle.set(p.battle_id, []);
    partsByBattle.get(p.battle_id)!.push(p);
  }

  for (const [bId, bParts] of partsByBattle.entries()) {
    const bViews = battleViewsMap.get(bId) || 0;
    const sides = new Map<string, string[]>();
    for (const p of bParts) {
      if (!p.team_side || !p.emcee_id) continue;
      if (!sides.has(p.team_side)) sides.set(p.team_side, []);
      sides.get(p.team_side)!.push(p.emcee_id);
    }

    for (const memberIds of sides.values()) {
      const sorted = [...memberIds].sort((a, b) => a.localeCompare(b));
      if (sorted.length === 1) {
        const eid = sorted[0];
        if (viewsByCombatant.has(eid)) {
          viewsByCombatant.set(eid, (viewsByCombatant.get(eid) || 0) + bViews);
        }
      } else if (sorted.length > 1) {
        const teamId = `team_${sorted.join('_')}`;
        if (viewsByCombatant.has(teamId)) {
          viewsByCombatant.set(teamId, (viewsByCombatant.get(teamId) || 0) + bViews);
        }
        for (const eid of sorted) {
          if (viewsByCombatant.has(eid)) {
            viewsByCombatant.set(eid, (viewsByCombatant.get(eid) || 0) + bViews);
          }
        }
      }
    }
  }

  return viewsByCombatant;
}

/**
 * Performs an idempotent, batched full reconciliation from Supabase PostgreSQL to Neo4j AuraDB.
 * Uses UNWIND MERGE + diff-based pruning (preserving :KeepAlive) instead of wiping the graph first.
 */
export async function syncAllFromSupabase(options?: { publishedOnly?: boolean }): Promise<FullSyncSummary> {
  const startMs = Date.now();
  const publishedOnly = options?.publishedOnly ?? true;

  let supabase: SupabaseClient;
  try {
    ({ supabase } = requireClients());
  } catch (err) {
    return {
      ok: false,
      durationMs: Date.now() - startMs,
      emceesSynced: 0,
      teamsSynced: 0,
      eventsSynced: 0,
      battlesSynced: 0,
      edgesMerged: 0,
      edgesRemoved: 0,
      nodesPruned: 0,
      guestParticipantsSkipped: 0,
      cacheRefreshed: false,
      error: err instanceof Error ? err.message : 'Configuration error',
    };
  }

  try {
    return await withSyncLock(async () => {
      const [emcees, events, battles, participants] = await Promise.all([
        fetchAllRows<EmceeRow>(
          supabase,
          'emcees',
          'id, stage_name, created_at, gender_identity, slug, status, updated_at, hometown, bio_markdown, avatar_id, avatar:avatar_id(public_url)',
          publishedOnly
        ),
        fetchAllRows<EventRow>(
          supabase,
          'events',
          EVENTS_SELECT,
          publishedOnly
        ),
        fetchAllRows<BattleRow>(supabase, 'battles', BATTLES_SELECT, publishedOnly),
        fetchAllRows<ParticipantRow>(
          supabase,
          'battle_participants',
          'id, battle_id, emcee_id, guest_name, team_side, is_unofficial'
        ),
      ]);

      if (emcees.length === 0 || battles.length === 0) {
        throw new Error(
          `Safety abort: Supabase returned ${emcees.length} emcees and ${battles.length} battles. Refusing to prune Neo4j.`
        );
      }

      const emceesMap = new Map(emcees.map((e) => [e.id, e]));
      const eventIdsSet = new Set(events.map((e) => e.id));
      const participantsByBattle = new Map<string, ParticipantRow[]>();

      for (const p of participants) {
        if (!participantsByBattle.has(p.battle_id)) {
          participantsByBattle.set(p.battle_id, []);
        }
        participantsByBattle.get(p.battle_id)!.push(p);
      }

      const teamsMap = new Map<string, TeamSpec>();
      const combatantViewsMap = new Map<string, number>();
      const desiredEdges: CombatEdgeSpec[] = [];
      let guestParticipantsSkipped = 0;

      for (const battle of battles) {
        const bParts = participantsByBattle.get(battle.id) ?? [];
        const battleViews = Number(battle.view_count) || 0;
        const { edges, guestSkipped } = buildCombatEdgesForBattle(
          battle,
          bParts,
          emceesMap,
          teamsMap,
          combatantViewsMap,
          battleViews
        );
        desiredEdges.push(...edges);
        guestParticipantsSkipped += guestSkipped;
      }

      const teams = Array.from(teamsMap.values());
      const session = getNeo4jSession('WRITE');
      let edgesMerged = 0;
      let edgesRemoved = 0;
      let nodesPruned = 0;

      try {
        // 1. Merge Emcee nodes
        for (const batch of chunkArray(emcees, BATCH_SIZE)) {
          const rows = batch.map((row) => ({
            id: row.id,
            props: buildEmceeProps(row, combatantViewsMap.get(row.id) || 0),
          }));
          await session.executeWrite((tx) =>
            tx.run(
              `
              UNWIND $rows AS row
              MERGE (e:Emcee {id: row.id})
              SET e += row.props
              `,
              { rows }
            )
          );
        }

        // 2. Merge Team nodes and MEMBER_OF links
        await mergeTeamsAndMembers(session, teams, combatantViewsMap);

        // 3. Merge Event nodes
        for (const batch of chunkArray(events, BATCH_SIZE)) {
          const rows = batch.map((row) => ({
            id: row.id,
            props: buildEventProps(row),
          }));
          await session.executeWrite((tx) =>
            tx.run(
              `
              UNWIND $rows AS row
              MERGE (ev:Event {id: row.id})
              SET ev += row.props
              `,
              { rows }
            )
          );
        }

        // 4. Merge Battle nodes and HELD_AT links
        for (const batch of chunkArray(battles, BATCH_SIZE)) {
          const rows = batch.map((row) => ({
            id: row.id,
            props: buildBattleProps(row),
          }));
          await session.executeWrite((tx) =>
            tx.run(
              `
              UNWIND $rows AS row
              MERGE (b:Battle {id: row.id})
              SET b += row.props
              `,
              { rows }
            )
          );

          const heldAtRows = batch
            .filter((b) => b.event_id && eventIdsSet.has(b.event_id))
            .map((b) => ({ battleId: b.id, eventId: b.event_id! }));

          if (heldAtRows.length > 0) {
            await session.executeWrite((tx) =>
              tx.run(
                `
                UNWIND $rows AS row
                MATCH (b:Battle {id: row.battleId}), (ev:Event {id: row.eventId})
                MERGE (b)-[:HELD_AT]->(ev)
                `,
                { rows: heldAtRows }
              )
            );
          }
        }

        // Remove stale HELD_AT edges if event_id changed or was cleared
        await session.executeWrite((tx) =>
          tx.run(`
            MATCH (b:Battle)-[r:HELD_AT]->(ev:Event)
            WHERE b.event_id IS NULL OR ev.id <> b.event_id
            DELETE r
          `)
        );

        // 5. Diff and reconcile DEFEATED / BATTLED edges
        const existingEdgesRes = await session.executeRead((tx) =>
          tx.run(`
            MATCH (s:Emcee)-[r:DEFEATED|BATTLED]->(t:Emcee)
            RETURN s.id AS sourceId, t.id AS targetId, type(r) AS type, r.battle_id AS battleId
          `)
        );

        const edgeKey = (e: CombatEdgeSpec) => `${e.sourceId}|${e.targetId}|${e.type}|${e.battleId}`;
        const desiredEdgeMap = new Map<string, CombatEdgeSpec>();
        for (const edge of desiredEdges) {
          desiredEdgeMap.set(edgeKey(edge), edge);
        }

        const existingEdgeKeys = new Set<string>();
        const staleEdges: Array<{ sourceId: string; targetId: string; type: string; battleId: string | null }> = [];

        for (const rec of existingEdgesRes.records) {
          const sourceId = rec.get('sourceId') as string;
          const targetId = rec.get('targetId') as string;
          const type = rec.get('type') as 'DEFEATED' | 'BATTLED';
          const battleId = (rec.get('battleId') as string | null) ?? null;

          if (!battleId) {
            staleEdges.push({ sourceId, targetId, type, battleId: null });
            continue;
          }
          const k = `${sourceId}|${targetId}|${type}|${battleId}`;
          if (desiredEdgeMap.has(k)) {
            existingEdgeKeys.add(k);
          } else {
            staleEdges.push({ sourceId, targetId, type, battleId });
          }
        }

        const staleWithBattle = staleEdges.filter((e) => e.battleId !== null);
        for (const batch of chunkArray(staleWithBattle, BATCH_SIZE)) {
          await session.executeWrite((tx) =>
            tx.run(
              `
              UNWIND $rows AS row
              MATCH (s:Emcee {id: row.sourceId})-[r:DEFEATED|BATTLED {battle_id: row.battleId}]->(t:Emcee {id: row.targetId})
              WHERE type(r) = row.type
              DELETE r
              `,
              { rows: batch }
            )
          );
          edgesRemoved += batch.length;
        }

        if (staleEdges.some((e) => e.battleId === null)) {
          const nullRes = await session.executeWrite((tx) =>
            tx.run(`
              MATCH (:Emcee)-[r:DEFEATED|BATTLED]->(:Emcee)
              WHERE r.battle_id IS NULL
              DELETE r
              RETURN count(r) AS deleted
            `)
          );
          edgesRemoved += toJsNumber(nullRes.records[0]?.get('deleted'));
        }

        const missingDefeated = desiredEdges.filter(
          (e) => e.type === 'DEFEATED' && !existingEdgeKeys.has(edgeKey(e))
        );
        const missingBattled = desiredEdges.filter(
          (e) => e.type === 'BATTLED' && !existingEdgeKeys.has(edgeKey(e))
        );

        for (const batch of chunkArray(missingDefeated, BATCH_SIZE)) {
          await session.executeWrite((tx) =>
            tx.run(
              `
              UNWIND $rows AS row
              MATCH (s:Emcee {id: row.sourceId}), (t:Emcee {id: row.targetId})
              MERGE (s)-[:DEFEATED {battle_id: row.battleId}]->(t)
              `,
              { rows: batch }
            )
          );
          edgesMerged += batch.length;
        }

        for (const batch of chunkArray(missingBattled, BATCH_SIZE)) {
          await session.executeWrite((tx) =>
            tx.run(
              `
              UNWIND $rows AS row
              MATCH (s:Emcee {id: row.sourceId}), (t:Emcee {id: row.targetId})
              MERGE (s)-[:BATTLED {battle_id: row.battleId}]->(t)
              `,
              { rows: batch }
            )
          );
          edgesMerged += batch.length;
        }

        // 6. Prune stale nodes removed from Supabase (never touching :KeepAlive)
        const validEmceeIds = emcees.map((e) => e.id);
        const validTeamIds = teams.map((t) => t.id);
        const validBattleIds = battles.map((b) => b.id);
        const validEventIds = events.map((ev) => ev.id);

        const pruneQueries = [
          {
            query: `
              MATCH (e:Emcee)
              WHERE NOT e:Team AND NOT e:KeepAlive AND NOT e.id IN $ids
              DETACH DELETE e
              RETURN count(e) AS deleted
            `,
            ids: validEmceeIds,
          },
          {
            query: `
              MATCH (t:Team)
              WHERE NOT t:KeepAlive AND NOT t.id IN $ids
              DETACH DELETE t
              RETURN count(t) AS deleted
            `,
            ids: validTeamIds,
          },
          {
            query: `
              MATCH (b:Battle)
              WHERE NOT b:KeepAlive AND NOT b.id IN $ids
              DETACH DELETE b
              RETURN count(b) AS deleted
            `,
            ids: validBattleIds,
          },
          {
            query: `
              MATCH (ev:Event)
              WHERE NOT ev:KeepAlive AND NOT ev.id IN $ids
              DETACH DELETE ev
              RETURN count(ev) AS deleted
            `,
            ids: validEventIds,
          },
        ];

        for (const pq of pruneQueries) {
          const res = await session.executeWrite((tx) => tx.run(pq.query, { ids: pq.ids }));
          nodesPruned += toJsNumber(res.records[0]?.get('deleted'));
        }
      } finally {
        await session.close();
      }

      await writeSyncLog(supabase, {
        table_name: 'ALL',
        operation_type: 'FULL_SYNC',
        status: 'SUCCESS',
      });

      const cacheRefreshed = await refreshVisualizationCache();

      return {
        ok: true,
        durationMs: Date.now() - startMs,
        emceesSynced: emcees.length,
        teamsSynced: teams.length,
        eventsSynced: events.length,
        battlesSynced: battles.length,
        edgesMerged,
        edgesRemoved,
        nodesPruned,
        guestParticipantsSkipped,
        cacheRefreshed,
      };
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Full sync failed';
    await writeSyncLog(supabase, {
      table_name: 'ALL',
      operation_type: 'FULL_SYNC',
      status: 'ERROR',
      error_message: message,
    });
    return {
      ok: false,
      durationMs: Date.now() - startMs,
      emceesSynced: 0,
      teamsSynced: 0,
      eventsSynced: 0,
      battlesSynced: 0,
      edgesMerged: 0,
      edgesRemoved: 0,
      nodesPruned: 0,
      guestParticipantsSkipped: 0,
      cacheRefreshed: false,
      error: message,
    };
  }
}

/**
 * Refreshes Battle.view_count and Emcee/Team.total_views in Neo4j from Supabase
 * (necessary because battles.view_count is a computed column and does not fire DB triggers).
 */
export async function refreshAllViewCounts(): Promise<ViewRefreshSummary> {
  const startMs = Date.now();
  let supabase: SupabaseClient;
  try {
    ({ supabase } = requireClients());
  } catch (err) {
    return {
      ok: false,
      durationMs: Date.now() - startMs,
      battlesUpdated: 0,
      combatantsUpdated: 0,
      cacheRefreshed: false,
      error: err instanceof Error ? err.message : 'Configuration error',
    };
  }

  try {
    return await withSyncLock(async () => {
      const [battles, participants] = await Promise.all([
        fetchAllRows<{ id: string; view_count: number | null }>(supabase, 'battles', 'id, view_count'),
        fetchAllRows<{ battle_id: string; emcee_id: string | null; team_side: string | null }>(
          supabase,
          'battle_participants',
          'battle_id, emcee_id, team_side'
        ),
      ]);

      const battleViewsMap = new Map<string, number>();
      for (const b of battles) {
        battleViewsMap.set(b.id, Number(b.view_count) || 0);
      }

      const partsByBattle = new Map<string, Array<{ emcee_id: string | null; team_side: string | null }>>();
      for (const p of participants) {
        if (!partsByBattle.has(p.battle_id)) partsByBattle.set(p.battle_id, []);
        partsByBattle.get(p.battle_id)!.push(p);
      }

      const combatantViews = new Map<string, number>();
      for (const [battleId, bParts] of partsByBattle.entries()) {
        const bViews = battleViewsMap.get(battleId) || 0;
        const sides = new Map<string, string[]>();
        for (const p of bParts) {
          if (!p.team_side || !p.emcee_id) continue;
          if (!sides.has(p.team_side)) sides.set(p.team_side, []);
          sides.get(p.team_side)!.push(p.emcee_id);
        }

        for (const memberIds of sides.values()) {
          const sorted = [...memberIds].sort((a, b) => a.localeCompare(b));
          if (sorted.length === 1) {
            const eid = sorted[0];
            combatantViews.set(eid, (combatantViews.get(eid) || 0) + bViews);
          } else if (sorted.length > 1) {
            const teamId = `team_${sorted.join('_')}`;
            combatantViews.set(teamId, (combatantViews.get(teamId) || 0) + bViews);
            for (const eid of sorted) {
              combatantViews.set(eid, (combatantViews.get(eid) || 0) + bViews);
            }
          }
        }
      }

      const session = getNeo4jSession('WRITE');
      try {
        const battleRows = battles.map((b) => ({ id: b.id, view_count: Number(b.view_count) || 0 }));
        for (const batch of chunkArray(battleRows, BATCH_SIZE)) {
          await session.executeWrite((tx) =>
            tx.run(
              `
              UNWIND $rows AS row
              MATCH (b:Battle {id: row.id})
              SET b.view_count = row.view_count
              `,
              { rows: batch }
            )
          );
        }

        const combatantRows = Array.from(combatantViews.entries()).map(([id, total_views]) => ({
          id,
          total_views,
        }));
        for (const batch of chunkArray(combatantRows, BATCH_SIZE)) {
          await session.executeWrite((tx) =>
            tx.run(
              `
              UNWIND $rows AS row
              MATCH (e:Emcee {id: row.id})
              SET e.total_views = row.total_views
              `,
              { rows: batch }
            )
          );
        }

        await writeSyncLog(supabase, {
          table_name: 'battles',
          operation_type: 'REFRESH_VIEWS',
          status: 'SUCCESS',
        });

        const cacheRefreshed = await refreshVisualizationCache();

        return {
          ok: true,
          durationMs: Date.now() - startMs,
          battlesUpdated: battleRows.length,
          combatantsUpdated: combatantRows.length,
          cacheRefreshed,
        };
      } finally {
        await session.close();
      }
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'View refresh failed';
    await writeSyncLog(supabase, {
      table_name: 'battles',
      operation_type: 'REFRESH_VIEWS',
      status: 'ERROR',
      error_message: message,
    });
    return {
      ok: false,
      durationMs: Date.now() - startMs,
      battlesUpdated: 0,
      combatantsUpdated: 0,
      cacheRefreshed: false,
      error: message,
    };
  }
}

/** Syncs a single Battle (by UUID or slug) and all affected edges, teams, and view totals. */
export async function syncSingleBattle(battleIdOrSlug: string): Promise<TargetedSyncSummary> {
  const startMs = Date.now();
  const target = battleIdOrSlug.trim();
  if (!target) {
    return {
      ok: false,
      entityType: 'battle',
      entityId: '',
      label: '',
      action: 'upserted',
      durationMs: 0,
      cacheRefreshed: false,
      error: 'Battle ID or slug is required',
    };
  }

  let supabase: SupabaseClient;
  try {
    ({ supabase } = requireClients());
  } catch (err) {
    return {
      ok: false,
      entityType: 'battle',
      entityId: target,
      label: target,
      action: 'upserted',
      durationMs: Date.now() - startMs,
      cacheRefreshed: false,
      error: err instanceof Error ? err.message : 'Configuration error',
    };
  }

  try {
    return await withSyncLock(async () => {
      const battle = await findRecordByIdOrSlug<BattleRow>(supabase, 'battles', BATTLES_SELECT, target);

      const session = getNeo4jSession('WRITE');
      try {
        if (!battle) {
          const existing = await session.executeRead((tx) =>
            tx.run(`MATCH (b:Battle {id: $id}) RETURN b.id AS id LIMIT 1`, { id: target })
          );
          if (existing.records.length > 0) {
            await session.executeWrite(async (tx) => {
              await tx.run(
                `MATCH (:Emcee)-[r:DEFEATED|BATTLED {battle_id: $id}]-(:Emcee) DELETE r`,
                { id: target }
              );
              await tx.run(`MATCH (b:Battle {id: $id}) DETACH DELETE b`, { id: target });
            });
            await writeSyncLog(supabase, {
              table_name: 'battles',
              operation_type: 'SYNC_BATTLE_DELETE',
              status: 'SUCCESS',
              record_id: target,
            });
            const cacheRefreshed = await refreshVisualizationCache();
            return {
              ok: true,
              entityType: 'battle',
              entityId: target,
              label: target,
              action: 'deleted',
              durationMs: Date.now() - startMs,
              cacheRefreshed,
            };
          }
          throw new Error(`Battle not found for id or slug "${target}"`);
        }

        const { data: participants, error: pErr } = await supabase
          .from('battle_participants')
          .select('id, battle_id, emcee_id, guest_name, team_side, is_unofficial')
          .eq('battle_id', battle.id);

        if (pErr) throw new Error(`Failed to fetch participants: ${pErr.message}`);

        const participantRows = (participants ?? []) as ParticipantRow[];
        const emceeIds = Array.from(
          new Set(participantRows.map((p) => p.emcee_id).filter((id): id is string => Boolean(id)))
        );

        const [emceesRes, eventRes] = await Promise.all([
          emceeIds.length > 0
            ? supabase
                .from('emcees')
                .select(
                  'id, stage_name, created_at, gender_identity, slug, status, updated_at, hometown, bio_markdown, avatar_id, avatar:avatar_id(public_url)'
                )
                .in('id', emceeIds)
            : Promise.resolve({ data: [], error: null }),
          battle.event_id
            ? supabase
                .from('events')
                .select(EVENTS_SELECT)
                .eq('id', battle.event_id)
                .maybeSingle<EventRow>()
            : Promise.resolve({ data: null, error: null }),
        ]);

        if (emceesRes.error) throw new Error(`Failed to fetch emcees: ${emceesRes.error.message}`);
        if (eventRes.error) throw new Error(`Failed to fetch event: ${eventRes.error.message}`);

        const emceesList = (emceesRes.data ?? []) as EmceeRow[];
        const emceesMap = new Map(emceesList.map((e) => [e.id, e]));
        const teamsMap = new Map<string, TeamSpec>();
        const dummyViews = new Map<string, number>();

        const { edges } = buildCombatEdgesForBattle(
          battle,
          participantRows,
          emceesMap,
          teamsMap,
          dummyViews,
          Number(battle.view_count) || 0
        );

        const affectedCombatants = Array.from(
          new Set([...emceeIds, ...Array.from(teamsMap.keys())])
        );
        const computedViews = await computeCombatantViewsFromSupabase(supabase, affectedCombatants);

        if (eventRes.data) {
          await session.executeWrite((tx) =>
            tx.run(
              `MERGE (ev:Event {id: $id}) SET ev += $props`,
              { id: eventRes.data!.id, props: buildEventProps(eventRes.data!) }
            )
          );
        }

        if (emceesList.length > 0) {
          await session.executeWrite((tx) =>
            tx.run(
              `
              UNWIND $rows AS row
              MERGE (e:Emcee {id: row.id})
              SET e += row.props
              `,
              {
                rows: emceesList.map((e) => ({
                  id: e.id,
                  props: buildEmceeProps(e, computedViews.get(e.id) || 0),
                })),
              }
            )
          );
        }

        await mergeTeamsAndMembers(session, Array.from(teamsMap.values()), computedViews);

        await session.executeWrite(async (tx) => {
          await tx.run(
            `MERGE (b:Battle {id: $id}) SET b += $props`,
            { id: battle.id, props: buildBattleProps(battle) }
          );

          await tx.run(
            `
            MATCH (b:Battle {id: $battleId})-[r:HELD_AT]->(ev:Event)
            WHERE $eventId IS NULL OR ev.id <> $eventId
            DELETE r
            `,
            { battleId: battle.id, eventId: battle.event_id ?? null }
          );

          if (eventRes.data) {
            await tx.run(
              `
              MATCH (b:Battle {id: $battleId}), (ev:Event {id: $eventId})
              MERGE (b)-[:HELD_AT]->(ev)
              `,
              { battleId: battle.id, eventId: eventRes.data.id }
            );
          }

          await tx.run(
            `MATCH (:Emcee)-[r:DEFEATED|BATTLED {battle_id: $battleId}]->(:Emcee) DELETE r`,
            { battleId: battle.id }
          );

          const defeated = edges.filter((e) => e.type === 'DEFEATED');
          const battled = edges.filter((e) => e.type === 'BATTLED');

          if (defeated.length > 0) {
            await tx.run(
              `
              UNWIND $rows AS row
              MATCH (s:Emcee {id: row.sourceId}), (t:Emcee {id: row.targetId})
              MERGE (s)-[:DEFEATED {battle_id: row.battleId}]->(t)
              `,
              { rows: defeated }
            );
          }
          if (battled.length > 0) {
            await tx.run(
              `
              UNWIND $rows AS row
              MATCH (s:Emcee {id: row.sourceId}), (t:Emcee {id: row.targetId})
              MERGE (s)-[:BATTLED {battle_id: row.battleId}]->(t)
              `,
              { rows: battled }
            );
          }
        });

        await writeSyncLog(supabase, {
          table_name: 'battles',
          operation_type: 'SYNC_BATTLE',
          status: 'SUCCESS',
          record_id: battle.id,
        });

        const cacheRefreshed = await refreshVisualizationCache();

        return {
          ok: true,
          entityType: 'battle',
          entityId: battle.id,
          label: battle.name || battle.slug || battle.id,
          action: 'upserted',
          durationMs: Date.now() - startMs,
          cacheRefreshed,
        };
      } finally {
        await session.close();
      }
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Targeted battle sync failed';
    await writeSyncLog(supabase, {
      table_name: 'battles',
      operation_type: 'SYNC_BATTLE',
      status: 'ERROR',
      record_id: target,
      error_message: message,
    });
    return {
      ok: false,
      entityType: 'battle',
      entityId: target,
      label: target,
      action: 'upserted',
      durationMs: Date.now() - startMs,
      cacheRefreshed: false,
      error: message,
    };
  }
}

/** Syncs a single Emcee (by UUID or slug) including avatar URL and total_views. */
export async function syncSingleEmcee(emceeIdOrSlug: string): Promise<TargetedSyncSummary> {
  const startMs = Date.now();
  const target = emceeIdOrSlug.trim();
  if (!target) {
    return {
      ok: false,
      entityType: 'emcee',
      entityId: '',
      label: '',
      action: 'upserted',
      durationMs: 0,
      cacheRefreshed: false,
      error: 'Emcee ID or slug is required',
    };
  }

  let supabase: SupabaseClient;
  try {
    ({ supabase } = requireClients());
  } catch (err) {
    return {
      ok: false,
      entityType: 'emcee',
      entityId: target,
      label: target,
      action: 'upserted',
      durationMs: Date.now() - startMs,
      cacheRefreshed: false,
      error: err instanceof Error ? err.message : 'Configuration error',
    };
  }

  try {
    return await withSyncLock(async () => {
      const emcee = await findRecordByIdOrSlug<EmceeRow>(
        supabase,
        'emcees',
        'id, stage_name, created_at, gender_identity, slug, status, updated_at, hometown, bio_markdown, avatar_id, avatar:avatar_id(public_url)',
        target
      );

      const session = getNeo4jSession('WRITE');
      try {
        if (!emcee) {
          const existing = await session.executeRead((tx) =>
            tx.run(`MATCH (e:Emcee {id: $id}) WHERE NOT e:Team RETURN e.id AS id LIMIT 1`, { id: target })
          );
          if (existing.records.length > 0) {
            await session.executeWrite((tx) =>
              tx.run(`MATCH (e:Emcee {id: $id}) WHERE NOT e:Team DETACH DELETE e`, { id: target })
            );
            await writeSyncLog(supabase, {
              table_name: 'emcees',
              operation_type: 'SYNC_EMCEE_DELETE',
              status: 'SUCCESS',
              record_id: target,
            });
            const cacheRefreshed = await refreshVisualizationCache();
            return {
              ok: true,
              entityType: 'emcee',
              entityId: target,
              label: target,
              action: 'deleted',
              durationMs: Date.now() - startMs,
              cacheRefreshed,
            };
          }
          throw new Error(`Emcee not found for id or slug "${target}"`);
        }

        const viewsMap = await computeCombatantViewsFromSupabase(supabase, [emcee.id]);
        const props = buildEmceeProps(emcee, viewsMap.get(emcee.id) || 0);

        await session.executeWrite((tx) =>
          tx.run(`MERGE (e:Emcee {id: $id}) SET e += $props`, { id: emcee.id, props })
        );

        await writeSyncLog(supabase, {
          table_name: 'emcees',
          operation_type: 'SYNC_EMCEE',
          status: 'SUCCESS',
          record_id: emcee.id,
        });

        const cacheRefreshed = await refreshVisualizationCache();

        return {
          ok: true,
          entityType: 'emcee',
          entityId: emcee.id,
          label: emcee.stage_name || emcee.slug || emcee.id,
          action: 'upserted',
          durationMs: Date.now() - startMs,
          cacheRefreshed,
        };
      } finally {
        await session.close();
      }
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Targeted emcee sync failed';
    await writeSyncLog(supabase, {
      table_name: 'emcees',
      operation_type: 'SYNC_EMCEE',
      status: 'ERROR',
      record_id: target,
      error_message: message,
    });
    return {
      ok: false,
      entityType: 'emcee',
      entityId: target,
      label: target,
      action: 'upserted',
      durationMs: Date.now() - startMs,
      cacheRefreshed: false,
      error: message,
    };
  }
}

/** Syncs a single Event (by UUID or slug). */
export async function syncSingleEvent(eventIdOrSlug: string): Promise<TargetedSyncSummary> {
  const startMs = Date.now();
  const target = eventIdOrSlug.trim();
  if (!target) {
    return {
      ok: false,
      entityType: 'event',
      entityId: '',
      label: '',
      action: 'upserted',
      durationMs: 0,
      cacheRefreshed: false,
      error: 'Event ID or slug is required',
    };
  }

  let supabase: SupabaseClient;
  try {
    ({ supabase } = requireClients());
  } catch (err) {
    return {
      ok: false,
      entityType: 'event',
      entityId: target,
      label: target,
      action: 'upserted',
      durationMs: Date.now() - startMs,
      cacheRefreshed: false,
      error: err instanceof Error ? err.message : 'Configuration error',
    };
  }

  try {
    return await withSyncLock(async () => {
      const ev = await findRecordByIdOrSlug<EventRow>(
        supabase,
        'events',
        EVENTS_SELECT,
        target
      );

      const session = getNeo4jSession('WRITE');
      try {
        if (!ev) {
          const existing = await session.executeRead((tx) =>
            tx.run(`MATCH (ev:Event {id: $id}) RETURN ev.id AS id LIMIT 1`, { id: target })
          );
          if (existing.records.length > 0) {
            await session.executeWrite((tx) =>
              tx.run(`MATCH (ev:Event {id: $id}) DETACH DELETE ev`, { id: target })
            );
            await writeSyncLog(supabase, {
              table_name: 'events',
              operation_type: 'SYNC_EVENT_DELETE',
              status: 'SUCCESS',
              record_id: target,
            });
            const cacheRefreshed = await refreshVisualizationCache();
            return {
              ok: true,
              entityType: 'event',
              entityId: target,
              label: target,
              action: 'deleted',
              durationMs: Date.now() - startMs,
              cacheRefreshed,
            };
          }
          throw new Error(`Event not found for id or slug "${target}"`);
        }

        await session.executeWrite((tx) =>
          tx.run(`MERGE (ev:Event {id: $id}) SET ev += $props`, {
            id: ev.id,
            props: buildEventProps(ev),
          })
        );

        await writeSyncLog(supabase, {
          table_name: 'events',
          operation_type: 'SYNC_EVENT',
          status: 'SUCCESS',
          record_id: ev.id,
        });

        const cacheRefreshed = await refreshVisualizationCache();

        return {
          ok: true,
          entityType: 'event',
          entityId: ev.id,
          label: ev.event_name || ev.slug || ev.id,
          action: 'upserted',
          durationMs: Date.now() - startMs,
          cacheRefreshed,
        };
      } finally {
        await session.close();
      }
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Targeted event sync failed';
    await writeSyncLog(supabase, {
      table_name: 'events',
      operation_type: 'SYNC_EVENT',
      status: 'ERROR',
      record_id: target,
      error_message: message,
    });
    return {
      ok: false,
      entityType: 'event',
      entityId: target,
      label: target,
      action: 'upserted',
      durationMs: Date.now() - startMs,
      cacheRefreshed: false,
      error: message,
    };
  }
}

/** Compares entity counts and battle metadata completeness between Supabase and Neo4j. */
export async function getSyncDriftReport(): Promise<SyncDriftReport> {
  const checkedAt = new Date().toISOString();
  const supabase = getSupabaseServerClient();

  if (!supabase) {
    return {
      ok: false,
      checkedAt,
      inSync: false,
      supabase: { emcees: 0, battles: 0, events: 0 },
      neo4j: {
        reachable: false,
        emcees: 0,
        teams: 0,
        battles: 0,
        events: 0,
        battlesMissingName: 0,
        battlesMissingViews: 0,
      },
      error: 'Supabase credentials are not configured',
    };
  }

  const [emceesCountRes, battlesCountRes, eventsCountRes, namedBattlesRes] = await Promise.all([
    supabase.from('emcees').select('id', { count: 'exact', head: true }).eq('status', 'published'),
    supabase.from('battles').select('id', { count: 'exact', head: true }).eq('status', 'published'),
    supabase.from('events').select('id', { count: 'exact', head: true }).eq('status', 'published'),
    supabase.from('battles').select('id', { count: 'exact', head: true }).eq('status', 'published').not('name', 'is', null),
  ]);

  const sbEmcees = emceesCountRes.count ?? 0;
  const sbBattles = battlesCountRes.count ?? 0;
  const sbEvents = eventsCountRes.count ?? 0;
  const sbNamedBattles = namedBattlesRes.count ?? 0;

  if (!isNeo4jConfigured()) {
    return {
      ok: false,
      checkedAt,
      inSync: false,
      supabase: { emcees: sbEmcees, battles: sbBattles, events: sbEvents },
      neo4j: {
        reachable: false,
        emcees: 0,
        teams: 0,
        battles: 0,
        events: 0,
        battlesMissingName: 0,
        battlesMissingViews: 0,
        error: 'Neo4j environment variables are not configured',
      },
    };
  }

  const session = getNeo4jSession('READ');
  try {
    const res = await session.executeRead((tx) =>
      tx.run(`
        OPTIONAL MATCH (e:Emcee) WHERE NOT e:Team AND NOT e:KeepAlive
        WITH count(e) AS emcees
        OPTIONAL MATCH (t:Team)
        WITH emcees, count(t) AS teams
        OPTIONAL MATCH (b:Battle)
        WITH emcees, teams, count(b) AS battles,
             sum(CASE WHEN b IS NOT NULL AND b.name IS NULL THEN 1 ELSE 0 END) AS missingName,
             sum(CASE WHEN b IS NOT NULL AND b.view_count IS NULL THEN 1 ELSE 0 END) AS missingViews
        OPTIONAL MATCH (ev:Event)
        RETURN emcees, teams, battles, count(ev) AS events, missingName, missingViews
      `)
    );

    const rec = res.records[0];
    const nEmcees = toJsNumber(rec?.get('emcees'));
    const nTeams = toJsNumber(rec?.get('teams'));
    const nBattles = toJsNumber(rec?.get('battles'));
    const nEvents = toJsNumber(rec?.get('events'));
    const battlesMissingName = toJsNumber(rec?.get('missingName'));
    const battlesMissingViews = toJsNumber(rec?.get('missingViews'));
    const nNamedBattles = Math.max(0, nBattles - battlesMissingName);

    const inSync =
      sbEmcees === nEmcees &&
      sbBattles === nBattles &&
      sbEvents === nEvents &&
      sbNamedBattles === nNamedBattles &&
      battlesMissingViews === 0;

    return {
      ok: true,
      checkedAt,
      inSync,
      supabase: { emcees: sbEmcees, battles: sbBattles, events: sbEvents },
      neo4j: {
        reachable: true,
        emcees: nEmcees,
        teams: nTeams,
        battles: nBattles,
        events: nEvents,
        battlesMissingName,
        battlesMissingViews,
      },
    };
  } catch (err) {
    return {
      ok: false,
      checkedAt,
      inSync: false,
      supabase: { emcees: sbEmcees, battles: sbBattles, events: sbEvents },
      neo4j: {
        reachable: false,
        emcees: 0,
        teams: 0,
        battles: 0,
        events: 0,
        battlesMissingName: 0,
        battlesMissingViews: 0,
        error: err instanceof Error ? err.message : 'Unable to query Neo4j',
      },
    };
  } finally {
    await session.close();
  }
}
