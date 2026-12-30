export type SupabaseWebhookOp = 'INSERT' | 'UPDATE' | 'DELETE';

export interface SupabaseWebhookPayload {
  type: SupabaseWebhookOp;
  table: string;
  schema?: string;
  record?: Record<string, unknown> | null;
  old_record?: Record<string, unknown> | null;
}

export interface WebhookSyncJob {
  entityType: 'battle' | 'emcee' | 'event';
  target: string;
}

export interface WebhookPlanResult {
  jobs: WebhookSyncJob[];
  skipReason?: string;
}

const VALID_OPS = new Set<string>(['INSERT', 'UPDATE', 'DELETE']);

const BATTLE_GRAPH_COLUMNS = [
  'slug',
  'name',
  'status',
  'match_format',
  'primary_language',
  'vocal_format',
  'host_id',
  'event_id',
  'is_promo',
  'is_tryout',
  'winner',
] as const;

const EMCEE_GRAPH_COLUMNS = [
  'stage_name',
  'gender_identity',
  'slug',
  'status',
  'hometown',
  'bio_markdown',
  'avatar_id',
] as const;

const EVENT_GRAPH_COLUMNS = [
  'event_name',
  'year',
  'slug',
  'status',
  'organization_id',
] as const;

const PARTICIPANT_GRAPH_COLUMNS = [
  'battle_id',
  'emcee_id',
  'team_side',
  'is_unofficial',
] as const;

const EVENT_ORG_GRAPH_COLUMNS = [
  'event_id',
  'organization_id',
  'is_primary',
  'sort_order',
] as const;

function valuesEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (a == null && b == null) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!Object.is(a[i], b[i])) return false;
    }
    return true;
  }
  return false;
}

function hasAnyColumnChanged(
  record: Record<string, unknown> | null | undefined,
  oldRecord: Record<string, unknown> | null | undefined,
  columns: readonly string[]
): boolean {
  if (!record || !oldRecord) return true;
  return columns.some((col) => !valuesEqual(record[col], oldRecord[col]));
}

function readStringField(
  obj: Record<string, unknown> | null | undefined,
  key: string
): string | null {
  const val = obj?.[key];
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function collectUniqueTargets(
  entityType: WebhookSyncJob['entityType'],
  values: Array<string | null>
): WebhookSyncJob[] {
  const seen = new Set<string>();
  const jobs: WebhookSyncJob[] = [];
  for (const val of values) {
    if (!val || seen.has(val)) continue;
    seen.add(val);
    jobs.push({ entityType, target: val });
  }
  return jobs;
}

function checkPublishedSkipReason(
  op: SupabaseWebhookOp,
  record: Record<string, unknown> | null | undefined,
  oldRecord: Record<string, unknown> | null | undefined
): string | null {
  const newStatus = readStringField(record, 'status');
  const oldStatus = readStringField(oldRecord, 'status');

  if (op === 'INSERT' && newStatus !== null && newStatus !== 'published') {
    return 'unpublished_insert';
  }
  if (op === 'DELETE' && oldStatus !== null && oldStatus !== 'published') {
    return 'unpublished_delete';
  }
  if (
    op === 'UPDATE' &&
    newStatus !== null &&
    oldStatus !== null &&
    newStatus !== 'published' &&
    oldStatus !== 'published'
  ) {
    return 'unpublished_update';
  }
  return null;
}

export function isSupabaseWebhookShape(body: unknown): body is Record<string, unknown> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return false;
  return 'table' in body || 'record' in body || 'old_record' in body;
}

