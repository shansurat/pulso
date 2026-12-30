import type { SupabaseClient } from '@supabase/supabase-js';
import { formatNeo4jError, toJsNumber, withNeo4jSession } from '@/lib/neo4j';
import { BATCH_SIZE, type ViewRefreshSummary } from './types';
import {
  chunkArray,
  fetchAllRows,
  refreshVisualizationCache,
  requireClients,
  withSyncLock,
  writeSyncLog,
} from './infra';
import {
  accumulateBattleViewsForSides,
  resolveSideMemberIds,
} from './transforms';

export async function computeCombatantViewsFromSupabase(
  supabase: SupabaseClient,
  combatantIds: string[]
): Promise<Map<string, number>> {
  const viewsByCombatant = new Map<string, number>();
  const neededEmcees = new Set<string>();

  for (const cid of combatantIds) {
    viewsByCombatant.set(cid, 0);
    if (cid.startsWith('team_')) {
      for (const mId of cid.slice('team_'.length).split('_')) {
        if (mId) neededEmcees.add(mId);
      }
    } else {
      neededEmcees.add(cid);
    }
  }

  if (neededEmcees.size === 0) return viewsByCombatant;

  const { data: relatedParts, error: partErr } = await supabase
    .from('battle_participants')
    .select('battle_id')
    .in('emcee_id', Array.from(neededEmcees));

  if (partErr) {
    throw new Error(`Failed to fetch participant battles for view calculation: ${partErr.message}`);
  }

  const battleIds = Array.from(
    new Set((relatedParts ?? []).map((p: { battle_id: string }) => p.battle_id).filter(Boolean))
  );
  if (battleIds.length === 0) return viewsByCombatant;

  const [{ data: battlesData, error: bErr }, { data: allPartsData, error: apErr }] = await Promise.all([
    supabase
      .from('battles')
      .select('id, view_count')
      .eq('status', 'published')
      .in('id', battleIds),
    supabase
      .from('battle_participants')
      .select('battle_id, emcee_id, team_side')
      .in('battle_id', battleIds),
  ]);

  if (bErr) throw new Error(`Failed to fetch battle views: ${bErr.message}`);
  if (apErr) throw new Error(`Failed to fetch battle sides for view calculation: ${apErr.message}`);

  const battleViewsMap = new Map<string, number>();
  for (const b of battlesData ?? []) {
    battleViewsMap.set(b.id, Number(b.view_count) || 0);
  }

  const partsByBattle = new Map<string, Array<{ emcee_id: string | null; team_side: string | null }>>();
  for (const p of allPartsData ?? []) {
    let list = partsByBattle.get(p.battle_id);
    if (!list) {
      list = [];
      partsByBattle.set(p.battle_id, list);
    }
    list.push(p);
  }

  for (const [bId, bParts] of partsByBattle.entries()) {
    const bViews = battleViewsMap.get(bId) || 0;
    const { sides } = resolveSideMemberIds(bParts);
    accumulateBattleViewsForSides(sides, bViews, viewsByCombatant, true);
  }

  return viewsByCombatant;
}

/**
 * Refreshes Battle.view_count and Emcee/Team.total_views in Neo4j from Supabase
 * using diff-based updates so unchanged nodes skip unnecessary AuraDB write traffic.
 */
