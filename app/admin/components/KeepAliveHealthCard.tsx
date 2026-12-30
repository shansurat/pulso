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
    <section className="bg-[#0d0d0d] border border-neutral-800 rounded-none mb-5">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-neutral-800/80">
        <h2 className="text-[10px] uppercase tracking-widest text-neutral-300 font-semibold">
          Keep-Alive &amp; Cache Health
        </h2>
        <span
          className={`inline-flex items-center gap-1.5 px-2 py-0.5 border rounded-none text-[9px] font-mono uppercase tracking-widest font-semibold ${
            neo4j.reachable
              ? 'border-[#4ade80]/30 bg-[#4ade80]/10 text-[#4ade80]'
              : 'border-[#f87171]/30 bg-[#f87171]/10 text-[#f87171]'
          }`}
        >
          <span
            className={`w-1.5 h-1.5 ${neo4j.reachable ? 'bg-[#4ade80]' : 'bg-[#f87171]'}`}
            aria-hidden="true"
          />
          <span>{neo4j.reachable ? 'Neo4j Reachable' : 'Neo4j Offline / Paused'}</span>
        </span>
      </div>

      <div className="p-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="bg-neutral-950 border border-neutral-800/80 rounded-none p-3.5">
            <span className="block text-[9px] uppercase tracking-widest text-neutral-500 font-semibold mb-1.5">
              Last Neo4j Write Ping
            </span>
            <span
              className="block font-mono tabular-nums text-sm font-semibold text-neutral-100"
              title={neo4j.lastPing ?? undefined}
              suppressHydrationWarning
            >
              {formatRelativeTime(neo4j.lastPing)}
            </span>
            <span className="block font-mono tabular-nums text-[10px] text-neutral-600 mt-1">
              {neo4j.pingCount != null
                ? `Total pings: ${neo4j.pingCount.toLocaleString()}`
                : 'No heartbeat recorded yet'}
            </span>
          </div>

          <div className="bg-neutral-950 border border-neutral-800/80 rounded-none p-3.5">
            <span className="block text-[9px] uppercase tracking-widest text-neutral-500 font-semibold mb-1.5">
              Redis Snapshot Fallback
            </span>
            <span
              className={`block font-mono text-sm font-semibold ${
                cache.hasSnapshot ? 'text-[#4ade80]' : 'text-[#eab308]'
              }`}
            >
              {cache.redisConfigured
                ? cache.hasSnapshot
                  ? 'Ready'
                  : 'Empty'
                : 'Not Configured'}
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

          <div className="bg-neutral-950 border border-neutral-800/80 rounded-none p-3.5">
            <span className="block text-[9px] uppercase tracking-widest text-neutral-500 font-semibold mb-1.5">
              Fresh Cache (6h TTL)
            </span>
            <span
              className={`block font-mono text-sm font-semibold ${
                cache.hasFreshCache ? 'text-[#4ade80]' : 'text-neutral-400'
              }`}
            >
              {cache.hasFreshCache ? 'Warm' : 'Cold / Expired'}
            </span>
            <span className="block text-[10px] text-neutral-600 mt-1">
              Upstash Redis ISR layer
            </span>
          </div>

          <div className="bg-neutral-950 border border-neutral-800/80 rounded-none p-3.5">
            <span className="block text-[9px] uppercase tracking-widest text-neutral-500 font-semibold mb-1.5">
              Last Keep-Alive Run
            </span>
            <span
              className="block font-mono tabular-nums text-sm font-semibold text-neutral-100"
              title={cache.lastKeepalive ?? undefined}
              suppressHydrationWarning
            >
              {formatRelativeTime(cache.lastKeepalive)}
            </span>
            <span className="block text-[10px] text-neutral-600 mt-1">
              Daily cron / manual ping
            </span>
          </div>
        </div>

        {!neo4j.reachable && neo4j.error && (
          <div className="mt-4 px-3.5 py-2.5 bg-[#f87171]/5 border border-[#f87171]/30 rounded-none font-mono text-[11px] text-[#f87171] leading-relaxed">
            {neo4j.error}
          </div>
        )}

        <HealthControls />
      </div>
    </section>
  );
}
