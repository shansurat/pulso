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
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const RELEASE_LOCK_LUA = `
  if redis.call("GET", KEYS[1]) == ARGV[1] then
    return redis.call("DEL", KEYS[1])
  else
    return 0
  end
`;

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
    try {
      await redis.eval(RELEASE_LOCK_LUA, [SYNC_LOCK_KEY], [token]);
    } catch (err) {
      console.warn('Failed to release sync lock:', err);
    }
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
