import { getAuthenticatedAdmin } from '@/lib/admin-auth';
import { getInfrastructureHealth, getNeo4jStats, getSyncLogs } from './actions';
import { SyncDriftCard } from './components/SyncDriftCard';
import { KeepAliveHealthCard } from './components/KeepAliveHealthCard';
import { GraphStatsCard } from './components/GraphStatsCard';
import { SyncLogsCard } from './components/SyncLogsCard';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const maxDuration = 60;

export default async function AdminDashboardPage() {
  const auth = await getAuthenticatedAdmin();
  if (!auth.isAdmin) {
    return null;
  }

  const [statsRes, logsRes, health] = await Promise.all([
    getNeo4jStats(),
    getSyncLogs(),
    getInfrastructureHealth(),
  ]);

  return (
    <div className="w-full space-y-10">
      <SyncDriftCard drift={health.drift} />
      <KeepAliveHealthCard neo4j={health.neo4j} cache={health.cache} />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 pt-2">
        <GraphStatsCard
          stats={statsRes.success ? statsRes.data : null}
          error={statsRes.success ? null : statsRes.error}
        />
        <SyncLogsCard
          logs={logsRes.success ? logsRes.data : []}
          error={logsRes.success ? null : logsRes.error}
        />
      </div>
    </div>
  );
}
