import type { GraphCacheHealth } from '@/lib/graph-cache';
import type { Neo4jKeepAliveStatus } from '@/lib/keepalive';
import { HealthControls } from '../HealthControls';
import { formatRelativeTime } from './formatTime';

interface KeepAliveHealthCardProps {
  neo4j: Neo4jKeepAliveStatus;
  cache: GraphCacheHealth;
}

export function KeepAliveHealthCard({ neo4j, cache }: KeepAliveHealthCardProps) {
  return (
    <div className="bg-white/[0.02] border border-white/5 rounded-xl p-6 mb-6">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <h2 className="text-sm font-medium text-[#A3A3A3] uppercase tracking-wider">
          Keep-Alive &amp; Cache Health
        </h2>
        <span
          className={`text-xs px-2.5 py-1 rounded-full ${
            neo4j.reachable
              ? 'bg-green-950/30 text-green-400'
              : 'bg-red-950/30 text-red-400'
          }`}
        >
          {neo4j.reachable ? 'Neo4j Reachable' : 'Neo4j Offline / Paused'}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
        <div className="bg-white/[0.01] border border-white/5 rounded-lg p-3">
          <span className="block text-xs text-[#888888] mb-1">Last Neo4j Write Ping</span>
          <span className="text-[#EFEFEF] font-medium">
            {formatRelativeTime(neo4j.lastPing)}
          </span>
          {neo4j.pingCount != null && (
            <span className="block text-xs text-[#666666] mt-0.5">
              Total pings: {neo4j.pingCount}
            </span>
          )}
        </div>

        <div className="bg-white/[0.01] border border-white/5 rounded-lg p-3">
          <span className="block text-xs text-[#888888] mb-1">Redis Snapshot Fallback</span>
          <span className={`font-medium ${cache.hasSnapshot ? 'text-green-400' : 'text-amber-400'}`}>
            {cache.redisConfigured
              ? cache.hasSnapshot
                ? 'Ready'
                : 'Empty'
              : 'Redis Not Configured'}
          </span>
          {cache.meta && (
            <span className="block text-xs text-[#666666] mt-0.5">
              {cache.meta.nodeCount} nodes &middot; {formatRelativeTime(cache.meta.updatedAt)}
            </span>
          )}
        </div>

        <div className="bg-white/[0.01] border border-white/5 rounded-lg p-3">
          <span className="block text-xs text-[#888888] mb-1">Fresh Cache (6h TTL)</span>
          <span className="text-[#EFEFEF] font-medium">
            {cache.hasFreshCache ? 'Warm' : 'Expired / Cold'}
          </span>
        </div>

        <div className="bg-white/[0.01] border border-white/5 rounded-lg p-3">
          <span className="block text-xs text-[#888888] mb-1">Last Keep-Alive Run</span>
          <span className="text-[#EFEFEF] font-medium">
            {formatRelativeTime(cache.lastKeepalive)}
          </span>
        </div>
      </div>

      {!neo4j.reachable && neo4j.error && (
        <p className="text-xs text-red-400 mt-3">{neo4j.error}</p>
      )}

      <HealthControls />
    </div>
  );
}
