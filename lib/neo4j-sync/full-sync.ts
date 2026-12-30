import type { SupabaseClient } from '@supabase/supabase-js';
import type { ManagedTransaction, Session } from 'neo4j-driver';
import { formatNeo4jError, toJsNumberOrZero, withNeo4jSession } from '@/lib/neo4j';
import {
  BATCH_SIZE,
  BATTLES_SELECT,
  EMCEES_SELECT,
  EVENTS_SELECT,
  PARTICIPANTS_SELECT,
  type BattleRow,
  type CombatEdgeSpec,
  type EmceeRow,
  type EventRow,
  type FullSyncSummary,
  type ParticipantRow,
  type TeamSpec,
} from './types';
import {
  chunkArray,
  fetchAllRows,
  refreshVisualizationCache,
  requireClients,
  withSyncLock,
  writeSyncLog,
} from './infra';
import {
  buildBattleProps,
  buildCombatEdgesForBattle,
  buildEmceeProps,
  buildEventProps,
} from './transforms';

export async function mergeTeamsAndMembersInTx(
  tx: ManagedTransaction,
  teams: TeamSpec[],
  combatantViewsMap: Map<string, number>
): Promise<void> {
  if (teams.length === 0) return;

  const teamRows = teams.map((team) => ({
    id: team.id,
    props: {
      id: team.id,
      stage_name: team.stage_name,
      slug: team.slug,
      status: 'published',
      total_views: combatantViewsMap.get(team.id) || 0,
      avatar_url: null,
      hometown: null,
      is_team: true,
    },
  }));

  await tx.run(
    `
    UNWIND $rows AS row
    MERGE (t:Emcee:Team {id: row.id})
    SET t += row.props
    `,
    { rows: teamRows }
  );

  const memberLinks = teams.flatMap((team) =>
    team.memberIds.map((memberId) => ({ memberId, teamId: team.id }))
  );

  if (memberLinks.length > 0) {
    await tx.run(
      `
      UNWIND $rows AS row
      MATCH (m:Emcee {id: row.memberId}), (t:Emcee:Team {id: row.teamId})
      MERGE (m)-[:MEMBER_OF]->(t)
      `,
      { rows: memberLinks }
    );
  }
}

export async function mergeTeamsAndMembers(
  session: Session,
  teams: TeamSpec[],
  combatantViewsMap: Map<string, number>
): Promise<void> {
  for (const batch of chunkArray(teams, BATCH_SIZE)) {
    await session.executeWrite((tx) => mergeTeamsAndMembersInTx(tx, batch, combatantViewsMap));
  }
}

/**
 * Performs an idempotent, batched full reconciliation from Supabase PostgreSQL to Neo4j AuraDB.
 * Uses UNWIND MERGE + diff-based pruning (preserving :KeepAlive) instead of wiping the graph first.
 */
