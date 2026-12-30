'use server'

import { revalidatePath } from 'next/cache';
import {
  formatNeo4jError,
  resetNeo4jDriver,
  toJsNumberOrZero,
  withNeo4jSession,
} from '@/lib/neo4j';
import { getSupabaseServerClient } from '@/lib/supabase-admin';
import { supabase as anonSupabase } from '@/lib/supabase';
import { requireAdminUser } from '@/lib/admin-auth';
import { invalidateFreshGraphCache, readGraphCacheHealth } from '@/lib/graph-cache';
import {
  pingNeo4jKeepAlive,
  pingRedisKeepAlive,
  pingSupabaseKeepAlive,
  readNeo4jKeepAliveStatus,
} from '@/lib/keepalive';
import {
  getSyncDriftReport,
  refreshAllViewCounts,
  syncAllFromSupabase,
  syncSingleBattle,
  syncSingleEmcee,
  syncSingleEvent,
} from '@/lib/neo4j-sync';
import { fetchGraphDataForVisualization } from '@/lib/graph-data';

export interface Neo4jStatsData {
  nodes: Array<{ label: string; count: number }>;
  relationships: Array<{ type: string; count: number }>;
}

export interface SyncLogRow {
  id: string;
  operation_type: string;
  table_name: string;
  status: string;
  record_id?: string | null;
  created_at: string;
  error_message?: string | null;
}

export interface AdminEntitySearchItem {
  id: string;
  label: string;
  slug: string | null;
  status: string | null;
  meta?: string | null;
}

export async function getNeo4jStats(): Promise<
  { success: true; data: Neo4jStatsData } | { success: false; error: string }
> {
  await requireAdminUser();

  try {
    const data = await withNeo4jSession('READ', (session) =>
      session.executeRead(async (tx) => {
        const nodeRes = await tx.run(`
          MATCH (n)
          WHERE NOT n:KeepAlive
          RETURN CASE
            WHEN n:Team THEN 'Team'
            WHEN n:Emcee THEN 'Emcee'
            ELSE coalesce(labels(n)[0], 'Unlabeled')
          END AS label, count(n) AS count
          ORDER BY count DESC
        `);
        const relRes = await tx.run(`
          MATCH ()-[r]->()
          RETURN type(r) AS type, count(r) AS count
          ORDER BY count DESC
        `);

        return {
          nodes: nodeRes.records.map((rec) => ({
            label: (rec.get('label') as string | null) ?? 'Unlabeled',
            count: toJsNumberOrZero(rec.get('count')),
          })),
          relationships: relRes.records.map((rec) => ({
            type: rec.get('type') as string,
            count: toJsNumberOrZero(rec.get('count')),
          })),
        };
      })
    );

    return { success: true, data };
  } catch (error) {
    console.error('Error fetching Neo4j stats:', error);
    return { success: false, error: formatNeo4jError(error, 'Failed to fetch Neo4j statistics') };
  }
}

export async function getSyncLogs(): Promise<
  { success: true; data: SyncLogRow[] } | { success: false; error: string }
