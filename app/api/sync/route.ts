import { after, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { verifyApiSecret } from '@/lib/api-auth';
import { invalidateFreshGraphCache } from '@/lib/graph-cache';
import {
  isSupabaseWebhookShape,
  planSupabaseWebhookSync,
  refreshAllViewCounts,
  scheduleVisualizationCacheRefresh,
  syncAllFromSupabase,
  syncSingleBattle,
  syncSingleEmcee,
  syncSingleEvent,
  type TargetedSyncSummary,
  validateSupabaseWebhookPayload,
} from '@/lib/neo4j-sync';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

type SyncMode = 'full' | 'views' | 'battle' | 'emcee' | 'event';

export async function POST(request: Request) {
  const auth = verifyApiSecret(request, ['WEBHOOK_SECRET', 'CRON_SECRET'], {
    allowWebhookHeader: true,
  });
  if (!auth.authorized) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  let parsedBody: unknown = {};
  try {
    const raw = await request.text();
    if (raw.trim()) {
      parsedBody = JSON.parse(raw);
    }
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON request body' }, { status: 400 });
  }

  // 1. Raw Supabase Database Webhook adapter ({ type, table, schema, record, old_record })
  if (isSupabaseWebhookShape(parsedBody)) {
    const validated = validateSupabaseWebhookPayload(parsedBody);
    if (!validated.ok) {
      return NextResponse.json({ ok: false, error: validated.error }, { status: 400 });
    }

    const { payload } = validated;
    const plan = planSupabaseWebhookSync(payload);

    if (plan.jobs.length === 0) {
      return NextResponse.json({
        ok: true,
        source: 'supabase_webhook',
        table: payload.table,
        type: payload.type,
        skipped: true,
        reason: plan.skipReason ?? 'no_op',
        results: [],
      });
    }

    const results: TargetedSyncSummary[] = [];
    for (const job of plan.jobs) {
      const opts = { skipCacheRefresh: true, ignoreMissing: true, coalesceOnLock: true };
      const summary =
        job.entityType === 'battle'
          ? await syncSingleBattle(job.target, opts)
          : job.entityType === 'emcee'
            ? await syncSingleEmcee(job.target, opts)
            : await syncSingleEvent(job.target, opts);
      results.push(summary);
    }

    const allOk = results.every((r) => r.ok);
    const mutated = results.some(
      (r) => r.ok && r.action !== 'skipped' && r.action !== 'coalesced'
    );
    const coalesced = results.length > 0 && results.every((r) => r.action === 'coalesced');

    if (mutated) {
      await invalidateFreshGraphCache();
      revalidatePath('/');
      revalidatePath('/admin');
      after(async () => {
        try {
          await scheduleVisualizationCacheRefresh();
        } catch (err) {
          console.warn('Background visualization cache refresh failed:', err);
        }
      });
    }

    return NextResponse.json(
      {
        ok: allOk,
        source: 'supabase_webhook',
        table: payload.table,
        type: payload.type,
        mutated,
        coalesced,
        results,
      },
      { status: allOk ? 200 : 503 }
    );
  }

  // 2. Explicit Pulso API / CLI format ({ mode, target?, publishedOnly? })
  const body = (parsedBody && typeof parsedBody === 'object' ? parsedBody : {}) as {
    mode?: SyncMode;
    target?: string;
    publishedOnly?: boolean;
  };
  const mode: SyncMode = body.mode ?? 'full';
  const target = typeof body.target === 'string' ? body.target.trim() : '';

  if ((mode === 'battle' || mode === 'emcee' || mode === 'event') && !target) {
    return NextResponse.json(
      { ok: false, error: `Missing "target" ID or slug for mode "${mode}"` },
      { status: 400 }
    );
  }

  let result;
  switch (mode) {
    case 'full':
      result = await syncAllFromSupabase({ publishedOnly: body.publishedOnly ?? true });
      break;
    case 'views':
      result = await refreshAllViewCounts({ publishedOnly: body.publishedOnly ?? true });
      break;
    case 'battle':
      result = await syncSingleBattle(target);
      break;
    case 'emcee':
      result = await syncSingleEmcee(target);
      break;
    case 'event':
      result = await syncSingleEvent(target);
      break;
    default:
      return NextResponse.json(
        { ok: false, error: `Unsupported sync mode "${String(mode)}"` },
        { status: 400 }
      );
  }

  revalidatePath('/');
  revalidatePath('/admin');

  return NextResponse.json(result, { status: result.ok ? 200 : 503 });
}
