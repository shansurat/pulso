import { getNeo4jSession, isNeo4jConfigured } from '@/lib/neo4j';
import { getSupabaseServerClient } from '@/lib/supabase-admin';
import { redis } from '@/lib/redis';
import { GRAPH_SNAPSHOT_KEY, KEEPALIVE_REDIS_KEY } from '@/lib/graph-cache';

export interface Neo4jKeepAliveStatus {
  configured: boolean;
  reachable: boolean;
  lastPing: string | null;
  pingCount: number | null;
  error?: string;
}

function toJsNumber(value: unknown): number | null {
  if (value == null) return null;
  if (typeof value === 'number') return value;
  if (typeof value === 'object' && 'toNumber' in value && typeof (value as { toNumber: () => number }).toNumber === 'function') {
    return (value as { toNumber: () => number }).toNumber();
  }
  const parsed = Number(value);
  return Number.isNaN(parsed) ? null : parsed;
}

/**
 * Runs a lightweight write transaction against Neo4j AuraDB so the 72-hour
 * write-inactivity auto-pause timer resets.
 */
export async function pingNeo4jKeepAlive(): Promise<{
  status: 'ok' | 'error';
  lastPing?: string | null;
  pingCount?: number | null;
  error?: string;
}> {
  if (!isNeo4jConfigured()) {
    return { status: 'error', error: 'Neo4j environment variables are not configured' };
  }

  const session = getNeo4jSession('WRITE');
  try {
    const res = await session.executeWrite(async (tx) => {
      return tx.run(`
        MERGE (k:KeepAlive {id: 'aura_heartbeat'})
        SET k.last_ping = datetime(),
            k.ping_count = coalesce(k.ping_count, 0) + 1
        RETURN toString(k.last_ping) AS last_ping, k.ping_count AS ping_count
      `);
    });

    const record = res.records[0];
    return {
      status: 'ok',
      lastPing: record ? (record.get('last_ping') as string | null) : null,
      pingCount: record ? toJsNumber(record.get('ping_count')) : null,
    };
  } catch (error: unknown) {
    return {
      status: 'error',
      error: error instanceof Error ? error.message : 'Unknown Neo4j error',
    };
  } finally {
    await session.close();
  }
}

/** Reads the latest Neo4j heartbeat metadata without mutating data (for /admin). */
export async function readNeo4jKeepAliveStatus(): Promise<Neo4jKeepAliveStatus> {
  if (!isNeo4jConfigured()) {
    return {
      configured: false,
      reachable: false,
      lastPing: null,
      pingCount: null,
      error: 'Neo4j environment variables are not configured',
    };
  }

  const session = getNeo4jSession('READ');
  try {
    const res = await session.executeRead(async (tx) => {
      return tx.run(`
        OPTIONAL MATCH (k:KeepAlive {id: 'aura_heartbeat'})
        RETURN toString(k.last_ping) AS last_ping, k.ping_count AS ping_count
      `);
    });

    const record = res.records[0];
    return {
      configured: true,
      reachable: true,
      lastPing: record ? (record.get('last_ping') as string | null) : null,
      pingCount: record ? toJsNumber(record.get('ping_count')) : null,
    };
  } catch (error: unknown) {
    return {
      configured: true,
      reachable: false,
      lastPing: null,
      pingCount: null,
      error: error instanceof Error ? error.message : 'Unable to reach Neo4j',
    };
  } finally {
    await session.close();
  }
}

/** Runs a minimal table read on Supabase Postgres to prevent 7-day auto-pausing. */
export async function pingSupabaseKeepAlive(): Promise<{
  status: 'ok' | 'skipped' | 'error';
  error?: string;
}> {
  const client = getSupabaseServerClient();
  if (!client) {
    return { status: 'skipped', error: 'Supabase environment variables are not configured' };
  }

  try {
    const { error } = await client.from('neo4j_sync_logs').select('id').limit(1);
    if (error) {
      return { status: 'error', error: error.message };
    }
    return { status: 'ok' };
  } catch (error: unknown) {
    return {
      status: 'error',
      error: error instanceof Error ? error.message : 'Unknown Supabase error',
    };
  }
}

/** Records a heartbeat timestamp in Upstash Redis and checks snapshot readiness. */
export async function pingRedisKeepAlive(): Promise<{
  status: 'ok' | 'skipped' | 'error';
  lastKeepalive?: string;
  snapshotExists?: boolean;
  error?: string;
}> {
  if (!redis) {
    return { status: 'skipped', error: 'Upstash Redis environment variables are not configured' };
  }

  try {
    const nowIso = new Date().toISOString();
    const [, snapshotCount] = await Promise.all([
      redis.set(KEEPALIVE_REDIS_KEY, nowIso),
      redis.exists(GRAPH_SNAPSHOT_KEY),
    ]);

    return {
      status: 'ok',
      lastKeepalive: nowIso,
      snapshotExists: snapshotCount > 0,
    };
  } catch (error: unknown) {
    return {
      status: 'error',
      error: error instanceof Error ? error.message : 'Unknown Redis error',
    };
  }
}
