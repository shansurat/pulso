'use server'

import { revalidatePath } from 'next/cache';
import { getNeo4jSession } from '@/lib/neo4j';
import { supabase } from '@/lib/supabase';
import { invalidateFreshGraphCache, readGraphCacheHealth } from '@/lib/graph-cache';
import {
  pingNeo4jKeepAlive,
  pingRedisKeepAlive,
  pingSupabaseKeepAlive,
  readNeo4jKeepAliveStatus,
} from '@/lib/keepalive';
import { fetchGraphDataForVisualization } from '@/app/actions';

export async function getNeo4jStats() {
  const session = getNeo4jSession('READ');
  try {
    const nodeRes = await session.run(`
      MATCH (n)
      WHERE NOT n:KeepAlive
      RETURN labels(n)[0] AS label, count(n) AS count
    `);
    const relRes = await session.run(`
      MATCH ()-[r]->()
      RETURN type(r) AS type, count(r) AS count
    `);

    const nodes = nodeRes.records.map(rec => ({
      label: rec.get('label'),
      count: rec.get('count').toNumber()
    }));

    const relationships = relRes.records.map(rec => ({
      type: rec.get('type'),
      count: rec.get('count').toNumber()
    }));

    return { success: true, data: { nodes, relationships } };
  } catch (error) {
    console.error('Error fetching Neo4j stats:', error);
    return { success: false, error: 'Failed to fetch Neo4j statistics' };
  } finally {
    await session.close();
  }
}

export async function getSyncLogs() {
  try {
    const { data, error } = await supabase
      .from('neo4j_sync_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(10);

    if (error) throw error;

    return { success: true, data };
  } catch (error: unknown) {
    console.error('Error fetching sync logs:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to fetch sync logs',
    };
  }
}

export async function getInfrastructureHealth() {
  const [neo4j, cache] = await Promise.all([
    readNeo4jKeepAliveStatus(),
    readGraphCacheHealth(),
  ]);

  return { neo4j, cache };
}

export async function triggerKeepAliveAction() {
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
