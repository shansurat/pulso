import { getAuthenticatedAdmin } from '@/lib/admin-auth';
import { getInfrastructureHealth, getNeo4jStats, getSyncLogs } from './actions';
import { HealthControls } from './HealthControls';
import { SyncControls } from './SyncControls';
import { formatDistanceToNow } from 'date-fns';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const maxDuration = 60;

function formatRelativeTime(isoValue: string | null | undefined): string {
  if (!isoValue) return 'Never';
  const parsed = new Date(isoValue);
  if (Number.isNaN(parsed.getTime())) return 'Unknown';
  return formatDistanceToNow(parsed, { addSuffix: true });
}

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

  const stats = statsRes.success && statsRes.data ? statsRes.data : { nodes: [], relationships: [] };
  const logs = logsRes.success && logsRes.data ? logsRes.data : [];
  const { drift } = health;

  const totalNodes = stats.nodes.reduce((acc: number, curr: { count: number }) => acc + curr.count, 0);
  const totalRelationships = stats.relationships.reduce((acc: number, curr: { count: number }) => acc + curr.count, 0);

  return (
    <div className="w-full">
      <div className="mb-10">
        <h1 className="text-3xl font-semibold text-[#FFFFFF] tracking-tight mb-2">Admin Dashboard</h1>
        <p className="text-[#A3A3A3] text-sm">
          Supabase &rarr; Neo4j synchronization control plane, AuraDB keep-alive status, cache snapshot, and sync logs.
        </p>
      </div>

      <div className="bg-white/[0.02] border border-white/5 rounded-xl p-6 mb-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h2 className="text-sm font-medium text-[#A3A3A3] uppercase tracking-wider">
            Supabase &rarr; Neo4j Sync Control
          </h2>
          <span
            className={`text-xs px-2.5 py-1 rounded-full ${
              !drift.neo4j.reachable
                ? 'bg-red-950/30 text-red-400'
                : drift.inSync
                  ? 'bg-green-950/30 text-green-400'
                  : 'bg-amber-950/30 text-amber-400'
            }`}
          >
            {!drift.neo4j.reachable
              ? 'Neo4j Offline'
              : drift.inSync
                ? 'In Sync'
                : 'Drift Detected'}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-sm">
          <div className="bg-white/[0.01] border border-white/5 rounded-lg p-3">
            <span className="block text-xs text-[#888888] mb-1">Emcees</span>
            <span className="text-[#EFEFEF] font-medium">
              {drift.neo4j.emcees} <span className="text-[#666666]">/ {drift.supabase.emcees}</span>
            </span>
            <span className="block text-[11px] text-[#666666] mt-0.5">Neo4j / Published</span>
          </div>

          <div className="bg-white/[0.01] border border-white/5 rounded-lg p-3">
            <span className="block text-xs text-[#888888] mb-1">Battles</span>
            <span className="text-[#EFEFEF] font-medium">
              {drift.neo4j.battles} <span className="text-[#666666]">/ {drift.supabase.battles}</span>
            </span>
            <span className="block text-[11px] text-[#666666] mt-0.5">Neo4j / Published</span>
          </div>

          <div className="bg-white/[0.01] border border-white/5 rounded-lg p-3">
            <span className="block text-xs text-[#888888] mb-1">Events</span>
            <span className="text-[#EFEFEF] font-medium">
              {drift.neo4j.events} <span className="text-[#666666]">/ {drift.supabase.events}</span>
            </span>
            <span className="block text-[11px] text-[#666666] mt-0.5">Neo4j / Published</span>
          </div>

          <div className="bg-white/[0.01] border border-white/5 rounded-lg p-3">
            <span className="block text-xs text-[#888888] mb-1">Team Hubs</span>
            <span className="text-[#EFEFEF] font-medium">{drift.neo4j.teams}</span>
            <span className="block text-[11px] text-[#666666] mt-0.5">Derived from 2v2+</span>
          </div>

          <div className="bg-white/[0.01] border border-white/5 rounded-lg p-3">
            <span className="block text-xs text-[#888888] mb-1">Battle Metadata</span>
            <span
              className={`font-medium ${
                drift.neo4j.battlesMissingViews > 0 || drift.neo4j.battlesMissingName > 0
                  ? 'text-amber-400'
                  : 'text-green-400'
              }`}
            >
              {drift.neo4j.battlesMissingViews} no views
            </span>
            <span className="block text-[11px] text-[#666666] mt-0.5">
              {drift.neo4j.battlesMissingName} missing name
            </span>
          </div>
        </div>

        <SyncControls />
      </div>

      <div className="bg-white/[0.02] border border-white/5 rounded-xl p-6 mb-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h2 className="text-sm font-medium text-[#A3A3A3] uppercase tracking-wider">Keep-Alive &amp; Cache Health</h2>
          <span
            className={`text-xs px-2.5 py-1 rounded-full ${
              health.neo4j.reachable
                ? 'bg-green-950/30 text-green-400'
                : 'bg-red-950/30 text-red-400'
            }`}
          >
            {health.neo4j.reachable ? 'Neo4j Reachable' : 'Neo4j Offline / Paused'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
          <div className="bg-white/[0.01] border border-white/5 rounded-lg p-3">
            <span className="block text-xs text-[#888888] mb-1">Last Neo4j Write Ping</span>
            <span className="text-[#EFEFEF] font-medium">
              {formatRelativeTime(health.neo4j.lastPing)}
            </span>
            {health.neo4j.pingCount != null && (
              <span className="block text-xs text-[#666666] mt-0.5">
                Total pings: {health.neo4j.pingCount}
              </span>
            )}
          </div>

          <div className="bg-white/[0.01] border border-white/5 rounded-lg p-3">
            <span className="block text-xs text-[#888888] mb-1">Redis Snapshot Fallback</span>
            <span className={`font-medium ${health.cache.hasSnapshot ? 'text-green-400' : 'text-amber-400'}`}>
              {health.cache.redisConfigured
                ? (health.cache.hasSnapshot ? 'Ready' : 'Empty')
                : 'Redis Not Configured'}
            </span>
            {health.cache.meta && (
              <span className="block text-xs text-[#666666] mt-0.5">
                {health.cache.meta.nodeCount} nodes &middot; {formatRelativeTime(health.cache.meta.updatedAt)}
              </span>
            )}
          </div>

          <div className="bg-white/[0.01] border border-white/5 rounded-lg p-3">
            <span className="block text-xs text-[#888888] mb-1">Fresh Cache (6h TTL)</span>
            <span className="text-[#EFEFEF] font-medium">
              {health.cache.hasFreshCache ? 'Warm' : 'Expired / Cold'}
            </span>
          </div>

          <div className="bg-white/[0.01] border border-white/5 rounded-lg p-3">
            <span className="block text-xs text-[#888888] mb-1">Last Keep-Alive Run</span>
            <span className="text-[#EFEFEF] font-medium">
              {formatRelativeTime(health.cache.lastKeepalive)}
            </span>
          </div>
        </div>

        {!health.neo4j.reachable && health.neo4j.error && (
          <p className="text-xs text-red-400 mt-3">{health.neo4j.error}</p>
        )}

        <HealthControls />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-12">
        <div className="bg-white/[0.02] border border-white/5 rounded-xl p-6">
          <h2 className="text-sm font-medium text-[#A3A3A3] uppercase tracking-wider mb-4">Graph Statistics</h2>
          <div className="space-y-4">
            <div className="flex justify-between items-center pb-4 border-b border-white/5">
              <span className="text-[#EFEFEF]">Total Nodes</span>
              <span className="text-2xl font-bold text-white">{totalNodes}</span>
            </div>
            {stats.nodes.map((node: { label: string | null; count: number }) => (
              <div key={node.label ?? 'unlabeled'} className="flex justify-between items-center text-sm">
                <span className="text-[#888888]">{node.label ?? 'Unlabeled'}</span>
                <span className="text-[#EFEFEF]">{node.count}</span>
              </div>
            ))}

            <div className="flex justify-between items-center py-4 border-b border-t border-white/5 mt-4">
              <span className="text-[#EFEFEF]">Total Relationships</span>
              <span className="text-2xl font-bold text-white">{totalRelationships}</span>
            </div>
            {stats.relationships.map((rel: { type: string; count: number }) => (
              <div key={rel.type} className="flex justify-between items-center text-sm">
                <span className="text-[#888888]">{rel.type}</span>
                <span className="text-[#EFEFEF]">{rel.count}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white/[0.02] border border-white/5 rounded-xl p-6 flex flex-col h-full">
          <h2 className="text-sm font-medium text-[#A3A3A3] uppercase tracking-wider mb-4">Recent Sync Logs</h2>
          <div className="flex-1 overflow-y-auto max-h-[400px] pr-2">
            {logs.length === 0 ? (
              <p className="text-sm text-[#888888]">No sync logs found.</p>
            ) : (
              <ul className="space-y-3">
                {logs.map((log: {
                  id: string;
                  operation_type: string;
                  table_name: string;
                  status: string;
                  record_id?: string | null;
                  created_at: string;
                  error_message?: string | null;
                }) => (
                  <li key={log.id} className="text-sm bg-white/[0.01] border border-white/5 p-3 rounded-lg flex flex-col gap-1">
                    <div className="flex justify-between items-start">
                      <span className="font-medium text-[#EFEFEF]">
                        {log.operation_type} <span className="text-[#A3A3A3]">on</span> {log.table_name}
                      </span>
                      <span className={`text-xs px-2 py-1 rounded-full ${log.status === 'SUCCESS' ? 'bg-green-950/30 text-green-400' : 'bg-red-950/30 text-red-400'}`}>
                        {log.status}
                      </span>
                    </div>
                    <div className="text-xs text-[#888888] flex justify-between">
                      <span>{log.record_id ? `Record: ${log.record_id.slice(0, 8)}...` : 'Batch / All records'}</span>
                      <span>{formatRelativeTime(log.created_at)}</span>
                    </div>
                    {log.error_message && (
                      <p className={`text-xs mt-1 ${log.status === 'SUCCESS' ? 'text-[#888888]' : 'text-red-400'}`}>
                        {log.error_message}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
