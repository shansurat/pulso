import type { SupabaseClient } from '@supabase/supabase-js';
import type { Session } from 'neo4j-driver';
import { formatNeo4jError, withNeo4jSession } from '@/lib/neo4j';
import {
  BATTLES_SELECT,
  EMCEES_SELECT,
  EVENTS_SELECT,
  PARTICIPANTS_SELECT,
  type BattleRow,
  type EmceeRow,
  type EventRow,
  type ParticipantRow,
  type TargetedSyncOptions,
  type TargetedSyncSummary,
  type TeamSpec,
} from './types';
import {
  findRecordByIdOrSlug,
  refreshVisualizationCache,
  requireClients,
  withEntitySyncLock,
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
  action: 'upserted' | 'deleted' | 'skipped';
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

async function pruneOrphanedTeams(session: Session): Promise<void> {
  await session.executeWrite((tx) =>
    tx.run(`
      MATCH (t:Team)
      WHERE NOT t:KeepAlive
      OPTIONAL MATCH (m:Emcee)-[:MEMBER_OF]->(t)
      WITH t, count(m) AS memberCount
      WHERE memberCount < 2 OR NOT (t)-[:DEFEATED|BATTLED]-()
      DETACH DELETE t
    `)
  );
}

async function getBattleCombatantIdsInNeo4j(
  session: Session,
  battleId: string
): Promise<string[]> {
  const res = await session.executeRead((tx) =>
    tx.run(
      `
      MATCH (c:Emcee)-[r:DEFEATED|BATTLED {battle_id: $battleId}]-(:Emcee)
      RETURN DISTINCT c.id AS id
      `,
      { battleId }
    )
  );
  return res.records.map((rec) => rec.get('id') as string).filter(Boolean);
}

function expandCombatantIdsWithTeamMembers(ids: Iterable<string>): string[] {
  const expanded = new Set<string>();
  for (const id of ids) {
    if (!id) continue;
    expanded.add(id);
    if (id.startsWith('team_')) {
      for (const mId of id.slice('team_'.length).split('_')) {
        if (mId) expanded.add(mId);
      }
    }
  }
  return Array.from(expanded);
}

async function syncTotalViewsToNeo4j(
  session: Session,
  viewsMap: Map<string, number>
): Promise<void> {
  if (viewsMap.size === 0) return;
  const rows = Array.from(viewsMap.entries()).map(([id, total_views]) => ({
    id,
    total_views,
  }));
  await session.executeWrite((tx) =>
    tx.run(
      `
      UNWIND $rows AS row
      MATCH (e:Emcee {id: row.id})
      SET e.total_views = row.total_views
      `,
      { rows }
    )
  );
}

async function runTargetedSync(
  entityType: TargetedEntityType,
  idOrSlug: string,
  options: TargetedSyncOptions | undefined,
  executor: (
    supabase: SupabaseClient,
    session: Session,
    target: string,
    opts: TargetedSyncOptions
  ) => Promise<TargetedSyncOutcome>
): Promise<TargetedSyncSummary> {
  const startMs = Date.now();
  const meta = ENTITY_META[entityType];
  const target = idOrSlug.trim();
  const resolvedOpts: TargetedSyncOptions = options ?? {};

  if (!target) {
    return {
      ok: false,
      entityType,
      entityId: '',
      label: '',
      action: 'skipped',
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
      action: 'skipped',
      durationMs: Date.now() - startMs,
      cacheRefreshed: false,
      error: err instanceof Error ? err.message : 'Configuration error',
    };
  }

  try {
    return await withEntitySyncLock(`${entityType}:${target}`, async () => {
      const outcome = await withNeo4jSession('WRITE', (session) =>
        executor(supabase, session, target, resolvedOpts)
      );

      if (outcome.action === 'skipped') {
        return {
          ok: true,
          entityType,
          entityId: outcome.entityId,
          label: outcome.label,
          action: 'skipped',
          durationMs: Date.now() - startMs,
          cacheRefreshed: false,
        };
      }

      await writeSyncLog(supabase, {
        table_name: meta.table,
        operation_type: outcome.operationType,
        status: 'SUCCESS',
        record_id: outcome.entityId,
      });

      const cacheRefreshed = resolvedOpts.skipCacheRefresh
        ? false
        : await refreshVisualizationCache();

      return {
        ok: true,
        entityType,
        entityId: outcome.entityId,
        label: outcome.label,
        action: outcome.action,
        durationMs: Date.now() - startMs,
        cacheRefreshed,
      };
    });
  } catch (err) {
    const message = formatNeo4jError(err, `Targeted ${entityType} sync failed`);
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
      action: 'skipped',
      durationMs: Date.now() - startMs,
      cacheRefreshed: false,
      error: message,
    };
  }
}

