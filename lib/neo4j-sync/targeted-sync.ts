import type { SupabaseClient } from '@supabase/supabase-js';
import type { Session } from 'neo4j-driver';
import { getNeo4jSession } from '@/lib/neo4j';
import {
  BATTLES_SELECT,
  EMCEES_SELECT,
  EVENTS_SELECT,
  PARTICIPANTS_SELECT,
  type BattleRow,
  type EmceeRow,
  type EventRow,
  type ParticipantRow,
  type TargetedSyncSummary,
  type TeamSpec,
} from './types';
import {
  findRecordByIdOrSlug,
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
import { mergeTeamsAndMembers } from './full-sync';
import { computeCombatantViewsFromSupabase } from './views-sync';

type TargetedEntityType = 'battle' | 'emcee' | 'event';

interface TargetedSyncOutcome {
  entityId: string;
  label: string;
  action: 'upserted' | 'deleted';
  operationType: string;
}

const ENTITY_META: Record<
  TargetedEntityType,
  { table: string; title: string; defaultOp: string }
> = {
  battle: { table: 'battles', title: 'Battle', defaultOp: 'SYNC_BATTLE' },
  emcee: { table: 'emcees', title: 'Emcee', defaultOp: 'SYNC_EMCEE' },
  event: { table: 'events', title: 'Event', defaultOp: 'SYNC_EVENT' },
};

async function runTargetedSync(
  entityType: TargetedEntityType,
  idOrSlug: string,
  executor: (
    supabase: SupabaseClient,
    session: Session,
    target: string
  ) => Promise<TargetedSyncOutcome>
): Promise<TargetedSyncSummary> {
  const startMs = Date.now();
  const meta = ENTITY_META[entityType];
  const target = idOrSlug.trim();

  if (!target) {
    return {
      ok: false,
      entityType,
      entityId: '',
      label: '',
      action: 'upserted',
      durationMs: 0,
      cacheRefreshed: false,
      error: `${meta.title} ID or slug is required`,
    };
  }

  let supabase: SupabaseClient;
  try {
    ({ supabase } = requireClients());
  } catch (err) {
    return {
      ok: false,
      entityType,
      entityId: target,
      label: target,
      action: 'upserted',
      durationMs: Date.now() - startMs,
      cacheRefreshed: false,
      error: err instanceof Error ? err.message : 'Configuration error',
    };
  }

  try {
    return await withSyncLock(async () => {
      const session = getNeo4jSession('WRITE');
      try {
        const outcome = await executor(supabase, session, target);

        await writeSyncLog(supabase, {
          table_name: meta.table,
          operation_type: outcome.operationType,
          status: 'SUCCESS',
          record_id: outcome.entityId,
        });

        const cacheRefreshed = await refreshVisualizationCache();

        return {
          ok: true,
          entityType,
          entityId: outcome.entityId,
          label: outcome.label,
          action: outcome.action,
          durationMs: Date.now() - startMs,
          cacheRefreshed,
        };
      } finally {
        await session.close();
      }
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : `Targeted ${entityType} sync failed`;
    await writeSyncLog(supabase, {
      table_name: meta.table,
      operation_type: meta.defaultOp,
      status: 'ERROR',
      record_id: target,
      error_message: message,
    });
    return {
      ok: false,
      entityType,
      entityId: target,
      label: target,
      action: 'upserted',
      durationMs: Date.now() - startMs,
      cacheRefreshed: false,
      error: message,
    };
  }
}

/** Syncs a single Battle (by UUID or slug) and all affected edges, teams, and view totals. */
export function syncSingleBattle(battleIdOrSlug: string): Promise<TargetedSyncSummary> {
  return runTargetedSync('battle', battleIdOrSlug, async (supabase, session, target) => {
    const battle = await findRecordByIdOrSlug<BattleRow>(
      supabase,
      'battles',
      BATTLES_SELECT,
      target
    );

    if (!battle) {
      const existing = await session.executeRead((tx) =>
        tx.run(`MATCH (b:Battle {id: $id}) RETURN b.id AS id LIMIT 1`, { id: target })
      );
      if (existing.records.length > 0) {
        await session.executeWrite(async (tx) => {
          await tx.run(
            `MATCH (:Emcee)-[r:DEFEATED|BATTLED {battle_id: $id}]-(:Emcee) DELETE r`,
            { id: target }
          );
          await tx.run(`MATCH (b:Battle {id: $id}) DETACH DELETE b`, { id: target });
        });
        return {
          entityId: target,
          label: target,
          action: 'deleted',
          operationType: 'SYNC_BATTLE_DELETE',
        };
      }
      throw new Error(`Battle not found for id or slug "${target}"`);
    }

    const { data: participants, error: pErr } = await supabase
      .from('battle_participants')
      .select(PARTICIPANTS_SELECT)
      .eq('battle_id', battle.id);

    if (pErr) throw new Error(`Failed to fetch participants: ${pErr.message}`);

    const participantRows = (participants ?? []) as ParticipantRow[];
    const emceeIds = Array.from(
      new Set(participantRows.map((p) => p.emcee_id).filter((id): id is string => Boolean(id)))
    );

    const [emceesRes, eventRes] = await Promise.all([
      emceeIds.length > 0
        ? supabase.from('emcees').select(EMCEES_SELECT).in('id', emceeIds)
        : Promise.resolve({ data: [], error: null }),
      battle.event_id
        ? supabase
            .from('events')
            .select(EVENTS_SELECT)
            .eq('id', battle.event_id)
            .maybeSingle<EventRow>()
        : Promise.resolve({ data: null, error: null }),
    ]);

    if (emceesRes.error) throw new Error(`Failed to fetch emcees: ${emceesRes.error.message}`);
    if (eventRes.error) throw new Error(`Failed to fetch event: ${eventRes.error.message}`);

    const emceesList = (emceesRes.data ?? []) as EmceeRow[];
    const emceesMap = new Map(emceesList.map((e) => [e.id, e]));
    const teamsMap = new Map<string, TeamSpec>();
    const dummyViews = new Map<string, number>();

    const { edges } = buildCombatEdgesForBattle(
      battle,
      participantRows,
      emceesMap,
      teamsMap,
      dummyViews,
      Number(battle.view_count) || 0
    );

    const affectedCombatants = Array.from(
      new Set([...emceeIds, ...Array.from(teamsMap.keys())])
    );
    const computedViews = await computeCombatantViewsFromSupabase(supabase, affectedCombatants);

    if (eventRes.data) {
      await session.executeWrite((tx) =>
        tx.run(`MERGE (ev:Event {id: $id}) SET ev += $props`, {
          id: eventRes.data!.id,
          props: buildEventProps(eventRes.data!),
        })
      );
    }

    if (emceesList.length > 0) {
      await session.executeWrite((tx) =>
        tx.run(
          `
          UNWIND $rows AS row
          MERGE (e:Emcee {id: row.id})
          SET e += row.props
          `,
          {
            rows: emceesList.map((e) => ({
              id: e.id,
              props: buildEmceeProps(e, computedViews.get(e.id) || 0),
            })),
          }
        )
      );
    }

    await mergeTeamsAndMembers(session, Array.from(teamsMap.values()), computedViews);

    await session.executeWrite(async (tx) => {
      await tx.run(`MERGE (b:Battle {id: $id}) SET b += $props`, {
        id: battle.id,
        props: buildBattleProps(battle),
      });

      await tx.run(
        `
        MATCH (b:Battle {id: $battleId})-[r:HELD_AT]->(ev:Event)
        WHERE $eventId IS NULL OR ev.id <> $eventId
        DELETE r
        `,
        { battleId: battle.id, eventId: battle.event_id ?? null }
      );

      if (eventRes.data) {
        await tx.run(
          `
          MATCH (b:Battle {id: $battleId}), (ev:Event {id: $eventId})
          MERGE (b)-[:HELD_AT]->(ev)
          `,
          { battleId: battle.id, eventId: eventRes.data.id }
        );
      }

      await tx.run(
        `MATCH (:Emcee)-[r:DEFEATED|BATTLED {battle_id: $battleId}]->(:Emcee) DELETE r`,
        { battleId: battle.id }
      );

      const defeated = edges.filter((e) => e.type === 'DEFEATED');
      const battled = edges.filter((e) => e.type === 'BATTLED');

      if (defeated.length > 0) {
        await tx.run(
          `
          UNWIND $rows AS row
          MATCH (s:Emcee {id: row.sourceId}), (t:Emcee {id: row.targetId})
          MERGE (s)-[:DEFEATED {battle_id: row.battleId}]->(t)
          `,
          { rows: defeated }
        );
      }
      if (battled.length > 0) {
        await tx.run(
          `
          UNWIND $rows AS row
          MATCH (s:Emcee {id: row.sourceId}), (t:Emcee {id: row.targetId})
          MERGE (s)-[:BATTLED {battle_id: row.battleId}]->(t)
          `,
          { rows: battled }
        );
      }
    });

    return {
      entityId: battle.id,
      label: battle.name || battle.slug || battle.id,
      action: 'upserted',
      operationType: 'SYNC_BATTLE',
    };
  });
}

/** Syncs a single Emcee (by UUID or slug) including avatar URL and total_views. */
export function syncSingleEmcee(emceeIdOrSlug: string): Promise<TargetedSyncSummary> {
  return runTargetedSync('emcee', emceeIdOrSlug, async (supabase, session, target) => {
    const emcee = await findRecordByIdOrSlug<EmceeRow>(
      supabase,
      'emcees',
      EMCEES_SELECT,
      target
    );

    if (!emcee) {
      const existing = await session.executeRead((tx) =>
        tx.run(`MATCH (e:Emcee {id: $id}) WHERE NOT e:Team RETURN e.id AS id LIMIT 1`, {
          id: target,
        })
      );
      if (existing.records.length > 0) {
        await session.executeWrite((tx) =>
          tx.run(`MATCH (e:Emcee {id: $id}) WHERE NOT e:Team DETACH DELETE e`, { id: target })
        );
        return {
          entityId: target,
          label: target,
          action: 'deleted',
          operationType: 'SYNC_EMCEE_DELETE',
        };
      }
      throw new Error(`Emcee not found for id or slug "${target}"`);
    }

    const viewsMap = await computeCombatantViewsFromSupabase(supabase, [emcee.id]);
    const props = buildEmceeProps(emcee, viewsMap.get(emcee.id) || 0);

    await session.executeWrite((tx) =>
      tx.run(`MERGE (e:Emcee {id: $id}) SET e += $props`, { id: emcee.id, props })
    );

    return {
      entityId: emcee.id,
      label: emcee.stage_name || emcee.slug || emcee.id,
      action: 'upserted',
      operationType: 'SYNC_EMCEE',
    };
  });
}

/** Syncs a single Event (by UUID or slug). */
export function syncSingleEvent(eventIdOrSlug: string): Promise<TargetedSyncSummary> {
  return runTargetedSync('event', eventIdOrSlug, async (supabase, session, target) => {
    const ev = await findRecordByIdOrSlug<EventRow>(
      supabase,
      'events',
      EVENTS_SELECT,
      target
    );

    if (!ev) {
      const existing = await session.executeRead((tx) =>
        tx.run(`MATCH (ev:Event {id: $id}) RETURN ev.id AS id LIMIT 1`, { id: target })
      );
      if (existing.records.length > 0) {
        await session.executeWrite((tx) =>
          tx.run(`MATCH (ev:Event {id: $id}) DETACH DELETE ev`, { id: target })
        );
        return {
          entityId: target,
          label: target,
          action: 'deleted',
          operationType: 'SYNC_EVENT_DELETE',
        };
      }
      throw new Error(`Event not found for id or slug "${target}"`);
    }

    await session.executeWrite((tx) =>
      tx.run(`MERGE (ev:Event {id: $id}) SET ev += $props`, {
        id: ev.id,
        props: buildEventProps(ev),
      })
    );

    return {
      entityId: ev.id,
      label: ev.event_name || ev.slug || ev.id,
      action: 'upserted',
      operationType: 'SYNC_EVENT',
    };
  });
}
