import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { isNeo4jConfigured } from '@/lib/neo4j';
import { getSupabaseServerClient } from '@/lib/supabase-admin';
import { redis } from '@/lib/redis';
import { invalidateFreshGraphCache } from '@/lib/graph-cache';
import { fetchGraphDataForVisualization } from '@/lib/graph-data';
import { PAGE_SIZE } from './types';

const SYNC_LOCK_KEY = 'pulso:neo4j_sync_lock';
const SYNC_LOCK_TTL_SECONDS = 120;
const ENTITY_LOCK_PREFIX = 'pulso:neo4j_sync_lock:';
const ENTITY_LOCK_TTL_SECONDS = 45;
const CACHE_REBUILD_LOCK_KEY = 'pulso:graph_cache_rebuild_lock';
const CACHE_REBUILD_DIRTY_KEY = 'pulso:graph_cache_rebuild_dirty';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const RELEASE_LOCK_LUA = `
  if redis.call("GET", KEYS[1]) == ARGV[1] then
    return redis.call("DEL", KEYS[1])
  else
    return 0
  end
`;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function releaseRedisLock(key: string, token: string): Promise<void> {
  if (!redis) return;
  try {
    await redis.eval(RELEASE_LOCK_LUA, [key], [token]);
  } catch (err) {
    console.warn(`Failed to release Redis lock (${key}):`, err);
  }
}

export function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

export function requireClients(): { supabase: SupabaseClient } {
  const supabase = getSupabaseServerClient();
  if (!supabase) {
    throw new Error('Supabase server credentials are not configured');
  }
  if (!isNeo4jConfigured()) {
    throw new Error('Neo4j environment variables are not configured');
  }
  return { supabase };
}

export async function findRecordByIdOrSlug<T>(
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

export async function fetchAllRows<T>(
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

/**
 * Global fail-fast lock for full reconciliation and batch view refreshes.
 */
export async function withSyncLock<T>(fn: () => Promise<T>): Promise<T> {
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
    await releaseRedisLock(SYNC_LOCK_KEY, token);
  }
}

/**
 * Scoped waiting lock for targeted / webhook syncs.
 * Serializes concurrent triggers for the same entity (e.g. battle + participants burst)
 * while allowing unrelated entities to proceed concurrently and respecting active global syncs.
 */
export async function withEntitySyncLock<T>(
  scope: string,
  fn: () => Promise<T>,
  maxWaitMs = 10_000
): Promise<T> {
  if (!redis) {
    return fn();
  }

  const entityKey = `${ENTITY_LOCK_PREFIX}${scope}`;
  const token = randomUUID();
  const deadline = Date.now() + maxWaitMs;

  while (true) {
    const globalHeld = await redis.exists(SYNC_LOCK_KEY);
    if (globalHeld === 0) {
      const acquired = await redis.set(entityKey, token, {
        nx: true,
        ex: ENTITY_LOCK_TTL_SECONDS,
      });

      if (acquired === 'OK') {
        // Re-check global lock to close the narrow race window between exists() and set()
        const globalAcquiredDuringRace = await redis.exists(SYNC_LOCK_KEY);
        if (globalAcquiredDuringRace === 0) {
          try {
            return await fn();
          } finally {
            await releaseRedisLock(entityKey, token);
          }
        }
        await releaseRedisLock(entityKey, token);
      }
    }

    if (Date.now() >= deadline) {
      throw new Error(
        `Timed out waiting for Neo4j sync lock (${scope}). Another sync is still in progress.`
      );
    }

    await sleep(200 + Math.floor(Math.random() * 150));
  }
}

export async function writeSyncLog(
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

export async function refreshVisualizationCache(): Promise<boolean> {
  await invalidateFreshGraphCache();
  const res = await fetchGraphDataForVisualization({ bypassFreshCache: true });
  return Boolean(res.success && !res.isStale);
}

/**
 * Coalesces bursts of background 3D layout rebuilds (intended for Next.js `after()`).
 * At most one worker rebuilds at a time; concurrent callers mark a dirty flag so the
 * active worker performs one trailing pass with the latest committed graph state.
 */
export async function scheduleVisualizationCacheRefresh(): Promise<boolean> {
  await invalidateFreshGraphCache();

  if (!redis) {
    const res = await fetchGraphDataForVisualization({ bypassFreshCache: true });
    return Boolean(res.success && !res.isStale);
  }

  const token = randomUUID();
  const acquired = await redis.set(CACHE_REBUILD_LOCK_KEY, token, {
    nx: true,
    ex: 20,
  });

  if (acquired !== 'OK') {
    await redis.set(CACHE_REBUILD_DIRTY_KEY, '1', { ex: 30 }).catch(() => {});
    return true;
  }

  try {
    let ok = false;
    for (let pass = 0; pass < 2; pass++) {
      await redis.del(CACHE_REBUILD_DIRTY_KEY).catch(() => {});
      const res = await fetchGraphDataForVisualization({ bypassFreshCache: true });
      ok = Boolean(res.success && !res.isStale);

      const dirty = await redis.exists(CACHE_REBUILD_DIRTY_KEY).catch(() => 0);
      if (dirty === 0) break;
    }
    return ok;
  } finally {
    await releaseRedisLock(CACHE_REBUILD_LOCK_KEY, token);
  }
}
