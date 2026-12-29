'use server'

import { revalidatePath } from 'next/cache';
import { formatNeo4jError, toJsNumberOrZero, withNeo4jSession } from '@/lib/neo4j';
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
  nodes: Array<{ label: string | null; count: number }>;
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
          RETURN labels(n)[0] AS label, count(n) AS count
        `);
        const relRes = await tx.run(`
          MATCH ()-[r]->()
          RETURN type(r) AS type, count(r) AS count
        `);

        return {
          nodes: nodeRes.records.map((rec) => ({
            label: (rec.get('label') as string | null) ?? null,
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
      .limit(20);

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

  const ok = neo4j.status === 'ok';
  return {
    ok,
    message: ok
      ? `Neo4j keep-alive ping recorded (count: ${neo4j.pingCount ?? 'n/a'}).`
      : `Neo4j ping failed: ${neo4j.error ?? 'Unknown error'}`,
    details: { neo4j, supabase: supabasePing, redis: redisPing },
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
      ? `Neo4j is unavailable; kept serving fallback snapshot (${nodeCount} nodes).`
      : `Graph cache & persistent snapshot rebuilt (${nodeCount} nodes).`,
  };
}

export async function runFullSyncAction(options?: { publishedOnly?: boolean }) {
  await requireAdminUser();

  const summary = await syncAllFromSupabase({ publishedOnly: options?.publishedOnly });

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
    message: `Full sync completed in ${(summary.durationMs / 1000).toFixed(1)}s: ${summary.emceesSynced} emcees, ${summary.teamsSynced} teams, ${summary.battlesSynced} battles, ${summary.eventsSynced} events (+${summary.edgesMerged}/-${summary.edgesRemoved} edges, ${summary.nodesPruned} pruned).`,
    summary,
  };
}

export async function runViewRefreshAction() {
  await requireAdminUser();

  const summary = await refreshAllViewCounts();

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

  return {
    ok: true,
    message: `${entityType.toUpperCase()} "${summary.label}" ${summary.action} in ${(summary.durationMs / 1000).toFixed(1)}s.`,
  };
}