/** Syncs a single Battle (by UUID or slug) and all affected edges, teams, and view totals. */
export function syncSingleBattle(
  battleIdOrSlug: string,
  options?: TargetedSyncOptions
): Promise<TargetedSyncSummary> {
  return runTargetedSync('battle', battleIdOrSlug, options, async (supabase, session, target, opts) => {
    const battle = await findRecordByIdOrSlug<BattleRow>(
      supabase,
      'battles',
      BATTLES_SELECT,
      target
    );

    const isPublished = battle?.status === 'published';

    if (!battle || !isPublished) {
      const lookupId = battle?.id ?? target;
      const existing = await session.executeRead((tx) =>
        tx.run(`MATCH (b:Battle {id: $id}) RETURN b.id AS id LIMIT 1`, { id: lookupId })
      );

      if (existing.records.length > 0) {
        const previousCombatants = await getBattleCombatantIdsInNeo4j(session, lookupId);

        await session.executeWrite(async (tx) => {
          await tx.run(
            `MATCH (:Emcee)-[r:DEFEATED|BATTLED {battle_id: $id}]-(:Emcee) DELETE r`,
            { id: lookupId }
          );
          await tx.run(`MATCH (b:Battle {id: $id}) DETACH DELETE b`, { id: lookupId });
        });

        await pruneOrphanedTeams(session);

        const refreshIds = expandCombatantIdsWithTeamMembers(previousCombatants);
        if (refreshIds.length > 0) {
          const recomputedViews = await computeCombatantViewsFromSupabase(supabase, refreshIds);
          await syncTotalViewsToNeo4j(session, recomputedViews);
        }

        return {
          entityId: lookupId,
          label: battle?.name || battle?.slug || lookupId,
          action: 'deleted',
          operationType: battle ? 'SYNC_BATTLE_UNPUBLISH' : 'SYNC_BATTLE_DELETE',
        };
      }

      if (!battle && !opts.ignoreMissing) {
        throw new Error(`Battle not found for id or slug "${target}"`);
      }

      return {
        entityId: lookupId,
        label: battle?.name || battle?.slug || lookupId,
        action: 'skipped',
        operationType: 'SYNC_BATTLE',
      };
    }

    const previousCombatants = await getBattleCombatantIdsInNeo4j(session, battle.id);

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
        ? supabase
            .from('emcees')
            .select(EMCEES_SELECT)
            .eq('status', 'published')
            .in('id', emceeIds)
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
    const publishedEvent = eventRes.data?.status === 'published' ? eventRes.data : null;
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

    const affectedCombatants = expandCombatantIdsWithTeamMembers([
      ...emceesList.map((e) => e.id),
      ...teamsMap.keys(),
      ...previousCombatants,
    ]);
    const computedViews = await computeCombatantViewsFromSupabase(supabase, affectedCombatants);

    if (publishedEvent) {
      await session.executeWrite((tx) =>
        tx.run(`MERGE (ev:Event {id: $id}) SET ev += $props`, {
          id: publishedEvent.id,
          props: buildEventProps(publishedEvent),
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
        { battleId: battle.id, eventId: publishedEvent?.id ?? null }
      );

      if (publishedEvent) {
        await tx.run(
          `
          MATCH (b:Battle {id: $battleId}), (ev:Event {id: $eventId})
          MERGE (b)-[:HELD_AT]->(ev)
          `,
          { battleId: battle.id, eventId: publishedEvent.id }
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

    await pruneOrphanedTeams(session);

    // Refresh total_views for any previously attached combatants removed from this battle
    const currentSet = new Set([...emceesList.map((e) => e.id), ...teamsMap.keys()]);
    const removedCombatantViews = new Map<string, number>();
    for (const prevId of expandCombatantIdsWithTeamMembers(previousCombatants)) {
      if (!currentSet.has(prevId) && computedViews.has(prevId)) {
        removedCombatantViews.set(prevId, computedViews.get(prevId) || 0);
      }
    }
    await syncTotalViewsToNeo4j(session, removedCombatantViews);

    return {
      entityId: battle.id,
      label: battle.name || battle.slug || battle.id,
      action: 'upserted',
      operationType: 'SYNC_BATTLE',
    };
  });
}

/** Syncs a single Emcee (by UUID or slug) including avatar URL and total_views. */
export function syncSingleEmcee(
  emceeIdOrSlug: string,
  options?: TargetedSyncOptions
): Promise<TargetedSyncSummary> {
  return runTargetedSync('emcee', emceeIdOrSlug, options, async (supabase, session, target, opts) => {
    const emcee = await findRecordByIdOrSlug<EmceeRow>(
      supabase,
      'emcees',
      EMCEES_SELECT,
      target
    );

    const isPublished = emcee?.status === 'published';

    if (!emcee || !isPublished) {
      const lookupId = emcee?.id ?? target;
      const existing = await session.executeRead((tx) =>
        tx.run(`MATCH (e:Emcee {id: $id}) WHERE NOT e:Team RETURN e.id AS id LIMIT 1`, {
          id: lookupId,
        })
      );

      if (existing.records.length > 0) {
        await session.executeWrite((tx) =>
          tx.run(`MATCH (e:Emcee {id: $id}) WHERE NOT e:Team DETACH DELETE e`, { id: lookupId })
        );
        await pruneOrphanedTeams(session);

        return {
          entityId: lookupId,
          label: emcee?.stage_name || emcee?.slug || lookupId,
          action: 'deleted',
          operationType: emcee ? 'SYNC_EMCEE_UNPUBLISH' : 'SYNC_EMCEE_DELETE',
        };
      }

      if (!emcee && !opts.ignoreMissing) {
        throw new Error(`Emcee not found for id or slug "${target}"`);
      }

      return {
        entityId: lookupId,
        label: emcee?.stage_name || emcee?.slug || lookupId,
        action: 'skipped',
        operationType: 'SYNC_EMCEE',
      };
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
export function syncSingleEvent(
  eventIdOrSlug: string,
  options?: TargetedSyncOptions
): Promise<TargetedSyncSummary> {
  return runTargetedSync('event', eventIdOrSlug, options, async (supabase, session, target, opts) => {
    const ev = await findRecordByIdOrSlug<EventRow>(
      supabase,
      'events',
      EVENTS_SELECT,
      target
    );

    const isPublished = ev?.status === 'published';

    if (!ev || !isPublished) {
      const lookupId = ev?.id ?? target;
      const existing = await session.executeRead((tx) =>
        tx.run(`MATCH (ev:Event {id: $id}) RETURN ev.id AS id LIMIT 1`, { id: lookupId })
      );

      if (existing.records.length > 0) {
        await session.executeWrite((tx) =>
          tx.run(`MATCH (ev:Event {id: $id}) DETACH DELETE ev`, { id: lookupId })
        );

        return {
          entityId: lookupId,
          label: ev?.event_name || ev?.slug || lookupId,
          action: 'deleted',
          operationType: ev ? 'SYNC_EVENT_UNPUBLISH' : 'SYNC_EVENT_DELETE',
        };
      }

      if (!ev && !opts.ignoreMissing) {
        throw new Error(`Event not found for id or slug "${target}"`);
      }

      return {
        entityId: lookupId,
        label: ev?.event_name || ev?.slug || lookupId,
        action: 'skipped',
        operationType: 'SYNC_EVENT',
      };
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