export function validateSupabaseWebhookPayload(
  body: Record<string, unknown>
): { ok: true; payload: SupabaseWebhookPayload } | { ok: false; error: string } {
  const rawType = typeof body.type === 'string' ? body.type.toUpperCase() : '';
  const rawTable = typeof body.table === 'string' ? body.table.trim() : '';

  if (!VALID_OPS.has(rawType)) {
    return {
      ok: false,
      error: `Invalid Supabase webhook "type": expected INSERT, UPDATE, or DELETE`,
    };
  }
  if (!rawTable) {
    return { ok: false, error: 'Missing Supabase webhook "table" field' };
  }

  const record =
    body.record && typeof body.record === 'object' && !Array.isArray(body.record)
      ? (body.record as Record<string, unknown>)
      : null;
  const old_record =
    body.old_record && typeof body.old_record === 'object' && !Array.isArray(body.old_record)
      ? (body.old_record as Record<string, unknown>)
      : null;

  return {
    ok: true,
    payload: {
      type: rawType as SupabaseWebhookOp,
      table: rawTable,
      schema: typeof body.schema === 'string' ? body.schema : undefined,
      record,
      old_record,
    },
  };
}

/**
 * Translates a raw Supabase Database Webhook payload into targeted Pulso sync jobs,
 * skipping unpublished draft churn and non-graph column updates (such as view_count).
 */
export function planSupabaseWebhookSync(payload: SupabaseWebhookPayload): WebhookPlanResult {
  const { type, table, record, old_record } = payload;

  switch (table) {
    case 'battles': {
      const statusSkip = checkPublishedSkipReason(type, record, old_record);
      if (statusSkip) return { jobs: [], skipReason: statusSkip };
      if (type === 'UPDATE' && !hasAnyColumnChanged(record, old_record, BATTLE_GRAPH_COLUMNS)) {
        return { jobs: [], skipReason: 'no_graph_fields_changed' };
      }
      const jobs = collectUniqueTargets('battle', [
        readStringField(record, 'id'),
        readStringField(old_record, 'id'),
      ]);
      return jobs.length > 0 ? { jobs } : { jobs: [], skipReason: 'missing_record_id' };
    }

    case 'battle_participants': {
      if (
        type === 'UPDATE' &&
        !hasAnyColumnChanged(record, old_record, PARTICIPANT_GRAPH_COLUMNS)
      ) {
        return { jobs: [], skipReason: 'no_graph_fields_changed' };
      }
      const jobs = collectUniqueTargets('battle', [
        readStringField(record, 'battle_id'),
        readStringField(old_record, 'battle_id'),
      ]);
      return jobs.length > 0 ? { jobs } : { jobs: [], skipReason: 'missing_battle_id' };
    }

    case 'emcees': {
      const statusSkip = checkPublishedSkipReason(type, record, old_record);
      if (statusSkip) return { jobs: [], skipReason: statusSkip };
      if (type === 'UPDATE' && !hasAnyColumnChanged(record, old_record, EMCEE_GRAPH_COLUMNS)) {
        return { jobs: [], skipReason: 'no_graph_fields_changed' };
      }
      const jobs = collectUniqueTargets('emcee', [
        readStringField(record, 'id'),
        readStringField(old_record, 'id'),
      ]);
      return jobs.length > 0 ? { jobs } : { jobs: [], skipReason: 'missing_record_id' };
    }

    case 'events': {
      const statusSkip = checkPublishedSkipReason(type, record, old_record);
      if (statusSkip) return { jobs: [], skipReason: statusSkip };
      if (type === 'UPDATE' && !hasAnyColumnChanged(record, old_record, EVENT_GRAPH_COLUMNS)) {
        return { jobs: [], skipReason: 'no_graph_fields_changed' };
      }
      const jobs = collectUniqueTargets('event', [
        readStringField(record, 'id'),
        readStringField(old_record, 'id'),
      ]);
      return jobs.length > 0 ? { jobs } : { jobs: [], skipReason: 'missing_record_id' };
    }

    case 'event_organizations': {
      if (type === 'UPDATE' && !hasAnyColumnChanged(record, old_record, EVENT_ORG_GRAPH_COLUMNS)) {
        return { jobs: [], skipReason: 'no_graph_fields_changed' };
      }
      const jobs = collectUniqueTargets('event', [
        readStringField(record, 'event_id'),
        readStringField(old_record, 'event_id'),
      ]);
      return jobs.length > 0 ? { jobs } : { jobs: [], skipReason: 'missing_event_id' };
    }

    default:
      return { jobs: [], skipReason: `ignored_table:${table}` };
  }
}
