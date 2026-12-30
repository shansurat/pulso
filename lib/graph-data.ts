import {
  formatNeo4jError,
  toJsNumber,
  toJsNumberOrZero,
  withNeo4jSession,
} from '@/lib/neo4j';
import {
  type CachedGraphPayload,
  readFreshGraphCache,
  readSnapshotGraphCache,
  writeGraphCache,
} from '@/lib/graph-cache';
import {
  GRAPH_LAYOUT_VERSION,
  applyEquilibriumLayout,
} from '@/app/utils/graphPhysics';

interface DevLayoutCacheEntry {
  key: string;
  data: CachedGraphPayload;
}

const globalForDevLayout = globalThis as typeof globalThis & {
  __pulsoDevLayoutCache?: DevLayoutCacheEntry;
};

/**
 * Re-computes equilibrium coordinates purely in-memory when a cached payload
 * predates the active `GRAPH_LAYOUT_VERSION`, without writing to Redis.
 */
function upgradeLayoutInMemory(payload: CachedGraphPayload): CachedGraphPayload {
  if (payload.layoutVersion === GRAPH_LAYOUT_VERSION) {
    return payload;
  }

  const cacheKey = `${GRAPH_LAYOUT_VERSION}:${payload.nodes.length}:${payload.links.length}`;
  const existing = globalForDevLayout.__pulsoDevLayoutCache;
  if (existing && existing.key === cacheKey) {
    return existing.data;
  }

  const upgraded: CachedGraphPayload = {
    nodes: applyEquilibriumLayout(payload.nodes, payload.links, { roundCoords: true }),
    links: payload.links,
    layoutVersion: GRAPH_LAYOUT_VERSION,
  };
  globalForDevLayout.__pulsoDevLayoutCache = { key: cacheKey, data: upgraded };
  return upgraded;
}

