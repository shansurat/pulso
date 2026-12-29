import {
  formatNeo4jError,
  toJsNumber,
  toJsNumberOrZero,
  withNeo4jSession,
} from '@/lib/neo4j';
import {
  readFreshGraphCache,
  readSnapshotGraphCache,
  writeGraphCache,
} from '@/lib/graph-cache';
import { forceSimulation, forceLink, forceManyBody, forceCenter } from 'd3-force-3d';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function precompute3DLayout(nodes: any[], links: any[]) {
  const simLinks = links
    .filter(l => l.source && l.target && l.type !== 'MEMBER_OF')
    .map(l => ({
      source: typeof l.source === 'object' ? l.source.id : l.source,
      target: typeof l.target === 'object' ? l.target.id : l.target,
    }));

  const simNodes = nodes.map(n => ({ id: n.id }));

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sim = (forceSimulation as any)(simNodes, 3)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .force('link', (forceLink as any)(simLinks).id((d: any) => d.id).distance(35))
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .force('charge', (forceManyBody as any)().strength(-60))
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .force('center', (forceCenter as any)())
    .stop();

  for (let i = 0; i < 90; i++) sim.tick();

  const coordsMap = new Map<string, { x: number; y: number; z: number }>();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  simNodes.forEach((sn: any) => {
    coordsMap.set(sn.id, {
      x: Math.round(sn.x * 10) / 10,
      y: Math.round(sn.y * 10) / 10,
      z: Math.round(sn.z * 10) / 10,
    });
  });

  return nodes.map(n => {
    const c = coordsMap.get(n.id);
    return c ? { ...n, x: c.x, y: c.y, z: c.z } : n;
  });
}

export async function fetchGraphDataForVisualization(options?: { bypassFreshCache?: boolean }) {
  if (!options?.bypassFreshCache) {
    const cached = await readFreshGraphCache();
    if (cached) {
      return { success: true, data: cached, isStale: false };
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
      finalNodes = precompute3DLayout(nodes, links);
    } catch (e: unknown) {
      console.warn('Precomputing 3D layout failed, falling back:', e instanceof Error ? e.message : e);
    }

    const payload = { nodes: finalNodes, links };

    await writeGraphCache(payload);

    return { success: true, data: payload, isStale: false };
  } catch (error) {
    console.error('Visualization error:', error);

    const snapshot = await readSnapshotGraphCache();
    if (snapshot && snapshot.nodes.length > 0) {
      console.warn('Serving persistent Redis snapshot fallback because Neo4j is unavailable.');
      return { success: true, data: snapshot, isStale: true };
    }

    return { success: false, error: formatNeo4jError(error, 'Unknown error') };
  }
}
