import {
  formatNeo4jError,
  isNeo4jConfigured,
  toJsNumberOrZero,
  withNeo4jSession,
} from '@/lib/neo4j';
import { getSupabaseServerClient } from '@/lib/supabase-admin';
import type { SyncDriftReport } from './types';

/** Compares entity counts and battle metadata completeness between Supabase and Neo4j. */
export async function getSyncDriftReport(): Promise<SyncDriftReport> {
  const checkedAt = new Date().toISOString();
  const supabase = getSupabaseServerClient();

  if (!supabase) {
    return {
      ok: false,
      checkedAt,
      inSync: false,
      supabase: { emcees: 0, battles: 0, events: 0 },
      neo4j: {
        reachable: false,
        emcees: 0,
        teams: 0,
        battles: 0,
        events: 0,
        battlesMissingName: 0,
        battlesMissingViews: 0,
      },
      error: 'Supabase credentials are not configured',
    };
  }

  const [emceesCountRes, battlesCountRes, eventsCountRes, namedBattlesRes] = await Promise.all([
    supabase.from('emcees').select('id', { count: 'exact', head: true }).eq('status', 'published'),
    supabase.from('battles').select('id', { count: 'exact', head: true }).eq('status', 'published'),
    supabase.from('events').select('id', { count: 'exact', head: true }).eq('status', 'published'),
    supabase
      .from('battles')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'published')
      .not('name', 'is', null),
  ]);

  const sbEmcees = emceesCountRes.count ?? 0;
  const sbBattles = battlesCountRes.count ?? 0;
  const sbEvents = eventsCountRes.count ?? 0;
  const sbNamedBattles = namedBattlesRes.count ?? 0;

  if (!isNeo4jConfigured()) {
    return {
      ok: false,
      checkedAt,
      inSync: false,
      supabase: { emcees: sbEmcees, battles: sbBattles, events: sbEvents },
      neo4j: {
        reachable: false,
        emcees: 0,
        teams: 0,
        battles: 0,
        events: 0,
        battlesMissingName: 0,
        battlesMissingViews: 0,
        error: 'Neo4j environment variables are not configured',
      },
    };
  }

  try {
    const res = await withNeo4jSession('READ', (session) =>
      session.executeRead((tx) =>
        tx.run(`
          OPTIONAL MATCH (e:Emcee) WHERE NOT e:Team AND NOT e:KeepAlive
          WITH count(e) AS emcees
          OPTIONAL MATCH (t:Team)
          WITH emcees, count(t) AS teams
          OPTIONAL MATCH (b:Battle)
          WITH emcees, teams, count(b) AS battles,
               sum(CASE WHEN b IS NOT NULL AND b.name IS NULL THEN 1 ELSE 0 END) AS missingName,
               sum(CASE WHEN b IS NOT NULL AND b.view_count IS NULL THEN 1 ELSE 0 END) AS missingViews
          OPTIONAL MATCH (ev:Event)
          RETURN emcees, teams, battles, count(ev) AS events, missingName, missingViews
        `)
      )
    );

    const rec = res.records[0];
    const nEmcees = toJsNumberOrZero(rec?.get('emcees'));
    const nTeams = toJsNumberOrZero(rec?.get('teams'));
    const nBattles = toJsNumberOrZero(rec?.get('battles'));
    const nEvents = toJsNumberOrZero(rec?.get('events'));
    const battlesMissingName = toJsNumberOrZero(rec?.get('missingName'));
    const battlesMissingViews = toJsNumberOrZero(rec?.get('missingViews'));
    const nNamedBattles = Math.max(0, nBattles - battlesMissingName);

    const inSync =
      sbEmcees === nEmcees &&
      sbBattles === nBattles &&
      sbEvents === nEvents &&
      sbNamedBattles === nNamedBattles &&
      battlesMissingViews === 0;

    return {
      ok: true,
      checkedAt,
      inSync,
      supabase: { emcees: sbEmcees, battles: sbBattles, events: sbEvents },
      neo4j: {
        reachable: true,
        emcees: nEmcees,
        teams: nTeams,
        battles: nBattles,
        events: nEvents,
        battlesMissingName,
        battlesMissingViews,
      },
    };
  } catch (err) {
    return {
      ok: false,
      checkedAt,
      inSync: false,
      supabase: { emcees: sbEmcees, battles: sbBattles, events: sbEvents },
      neo4j: {
        reachable: false,
        emcees: 0,
        teams: 0,
        battles: 0,
        events: 0,
        battlesMissingName: 0,
        battlesMissingViews: 0,
        error: formatNeo4jError(err, 'Unable to query Neo4j'),
      },
    };
  }
}