export async function syncAllFromSupabase(options?: {
  publishedOnly?: boolean;
}): Promise<FullSyncSummary> {
  const startMs = Date.now();
  const publishedOnly = options?.publishedOnly ?? true;

  let supabase: SupabaseClient;
  try {
    ({ supabase } = requireClients());
  } catch (err) {
    return {
      ok: false,
      durationMs: Date.now() - startMs,
      emceesSynced: 0,
      teamsSynced: 0,
      eventsSynced: 0,
      battlesSynced: 0,
      edgesMerged: 0,
      edgesRemoved: 0,
      nodesPruned: 0,
      guestParticipantsSkipped: 0,
      cacheRefreshed: false,
      error: err instanceof Error ? err.message : 'Configuration error',
    };
  }

  try {
    return await withSyncLock(async () => {
      const [emcees, events, battles, participants] = await Promise.all([
        fetchAllRows<EmceeRow>(supabase, 'emcees', EMCEES_SELECT, publishedOnly),
        fetchAllRows<EventRow>(supabase, 'events', EVENTS_SELECT, publishedOnly),
        fetchAllRows<BattleRow>(supabase, 'battles', BATTLES_SELECT, publishedOnly),
        fetchAllRows<ParticipantRow>(supabase, 'battle_participants', PARTICIPANTS_SELECT),
      ]);

      if (emcees.length === 0 || battles.length === 0) {
        throw new Error(
          `Safety abort: Supabase returned ${emcees.length} emcees and ${battles.length} battles. Refusing to prune Neo4j.`
        );
      }

      const emceesMap = new Map(emcees.map((e) => [e.id, e]));
      const eventIdsSet = new Set(events.map((e) => e.id));
      const participantsByBattle = new Map<string, ParticipantRow[]>();

      for (const p of participants) {
        let list = participantsByBattle.get(p.battle_id);
        if (!list) {
          list = [];
          participantsByBattle.set(p.battle_id, list);
        }
        list.push(p);
      }

      const teamsMap = new Map<string, TeamSpec>();
      const combatantViewsMap = new Map<string, number>();
      const desiredEdges: CombatEdgeSpec[] = [];
      let guestParticipantsSkipped = 0;

      for (const battle of battles) {
        const bParts = participantsByBattle.get(battle.id) ?? [];
        const battleViews = Number(battle.view_count) || 0;
        const { edges, guestSkipped } = buildCombatEdgesForBattle(
          battle,
          bParts,
          emceesMap,
          teamsMap,
          combatantViewsMap,
          battleViews
        );
        desiredEdges.push(...edges);
        guestParticipantsSkipped += guestSkipped;
      }

      const teams = Array.from(teamsMap.values());
      const { edgesMerged, edgesRemoved, nodesPruned } = await withNeo4jSession(
        'WRITE',
        async (session) => {
          let merged = 0;
          let removed = 0;

          // 1. Merge Emcee nodes
          for (const batch of chunkArray(emcees, BATCH_SIZE)) {
            const rows = batch.map((row) => ({
              id: row.id,
              props: buildEmceeProps(row, combatantViewsMap.get(row.id) || 0),
            }));
            await session.executeWrite((tx) =>
              tx.run(
                `
                UNWIND $rows AS row
                MERGE (e:Emcee {id: row.id})
                SET e += row.props
                `,
                { rows }
              )
            );
          }

          // 2. Merge Team nodes and MEMBER_OF links
          await mergeTeamsAndMembers(session, teams, combatantViewsMap);

          // 3. Merge Event nodes
          for (const batch of chunkArray(events, BATCH_SIZE)) {
            const rows = batch.map((row) => ({
              id: row.id,
              props: buildEventProps(row),
            }));
            await session.executeWrite((tx) =>
              tx.run(
                `
                UNWIND $rows AS row
                MERGE (ev:Event {id: row.id})
                SET ev += row.props
                `,
                { rows }
              )
            );
          }

          // 4. Merge Battle nodes and HELD_AT links
          for (const batch of chunkArray(battles, BATCH_SIZE)) {
            const rows = batch.map((row) => ({
              id: row.id,
              props: buildBattleProps(row),
            }));
            await session.executeWrite((tx) =>
              tx.run(
                `
                UNWIND $rows AS row
                MERGE (b:Battle {id: row.id})
                SET b += row.props
                `,
                { rows }
              )
            );

            const heldAtRows = batch
              .filter((b) => b.event_id && eventIdsSet.has(b.event_id))
              .map((b) => ({ battleId: b.id, eventId: b.event_id! }));

            if (heldAtRows.length > 0) {
              await session.executeWrite((tx) =>
                tx.run(
                  `
                  UNWIND $rows AS row
                  MATCH (b:Battle {id: row.battleId}), (ev:Event {id: row.eventId})
                  MERGE (b)-[:HELD_AT]->(ev)
                  `,
                  { rows: heldAtRows }
                )
              );
            }
          }

          // Remove stale HELD_AT edges if event_id changed or was cleared
          await session.executeWrite((tx) =>
            tx.run(`
              MATCH (b:Battle)-[r:HELD_AT]->(ev:Event)
              WHERE b.event_id IS NULL OR ev.id <> b.event_id
              DELETE r
            `)
          );

          // 5. Diff and reconcile DEFEATED / BATTLED edges
          const existingEdgesRes = await session.executeRead((tx) =>
            tx.run(`
              MATCH (s:Emcee)-[r:DEFEATED|BATTLED]->(t:Emcee)
              RETURN s.id AS sourceId, t.id AS targetId, type(r) AS type, r.battle_id AS battleId
            `)
          );

          const edgeKey = (e: CombatEdgeSpec) =>
            `${e.sourceId}|${e.targetId}|${e.type}|${e.battleId}`;
          const desiredEdgeMap = new Map<string, CombatEdgeSpec>();
          for (const edge of desiredEdges) {
            desiredEdgeMap.set(edgeKey(edge), edge);
          }

          const existingEdgeKeys = new Set<string>();
          const staleEdges: Array<{
            sourceId: string;
            targetId: string;
            type: string;
            battleId: string | null;
          }> = [];

          for (const rec of existingEdgesRes.records) {
            const sourceId = rec.get('sourceId') as string;
            const targetId = rec.get('targetId') as string;
            const type = rec.get('type') as 'DEFEATED' | 'BATTLED';
            const battleId = (rec.get('battleId') as string | null) ?? null;

            if (!battleId) {
              staleEdges.push({ sourceId, targetId, type, battleId: null });
              continue;
            }
            const k = `${sourceId}|${targetId}|${type}|${battleId}`;
            if (desiredEdgeMap.has(k)) {
              existingEdgeKeys.add(k);
            } else {
              staleEdges.push({ sourceId, targetId, type, battleId });
            }
          }

          const staleWithBattle = staleEdges.filter((e) => e.battleId !== null);
          for (const batch of chunkArray(staleWithBattle, BATCH_SIZE)) {
            await session.executeWrite((tx) =>
              tx.run(
                `
                UNWIND $rows AS row
                MATCH (s:Emcee {id: row.sourceId})-[r:DEFEATED|BATTLED {battle_id: row.battleId}]->(t:Emcee {id: row.targetId})
                WHERE type(r) = row.type
                DELETE r
                `,
                { rows: batch }
              )
            );
            removed += batch.length;
          }

          if (staleEdges.some((e) => e.battleId === null)) {
            const nullRes = await session.executeWrite((tx) =>
              tx.run(`
                MATCH (:Emcee)-[r:DEFEATED|BATTLED]->(:Emcee)
                WHERE r.battle_id IS NULL
                DELETE r
                RETURN count(r) AS deleted
              `)
            );
            removed += toJsNumberOrZero(nullRes.records[0]?.get('deleted'));
          }

          const missingDefeated = desiredEdges.filter(
            (e) => e.type === 'DEFEATED' && !existingEdgeKeys.has(edgeKey(e))
          );
          const missingBattled = desiredEdges.filter(
            (e) => e.type === 'BATTLED' && !existingEdgeKeys.has(edgeKey(e))
          );

          for (const batch of chunkArray(missingDefeated, BATCH_SIZE)) {
            await session.executeWrite((tx) =>
              tx.run(
                `
                UNWIND $rows AS row
                MATCH (s:Emcee {id: row.sourceId}), (t:Emcee {id: row.targetId})
                MERGE (s)-[:DEFEATED {battle_id: row.battleId}]->(t)
                `,
                { rows: batch }
              )
            );
            merged += batch.length;
          }

          for (const batch of chunkArray(missingBattled, BATCH_SIZE)) {
            await session.executeWrite((tx) =>
              tx.run(
                `
                UNWIND $rows AS row
                MATCH (s:Emcee {id: row.sourceId}), (t:Emcee {id: row.targetId})
                MERGE (s)-[:BATTLED {battle_id: row.battleId}]->(t)
                `,
                { rows: batch }
              )
            );
            merged += batch.length;
          }

          // 6. Prune stale nodes removed from Supabase in a single write transaction (never touching :KeepAlive)
          const pruneQueries = [
            {
              query: `
                MATCH (e:Emcee)
                WHERE NOT e:Team AND NOT e:KeepAlive AND NOT e.id IN $ids
                DETACH DELETE e
                RETURN count(e) AS deleted
              `,
              ids: emcees.map((e) => e.id),
            },
            {
              query: `
                MATCH (t:Team)
                WHERE NOT t:KeepAlive AND NOT t.id IN $ids
                DETACH DELETE t
                RETURN count(t) AS deleted
              `,
              ids: teams.map((t) => t.id),
            },
            {
              query: `
                MATCH (b:Battle)
                WHERE NOT b:KeepAlive AND NOT b.id IN $ids
                DETACH DELETE b
                RETURN count(b) AS deleted
              `,
              ids: battles.map((b) => b.id),
            },
            {
              query: `
                MATCH (ev:Event)
                WHERE NOT ev:KeepAlive AND NOT ev.id IN $ids
                DETACH DELETE ev
                RETURN count(ev) AS deleted
              `,
              ids: events.map((ev) => ev.id),
            },
          ];

          const pruned = await session.executeWrite(async (tx) => {
            let totalDeleted = 0;
            for (const pq of pruneQueries) {
              const res = await tx.run(pq.query, { ids: pq.ids });
              totalDeleted += toJsNumberOrZero(res.records[0]?.get('deleted'));
            }
            return totalDeleted;
          });

          return { edgesMerged: merged, edgesRemoved: removed, nodesPruned: pruned };
        }
      );

      await writeSyncLog(supabase, {
        table_name: 'ALL',
        operation_type: 'FULL_SYNC',
        status: 'SUCCESS',
      });

      const cacheRefreshed = await refreshVisualizationCache();

      return {
        ok: true,
        durationMs: Date.now() - startMs,
        emceesSynced: emcees.length,
        teamsSynced: teams.length,
        eventsSynced: events.length,
        battlesSynced: battles.length,
        edgesMerged,
        edgesRemoved,
        nodesPruned,
        guestParticipantsSkipped,
        cacheRefreshed,
      };
    });
  } catch (err) {
    const message = formatNeo4jError(err, 'Full sync failed');
    await writeSyncLog(supabase, {
      table_name: 'ALL',
      operation_type: 'FULL_SYNC',
      status: 'ERROR',
      error_message: message,
    });
    return {
      ok: false,
      durationMs: Date.now() - startMs,
      emceesSynced: 0,
      teamsSynced: 0,
      eventsSynced: 0,
      battlesSynced: 0,
      edgesMerged: 0,
      edgesRemoved: 0,
      nodesPruned: 0,
      guestParticipantsSkipped: 0,
      cacheRefreshed: false,
      error: message,
    };
  }
}
