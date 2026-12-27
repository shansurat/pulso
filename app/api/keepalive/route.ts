import { NextResponse } from 'next/server';
import { verifyApiSecret } from '@/lib/api-auth';
import {
  pingNeo4jKeepAlive,
  pingRedisKeepAlive,
  pingSupabaseKeepAlive,
} from '@/lib/keepalive';
import { fetchGraphDataForVisualization } from '@/lib/graph-data';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = verifyApiSecret(request, ['CRON_SECRET']);
  if (!auth.authorized) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const [neo4j, supabase, redis] = await Promise.all([
    pingNeo4jKeepAlive(),
    pingSupabaseKeepAlive(),
    pingRedisKeepAlive(),
  ]);

  let snapshotWarmed = false;
  if (neo4j.status === 'ok' && redis.status === 'ok' && !redis.snapshotExists) {
    const warmResult = await fetchGraphDataForVisualization({ bypassFreshCache: true });
    snapshotWarmed = Boolean(warmResult.success && !warmResult.isStale);
  }

  const hasCriticalFailure =
    neo4j.status === 'error' || supabase.status === 'error' || redis.status === 'error';

  return NextResponse.json(
    {
      ok: !hasCriticalFailure,
      timestamp: new Date().toISOString(),
      neo4j,
      supabase,
      redis: { ...redis, snapshotWarmed },
    },
    { status: hasCriticalFailure ? 503 : 200 }
  );
}
