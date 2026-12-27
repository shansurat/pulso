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

  const stats = statsRes.success ? statsRes.data : { nodes: [], relationships: [] };
  const logs = logsRes.success ? logsRes.data : [];

  return (
    <div className="w-full">
      <div className="mb-10">
        <h1 className="text-3xl font-semibold text-[#FFFFFF] tracking-tight mb-2">
          Admin Dashboard
        </h1>
        <p className="text-[#A3A3A3] text-sm">
          Supabase &rarr; Neo4j synchronization control plane, AuraDB keep-alive status, cache snapshot, and sync logs.
        </p>
      </div>

      <SyncDriftCard drift={health.drift} />
      <KeepAliveHealthCard neo4j={health.neo4j} cache={health.cache} />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-12">
        <GraphStatsCard stats={stats} />
        <SyncLogsCard logs={logs} />
      </div>
    </div>
  );
}