export async function refreshAllViewCounts(options?: {
  publishedOnly?: boolean;
}): Promise<ViewRefreshSummary> {
  const startMs = Date.now();
  const publishedOnly = options?.publishedOnly ?? true;

  let supabase: SupabaseClient;
  try {
    ({ supabase } = requireClients());
  } catch (err) {
    return {
      ok: false,
      durationMs: Date.now() - startMs,
      battlesUpdated: 0,
      combatantsUpdated: 0,
      cacheRefreshed: false,
      error: err instanceof Error ? err.message : 'Configuration error',
    };
  }

  try {
    return await withSyncLock(async () => {
      const [battles, participants] = await Promise.all([
        fetchAllRows<{ id: string; view_count: number | null }>(
          supabase,
          'battles',
          'id, view_count',
          publishedOnly
        ),
        fetchAllRows<{ battle_id: string; emcee_id: string | null; team_side: string | null }>(
          supabase,
          'battle_participants',
          'battle_id, emcee_id, team_side'
        ),
      ]);

      const battleViewsMap = new Map<string, number>();
      for (const b of battles) {
        battleViewsMap.set(b.id, Number(b.view_count) || 0);
      }

      const partsByBattle = new Map<
        string,
        Array<{ emcee_id: string | null; team_side: string | null }>
      >();
      for (const p of participants) {
        if (!battleViewsMap.has(p.battle_id)) continue;
        let list = partsByBattle.get(p.battle_id);
        if (!list) {
          list = [];
          partsByBattle.set(p.battle_id, list);
        }
        list.push(p);
      }

      const combatantViews = new Map<string, number>();
      for (const [battleId, bParts] of partsByBattle.entries()) {
        const bViews = battleViewsMap.get(battleId) || 0;
        const { sides } = resolveSideMemberIds(bParts);
        accumulateBattleViewsForSides(sides, bViews, combatantViews, false);
      }

      const { battlesUpdated, combatantsUpdated } = await withNeo4jSession(
        'WRITE',
        async (session) => {
          // Read current view counts sequentially in a single read transaction to avoid redundant writes
          const { existingBattleViews, existingCombatantViews } = await session.executeRead(
            async (tx) => {
              const bRes = await tx.run(`MATCH (b:Battle) RETURN b.id AS id, b.view_count AS viewCount`);
              const eRes = await tx.run(`MATCH (e:Emcee) RETURN e.id AS id, e.total_views AS totalViews`);

              const bMap = new Map<string, number | null>();
              for (const rec of bRes.records) {
                bMap.set(rec.get('id') as string, toJsNumber(rec.get('viewCount')));
              }

              const eMap = new Map<string, number | null>();
              for (const rec of eRes.records) {
                eMap.set(rec.get('id') as string, toJsNumber(rec.get('totalViews')));
              }

              return { existingBattleViews: bMap, existingCombatantViews: eMap };
            }
          );

          const changedBattleRows: Array<{ id: string; view_count: number }> = [];
          for (const [id, view_count] of battleViewsMap.entries()) {
            if (existingBattleViews.has(id) && existingBattleViews.get(id) !== view_count) {
              changedBattleRows.push({ id, view_count });
            }
          }

          for (const batch of chunkArray(changedBattleRows, BATCH_SIZE)) {
            await session.executeWrite((tx) =>
              tx.run(
                `
                UNWIND $rows AS row
                MATCH (b:Battle {id: row.id})
                SET b.view_count = row.view_count
                `,
                { rows: batch }
              )
            );
          }

          const changedCombatantRows: Array<{ id: string; total_views: number }> = [];
          for (const [id, total_views] of combatantViews.entries()) {
            if (existingCombatantViews.has(id) && existingCombatantViews.get(id) !== total_views) {
              changedCombatantRows.push({ id, total_views });
            }
          }

          for (const batch of chunkArray(changedCombatantRows, BATCH_SIZE)) {
            await session.executeWrite((tx) =>
              tx.run(
                `
                UNWIND $rows AS row
                MATCH (e:Emcee {id: row.id})
                SET e.total_views = row.total_views
                `,
                { rows: batch }
              )
            );
          }

          return {
            battlesUpdated: changedBattleRows.length,
            combatantsUpdated: changedCombatantRows.length,
          };
        }
      );

      await writeSyncLog(supabase, {
        table_name: 'battles',
        operation_type: 'REFRESH_VIEWS',
        status: 'SUCCESS',
      });

      const cacheRefreshed = await refreshVisualizationCache();

      return {
        ok: true,
        durationMs: Date.now() - startMs,
        battlesUpdated,
        combatantsUpdated,
        cacheRefreshed,
      };
    });
  } catch (err) {
    const message = formatNeo4jError(err, 'View refresh failed');
    await writeSyncLog(supabase, {
      table_name: 'battles',
      operation_type: 'REFRESH_VIEWS',
      status: 'ERROR',
      error_message: message,
    });
    return {
      ok: false,
      durationMs: Date.now() - startMs,
      battlesUpdated: 0,
      combatantsUpdated: 0,
      cacheRefreshed: false,
      error: message,
    };
  }
}