> {
  await requireAdminUser();

  try {
    const client = getSupabaseServerClient() ?? anonSupabase;
    const { data, error } = await client
      .from('neo4j_sync_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(30);

    if (error) throw error;

    return { success: true, data: (data ?? []) as SyncLogRow[] };
  } catch (error: unknown) {
    console.error('Error fetching sync logs:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to fetch sync logs',
    };
  }
}

export async function getInfrastructureHealth() {
  await requireAdminUser();

  const [neo4j, cache, drift] = await Promise.all([
    readNeo4jKeepAliveStatus(),
    readGraphCacheHealth(),
    getSyncDriftReport(),
  ]);

  return { neo4j, cache, drift };
}

export async function triggerKeepAliveAction() {
  await requireAdminUser();

  const [neo4j, supabasePing, redisPing] = await Promise.all([
    pingNeo4jKeepAlive(),
    pingSupabaseKeepAlive(),
    pingRedisKeepAlive(),
  ]);

  revalidatePath('/admin');

  const hasError =
    neo4j.status === 'error' ||
    supabasePing.status === 'error' ||
    redisPing.status === 'error';

  const parts = [
    neo4j.status === 'ok'
      ? `Neo4j OK (#${neo4j.pingCount ?? 'n/a'})`
      : `Neo4j ERR: ${neo4j.error ?? 'Unknown error'}`,
    supabasePing.status === 'ok'
      ? 'Supabase OK'
      : supabasePing.status === 'skipped'
        ? 'Supabase skipped'
        : `Supabase ERR: ${supabasePing.error ?? 'Unknown error'}`,
    redisPing.status === 'ok'
      ? 'Redis OK'
      : redisPing.status === 'skipped'
        ? 'Redis skipped'
        : `Redis ERR: ${redisPing.error ?? 'Unknown error'}`,
  ];

  return {
    ok: !hasError,
    message: parts.join(' · '),
    details: { neo4j, supabase: supabasePing, redis: redisPing },
  };
}

export async function resetNeo4jConnectionAction() {
  await requireAdminUser();

  await resetNeo4jDriver();
  const status = await readNeo4jKeepAliveStatus();

  revalidatePath('/admin');

  if (!status.reachable) {
    return {
      ok: false,
      message: `Driver reset, but Neo4j is still unreachable: ${status.error ?? 'Unknown error'}`,
    };
  }

  return {
    ok: true,
    message: 'Neo4j driver pool recycled and connection verified.',
  };
}

export async function refreshGraphCacheAction() {
  await requireAdminUser();

  await invalidateFreshGraphCache();
  const result = await fetchGraphDataForVisualization({ bypassFreshCache: true });

  revalidatePath('/');
  revalidatePath('/admin');

  if (!result.success) {
    return {
      ok: false,
      message: `Cache refresh failed: ${result.error ?? 'Neo4j unavailable and no Redis snapshot found'}`,
    };
  }

  const nodeCount = result.data?.nodes.length ?? 0;
  return {
    ok: !result.isStale,
    message: result.isStale
      ? `Neo4j unavailable; serving fallback snapshot (${nodeCount.toLocaleString()} nodes).`
      : `Graph cache & persistent snapshot rebuilt (${nodeCount.toLocaleString()} nodes) and / revalidated.`,
  };
}

export async function runFullSyncAction(options?: { publishedOnly?: boolean }) {
  await requireAdminUser();

  const summary = await syncAllFromSupabase({
    publishedOnly: options?.publishedOnly ?? true,
  });

  revalidatePath('/');
  revalidatePath('/admin');

  if (!summary.ok) {
    return {
      ok: false,
      message: `Full sync failed: ${summary.error ?? 'Unknown error'}`,
      summary,
    };
  }

  return {
    ok: true,
    message: `Reconciled in ${(summary.durationMs / 1000).toFixed(1)}s — ${summary.emceesSynced} emcees, ${summary.teamsSynced} teams, ${summary.battlesSynced} battles, ${summary.eventsSynced} events (+${summary.edgesMerged}/-${summary.edgesRemoved} edges, ${summary.nodesPruned} pruned).`,
    summary,
  };
}

export async function runViewRefreshAction() {
  await requireAdminUser();

  const summary = await refreshAllViewCounts({ publishedOnly: true });

  revalidatePath('/');
  revalidatePath('/admin');

  if (!summary.ok) {
    return {
      ok: false,
      message: `View refresh failed: ${summary.error ?? 'Unknown error'}`,
    };
  }

  return {
    ok: true,
    message: `Updated ${summary.battlesUpdated} battles and ${summary.combatantsUpdated} combatants in ${(summary.durationMs / 1000).toFixed(1)}s.`,
  };
}

export async function runTargetedSyncAction(
  entityType: 'battle' | 'emcee' | 'event',
  identifier: string
) {
  await requireAdminUser();

  const summary =
    entityType === 'battle'
      ? await syncSingleBattle(identifier)
      : entityType === 'emcee'
        ? await syncSingleEmcee(identifier)
        : await syncSingleEvent(identifier);

  revalidatePath('/');
  revalidatePath('/admin');

  if (!summary.ok) {
    return {
      ok: false,
      message: `Targeted ${entityType} sync failed: ${summary.error ?? 'Unknown error'}`,
    };
  }

  if (summary.action === 'skipped') {
    return {
      ok: true,
      message: `${entityType.toUpperCase()} "${summary.label}" skipped (not published and not in Neo4j).`,
    };
  }

  if (summary.action === 'coalesced') {
    return {
      ok: true,
      message: `${entityType.toUpperCase()} "${summary.label}" coalesced into active sync.`,
    };
  }

  return {
    ok: true,
    message: `${entityType.toUpperCase()} "${summary.label}" ${summary.action} in ${(summary.durationMs / 1000).toFixed(1)}s.`,
  };
}

export async function searchAdminEntitiesAction(
  entityType: 'battle' | 'emcee' | 'event',
  query: string
): Promise<{ ok: boolean; items: AdminEntitySearchItem[]; error?: string }> {
  await requireAdminUser();

  const trimmed = query.trim();
  if (!trimmed) {
    return { ok: true, items: [] };
  }

  // Strip PostgREST .or() delimiter & wildcard chars so filter syntax stays valid
  const safe = trimmed.replace(/[,%()*]/g, '').trim();
  if (!safe) {
    return { ok: true, items: [] };
  }

  const supabase = getSupabaseServerClient() ?? anonSupabase;

  try {
    if (entityType === 'battle') {
      const { data, error } = await supabase
        .from('battles')
        .select('id, name, slug, status, match_format')
        .or(`name.ilike.%${safe}%,slug.ilike.%${safe}%`)
        .order('updated_at', { ascending: false })
        .limit(8);
      if (error) throw error;
      return {
        ok: true,
        items: (data ?? []).map((row) => ({
          id: row.id as string,
          label: (row.name as string | null) || (row.slug as string | null) || (row.id as string),
          slug: (row.slug as string | null) ?? null,
          status: (row.status as string | null) ?? null,
          meta: (row.match_format as string | null) ?? null,
        })),
      };
    }

    if (entityType === 'emcee') {
      const { data, error } = await supabase
        .from('emcees')
        .select('id, stage_name, slug, status, hometown')
        .or(`stage_name.ilike.%${safe}%,slug.ilike.%${safe}%`)
        .order('stage_name', { ascending: true })
        .limit(8);
      if (error) throw error;
      return {
        ok: true,
        items: (data ?? []).map((row) => ({
          id: row.id as string,
          label:
            (row.stage_name as string | null) ||
            (row.slug as string | null) ||
            (row.id as string),
          slug: (row.slug as string | null) ?? null,
          status: (row.status as string | null) ?? null,
          meta: (row.hometown as string | null) ?? null,
        })),
      };
    }

    const { data, error } = await supabase
      .from('events')
      .select('id, event_name, year, slug, status')
      .or(`event_name.ilike.%${safe}%,slug.ilike.%${safe}%`)
      .order('year', { ascending: false })
      .limit(8);
    if (error) throw error;
    return {
      ok: true,
      items: (data ?? []).map((row) => ({
        id: row.id as string,
        label:
          (row.event_name as string | null) || (row.slug as string | null) || (row.id as string),
        slug: (row.slug as string | null) ?? null,
        status: (row.status as string | null) ?? null,
        meta: row.year != null ? String(row.year) : null,
      })),
    };
  } catch (error) {
    return {
      ok: false,
      items: [],
      error: error instanceof Error ? error.message : 'Search failed',
    };
  }
}
