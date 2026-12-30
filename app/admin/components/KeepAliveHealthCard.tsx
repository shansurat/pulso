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
    <section>
      <div className="flex items-center justify-between gap-3 mb-3">
        <h2 className="text-[10px] uppercase tracking-widest text-neutral-400 font-semibold">
          Health
        </h2>
        <span
          className={`inline-flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-widest font-semibold ${
            neo4j.reachable ? 'text-[#4ade80]' : 'text-[#f87171]'
          }`}
        >
          <span
            className={`w-1.5 h-1.5 ${neo4j.reachable ? 'bg-[#4ade80]' : 'bg-[#f87171]'}`}
            aria-hidden="true"
          />
          <span>{neo4j.reachable ? 'Reachable' : 'Offline'}</span>
        </span>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 border-y border-neutral-800/80 lg:divide-x divide-neutral-800/80">
        <div className="py-3.5 pr-4 lg:py-4 lg:pl-0 border-b border-neutral-900 lg:border-b-0">
          <span className="block text-[9px] uppercase tracking-widest text-neutral-500 font-semibold mb-1.5">
            Neo4j Ping
          </span>
          <span
            className="block font-mono tabular-nums text-sm font-semibold text-neutral-100"
            title={neo4j.lastPing ?? undefined}
            suppressHydrationWarning
          >
            {formatRelativeTime(neo4j.lastPing)}
          </span>
          {neo4j.pingCount != null && (
            <span className="block font-mono tabular-nums text-[10px] text-neutral-500 mt-1">
              {neo4j.pingCount.toLocaleString()} pings
            </span>
          )}
        </div>

        <div className="py-3.5 pl-4 lg:py-4 lg:px-4 border-b border-neutral-900 lg:border-b-0">
          <span className="block text-[9px] uppercase tracking-widest text-neutral-500 font-semibold mb-1.5">
            Redis Snapshot
          </span>
          <span
            className={`block font-mono text-sm font-semibold ${
              cache.hasSnapshot ? 'text-[#4ade80]' : 'text-[#eab308]'
            }`}
          >
            {cache.redisConfigured ? (cache.hasSnapshot ? 'Ready' : 'Empty') : 'Unconfigured'}
          </span>
          {cache.meta && (
            <span
              className="block font-mono tabular-nums text-[10px] text-neutral-500 mt-1"
              title={cache.meta.updatedAt}
              suppressHydrationWarning
            >
              {cache.meta.nodeCount.toLocaleString()} nodes &middot;{' '}
              {formatRelativeTime(cache.meta.updatedAt)}
            </span>
          )}
        </div>

        <div className="py-3.5 pr-4 lg:py-4 lg:px-4">
          <span className="block text-[9px] uppercase tracking-widest text-neutral-500 font-semibold mb-1.5">
            Fresh Cache
          </span>
          <span
            className={`block font-mono text-sm font-semibold ${
              cache.hasFreshCache ? 'text-[#4ade80]' : 'text-neutral-400'
            }`}
          >
            {cache.hasFreshCache ? 'Warm' : 'Cold'}
          </span>
        </div>

        <div className="py-3.5 pl-4 lg:py-4 lg:pl-4 lg:pr-0">
          <span className="block text-[9px] uppercase tracking-widest text-neutral-500 font-semibold mb-1.5">
            Last Cron
          </span>
          <span
            className="block font-mono tabular-nums text-sm font-semibold text-neutral-100"
            title={cache.lastKeepalive ?? undefined}
            suppressHydrationWarning
          >
            {formatRelativeTime(cache.lastKeepalive)}
          </span>
        </div>
      </div>

      {!neo4j.reachable && neo4j.error && (
        <p className="mt-4 border-l-2 border-[#f87171] pl-3 font-mono text-[11px] text-[#f87171] leading-relaxed">
          {neo4j.error}
        </p>
      )}

      <HealthControls />
    </section>
  );
}
