export const BATCH_SIZE = 200;
export const PAGE_SIZE = 1000;

export const EMCEES_SELECT =
  'id, stage_name, created_at, gender_identity, slug, status, updated_at, hometown, bio_markdown, avatar_id, avatar:avatar_id(public_url)';

export const BATTLES_SELECT =
  'id, created_at, slug, name, status, updated_at, match_format, primary_language, vocal_format, host_id, event_id, is_promo, is_tryout, winner, view_count, tournament_battles(tournament:tournaments(organization:organization_id(id, name))), battle_youtube_parts(youtube_video:youtube_video_id(youtube_channel:youtube_channel_id(organization:organization_id(id, name))))';

export const EVENTS_SELECT =
  'id, event_name, year, slug, status, created_at, updated_at, organization_id, organization:organization_id(id, name), event_organizations(organization_id, is_primary, sort_order, organization:organization_id(id, name))';

export const PARTICIPANTS_SELECT =
  'id, battle_id, emcee_id, guest_name, team_side, is_unofficial';

export interface OrgRef {
  id: string;
  name: string | null;
}

export interface EventOrgJoin {
  organization_id: string | null;
  is_primary: boolean | null;
  sort_order: number | null;
  organization?: OrgRef | OrgRef[] | null;
}

export interface EmceeRow {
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

export interface EventRow {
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

export interface BattleRow {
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
    youtube_video?:
      | { youtube_channel?: { organization?: OrgRef | OrgRef[] | null } | Array<{ organization?: OrgRef | OrgRef[] | null }> | null }
      | Array<{ youtube_channel?: { organization?: OrgRef | OrgRef[] | null } | Array<{ organization?: OrgRef | OrgRef[] | null }> | null }>
      | null;
  }> | null;
}

export interface ParticipantRow {
  id: string;
  battle_id: string;
  emcee_id: string | null;
  guest_name: string | null;
  team_side: string | null;
  is_unofficial: boolean | null;
}

export interface TeamSpec {
  id: string;
  stage_name: string;
  slug: string;
  memberIds: string[];
}

export interface CombatEdgeSpec {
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

export interface TargetedSyncOptions {
  /** Skip synchronous 3D layout rebuild so webhook callers can run coalesced background refresh. */
  skipCacheRefresh?: boolean;
  /** Treat absent or unpublished records not in Neo4j as a clean no-op instead of throwing. */
  ignoreMissing?: boolean;
  /** Coalesce concurrent webhooks for the same entity via a Redis dirty flag instead of queuing. */
  coalesceOnLock?: boolean;
}

export interface TargetedSyncSummary {
  ok: boolean;
  entityType: 'battle' | 'emcee' | 'event';
  entityId: string;
  label: string;
  action: 'upserted' | 'deleted' | 'skipped' | 'coalesced';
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
