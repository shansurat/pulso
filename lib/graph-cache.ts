import { redis } from '@/lib/redis';

export const GRAPH_CACHE_KEY = 'pulso:graph_data_v4';
export const GRAPH_SNAPSHOT_KEY = 'pulso:graph_data_v4:snapshot';
export const GRAPH_META_KEY = 'pulso:graph_data_v4:meta';
const LEGACY_SNAPSHOT_KEY = 'pulso:graph_data_v3:snapshot';
export const KEEPALIVE_REDIS_KEY = 'pulso:last_keepalive';
export const GRAPH_FRESH_TTL_SECONDS = 6 * 60 * 60;

export interface CachedGraphPayload {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  nodes: any[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  links: any[];
  layoutVersion?: number;
}

export interface GraphCacheMeta {
  updatedAt: string;
  nodeCount: number;
  linkCount: number;
  source: 'neo4j';
}

export interface GraphCacheHealth {
  redisConfigured: boolean;
  hasFreshCache: boolean;
  hasSnapshot: boolean;
  meta: GraphCacheMeta | null;
  lastKeepalive: string | null;
}

function isValidGraphPayload(value: unknown): value is CachedGraphPayload {
  return (
    Boolean(value) &&
    typeof value === 'object' &&
    Array.isArray((value as CachedGraphPayload).nodes) &&
    Array.isArray((value as CachedGraphPayload).links)
  );
}

/** Reads the short-lived fresh graph payload from Upstash Redis. */
export async function readFreshGraphCache(): Promise<CachedGraphPayload | null> {
  if (!redis) return null;
  try {
    const cached = await redis.get<CachedGraphPayload>(GRAPH_CACHE_KEY);
    return isValidGraphPayload(cached) ? cached : null;
  } catch (error: unknown) {
    console.warn('Redis fresh cache read failed:', error instanceof Error ? error.message : error);
    return null;
  }
}

/** Reads the persistent snapshot fallback payload (never auto-expired). */
export async function readSnapshotGraphCache(): Promise<CachedGraphPayload | null> {
  if (!redis) return null;
  try {
    const snapshot = await redis.get<CachedGraphPayload>(GRAPH_SNAPSHOT_KEY);
    if (isValidGraphPayload(snapshot)) return snapshot;
    const legacySnapshot = await redis.get<CachedGraphPayload>(LEGACY_SNAPSHOT_KEY);
    return isValidGraphPayload(legacySnapshot) ? legacySnapshot : null;
  } catch (error: unknown) {
    console.warn('Redis snapshot read failed:', error instanceof Error ? error.message : error);
    return null;
  }
}

/** Writes the fresh cache and updates the persistent snapshot if the graph is non-empty. */
export async function writeGraphCache(payload: CachedGraphPayload): Promise<void> {
  if (!redis) return;
  try {
    const writes: Promise<unknown>[] = [
      redis.set(GRAPH_CACHE_KEY, payload, { ex: GRAPH_FRESH_TTL_SECONDS }),
    ];

    if (payload.nodes.length > 0) {
      const meta: GraphCacheMeta = {
        updatedAt: new Date().toISOString(),
        nodeCount: payload.nodes.length,
        linkCount: payload.links.length,
        source: 'neo4j',
      };
      writes.push(redis.set(GRAPH_SNAPSHOT_KEY, payload));
      writes.push(redis.set(GRAPH_META_KEY, meta));
    }

    await Promise.all(writes);
  } catch (error: unknown) {
    console.warn('Redis cache write failed:', error instanceof Error ? error.message : error);
  }
}

/** Invalidates the short-lived cache key while preserving the persistent fallback snapshot. */
export async function invalidateFreshGraphCache(): Promise<void> {
  if (!redis) return;
  try {
    await redis.del(GRAPH_CACHE_KEY);
  } catch (error: unknown) {
    console.warn('Redis cache invalidation failed:', error instanceof Error ? error.message : error);
  }
}

/** Inspects Redis cache and keep-alive health for admin observability. */
export async function readGraphCacheHealth(): Promise<GraphCacheHealth> {
  if (!redis) {
    return {
      redisConfigured: false,
      hasFreshCache: false,
      hasSnapshot: false,
      meta: null,
      lastKeepalive: null,
    };
  }

  try {
    const [freshExists, snapshotExists, meta, lastKeepalive] = await Promise.all([
      redis.exists(GRAPH_CACHE_KEY),
      redis.exists(GRAPH_SNAPSHOT_KEY),
      redis.get<GraphCacheMeta>(GRAPH_META_KEY),
      redis.get<string>(KEEPALIVE_REDIS_KEY),
    ]);

    return {
      redisConfigured: true,
      hasFreshCache: freshExists > 0,
      hasSnapshot: snapshotExists > 0,
      meta: meta ?? null,
      lastKeepalive: lastKeepalive ?? null,
    };
  } catch (error: unknown) {
    console.warn('Redis health read failed:', error instanceof Error ? error.message : error);
    return {
      redisConfigured: true,
      hasFreshCache: false,
      hasSnapshot: false,
      meta: null,
      lastKeepalive: null,
    };
  }
}