export async function fetchGraphDataForVisualization(options?: { bypassFreshCache?: boolean }) {
  if (!options?.bypassFreshCache) {
    const cached = await readFreshGraphCache();
    if (cached) {
      if (cached.layoutVersion === GRAPH_LAYOUT_VERSION) {
        return { success: true, data: cached, isStale: false };
      }
      // Recompute upgraded layouts purely in-memory during local dev, local builds,
      // or Next.js build-time prerendering so live Redis is never mutated unexpectedly.
      const isReadOnlyPreview =
        process.env.NODE_ENV !== 'production' ||
        process.env.NEXT_PHASE === 'phase-production-build' ||
        process.env.VERCEL !== '1';
      if (isReadOnlyPreview) {
        return { success: true, data: upgradeLayoutInMemory(cached), isStale: false };
      }
    }
  }

  try {
    const { nodesRes, linksRes } = await withNeo4jSession('READ', (session) =>
      session.executeRead(async (tx) => {
        // 1. Fetch Nodes (Distinguishing individual Emcees vs Teams)
        const nodesResult = await tx.run(`
          MATCH (n:Emcee)
          WHERE COALESCE(n.status, 'published') = 'published'
          OPTIONAL MATCH (n)-[r:DEFEATED|BATTLED]-()
          WITH n, count(r) AS battleCount
          RETURN n.id AS id, 
                 CASE WHEN n:Team THEN 'Team' ELSE 'Emcee' END AS group, 
                 COALESCE(n.stage_name, 'Unknown') AS name, 
                 n.hometown AS hometown,
                 n.total_views AS total_views,
                 n.avatar_url AS avatar_url,
                 n.bio_markdown AS bio,
                 battleCount
        `);

        // 2. Fetch Links (Battles and Team Memberships)
        const linksResult = await tx.run(`
          /* Arm 1: Combat relationships (Who fought/defeated whom) */
          MATCH (source:Emcee)-[r:DEFEATED|BATTLED]->(target:Emcee)
          WHERE (type(r) = 'DEFEATED' OR (type(r) = 'BATTLED' AND source.id < target.id))
            AND COALESCE(source.status, 'published') = 'published'
            AND COALESCE(target.status, 'published') = 'published'
          MATCH (b:Battle {id: r.battle_id})
          WHERE COALESCE(b.status, 'published') = 'published'
          OPTIONAL MATCH (b)-[:HELD_AT]->(ev:Event)
          RETURN source.id AS source, target.id AS target, type(r) AS type, ev.year AS year, 
                 CASE WHEN b.is_promo THEN 'promo' WHEN b.is_tryout THEN 'tryout' ELSE 'regular' END AS match_type, 
                 b.match_format AS match_format, b.name AS battle_name, b.view_count AS view_count, ev.event_name AS event_name, b.id AS battle_id, b.winner AS winner,
                 CASE
                   WHEN ev.league_names IS NOT NULL AND size(ev.league_names) > 0 THEN ev.league_names
                   WHEN b.league_names IS NOT NULL AND size(b.league_names) > 0 THEN b.league_names
                   ELSE []
                 END AS leagues

          UNION

          /* Arm 2: Team Structure (Which individual Emcees belong to which Team node) */
          MATCH (source:Emcee)-[r:MEMBER_OF]->(target:Team)
          WHERE COALESCE(source.status, 'published') = 'published'
            AND COALESCE(target.status, 'published') = 'published'
          RETURN source.id AS source, target.id AS target, 'MEMBER_OF' AS type, null AS year, null AS match_type, null AS match_format, null AS battle_name, null AS view_count, null AS event_name, null AS battle_id, null AS winner, [] AS leagues
        `);

        return { nodesRes: nodesResult, linksRes: linksResult };
      })
    );

    // 3. Process Nodes
    const nodes = nodesRes.records.map(rec => {
      const group = rec.get('group');
      const battleCount = toJsNumberOrZero(rec.get('battleCount'));
      let val = 1;

      if (group === 'Emcee') {
        val = 2 + (battleCount * 0.4);
      } else if (group === 'Team') {
        val = 4 + (battleCount * 0.4); // Teams are slightly larger structural hubs
      }

      return {
        id: rec.get('id'),
        group,
        name: rec.get('name'),
        hometown: rec.get('hometown') || null,
        total_views: toJsNumber(rec.get('total_views')),
        avatar_url: rec.get('avatar_url') || null,
        bio: rec.get('bio') || null,
        val,
      };
    });

    // 4. Process Links
    const links = linksRes.records.map(rec => {
      const leaguesRaw = rec.get('leagues');
      return {
        source: rec.get('source'),
        target: rec.get('target'),
        type: rec.get('type'), // Will be 'DEFEATED', 'BATTLED', 'ATTENDED', or 'MEMBER_OF'
        year: toJsNumber(rec.get('year')),
        match_type: rec.get('match_type') || null,
        match_format: rec.get('match_format') || null,
        battle_name: rec.get('battle_name') || null,
        view_count: toJsNumber(rec.get('view_count')),
        event_name: rec.get('event_name') || null,
        battle_id: rec.get('battle_id') || null,
        winner: rec.get('winner') || null,
        leagues: Array.isArray(leaguesRaw)
          ? leaguesRaw.filter((v): v is string => typeof v === 'string' && v.length > 0)
          : [],
      };
    });

    let finalNodes = nodes;
    try {
      finalNodes = applyEquilibriumLayout(nodes, links, {
        roundCoords: true,
      });
    } catch (e: unknown) {
      console.warn('Precomputing 3D layout failed, falling back:', e instanceof Error ? e.message : e);
    }

    const payload: CachedGraphPayload = {
      nodes: finalNodes,
      links,
      layoutVersion: GRAPH_LAYOUT_VERSION,
    };

    await writeGraphCache(payload);

    return { success: true, data: payload, isStale: false };
  } catch (error) {
    console.error('Visualization error:', error);

    const snapshot = await readSnapshotGraphCache();
    if (snapshot && snapshot.nodes.length > 0) {
      console.warn('Serving persistent Redis snapshot fallback because Neo4j is unavailable.');
      return { success: true, data: upgradeLayoutInMemory(snapshot), isStale: true };
    }

    return { success: false, error: formatNeo4jError(error, 'Unknown error') };
  }
}
