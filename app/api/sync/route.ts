import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { verifyApiSecret } from '@/lib/api-auth';
import {
  refreshAllViewCounts,
  syncAllFromSupabase,
  syncSingleBattle,
  syncSingleEmcee,
  syncSingleEvent,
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

  let body: { mode?: SyncMode; target?: string; publishedOnly?: boolean } = {};
  try {
    const raw = await request.text();
    if (raw.trim()) {
      body = JSON.parse(raw);
    }
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON request body' }, { status: 400 });
  }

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
      result = await refreshAllViewCounts();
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
