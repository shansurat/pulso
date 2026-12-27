import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { verifyApiSecret } from '@/lib/api-auth';
import { invalidateFreshGraphCache } from '@/lib/graph-cache';
import { fetchGraphDataForVisualization } from '@/lib/graph-data';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const auth = verifyApiSecret(request, ['WEBHOOK_SECRET', 'CRON_SECRET'], {
    allowWebhookHeader: true,
  });
  if (!auth.authorized) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  await invalidateFreshGraphCache();
  const result = await fetchGraphDataForVisualization({ bypassFreshCache: true });

  revalidatePath('/');
  revalidatePath('/admin');

  if (!result.success) {
    return NextResponse.json(
      { ok: false, error: result.error || 'Failed to rebuild graph cache' },
      { status: 503 }
    );
  }

  return NextResponse.json({
    ok: true,
    revalidatedAt: new Date().toISOString(),
    isStale: Boolean(result.isStale),
    nodeCount: result.data?.nodes.length ?? 0,
    linkCount: result.data?.links.length ?? 0,
  });
}
