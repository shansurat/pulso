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
    <div className="w-full">
      <div className="mb-6 pb-5 border-b border-neutral-900">
        <span className="block text-[9px] font-mono uppercase tracking-[0.22em] text-neutral-500 mb-1.5">
          Control Plane
        </span>
        <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
          Archive &rarr; Graph Synchronization
        </h1>
        <p className="text-neutral-500 text-xs mt-1">
          Reconcile published Rap Battle Archives records to Neo4j AuraDB, monitor keep-alive heartbeats, and inspect cache &amp; sync logs.
        </p>
      </div>

      <SyncDriftCard drift={health.drift} />
      <KeepAliveHealthCard neo4j={health.neo4j} cache={health.cache} />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mb-8">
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
