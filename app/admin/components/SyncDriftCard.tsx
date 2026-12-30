import type { SyncDriftReport } from '@/lib/neo4j-sync';
import { SyncControls } from '../SyncControls';
import { formatRelativeTime } from './formatTime';

interface DriftTileProps {
  label: string;
  neo4jCount: number;
  supabaseCount: number;
  reachable: boolean;
}

function DriftComparisonTile({ label, neo4jCount, supabaseCount, reachable }: DriftTileProps) {
  const delta = neo4jCount - supabaseCount;
  const hasDrift = reachable && delta !== 0;

  return (
    <div
      className={`bg-neutral-950 border rounded-none p-3.5 ${
        hasDrift ? 'border-neutral-800 border-t-2 border-t-[#eab308]' : 'border-neutral-800/80'
      }`}
    >
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <span className="text-[9px] uppercase tracking-widest text-neutral-500 font-semibold">
          {label}
        </span>
        {reachable && (
          <span
            className={`text-[9px] font-mono tabular-nums font-semibold ${
              delta === 0 ? 'text-[#4ade80]' : 'text-[#eab308]'
            }`}
          >
            {delta === 0 ? 'OK' : delta > 0 ? `+${delta}` : `${delta}`}
          </span>
        )}
      </div>
      <div className="font-mono tabular-nums text-base font-semibold text-white leading-tight">
        {neo4jCount.toLocaleString()}
        <span className="text-neutral-600 text-xs font-normal">
          {' '}
          / {supabaseCount.toLocaleString()}
        </span>
      </div>
      <span className="block text-[10px] text-neutral-600 mt-1">Neo4j / Published</span>
    </div>
  );
}

export function SyncDriftCard({ drift }: { drift: SyncDriftReport }) {
  const statusConfig = !drift.neo4j.reachable
    ? {
        label: 'Neo4j Offline',
        dotClass: 'bg-[#f87171]',
        badgeClass: 'border-[#f87171]/30 bg-[#f87171]/10 text-[#f87171]',
      }
    : drift.inSync
      ? {
          label: 'In Sync',
          dotClass: 'bg-[#4ade80]',
          badgeClass: 'border-[#4ade80]/30 bg-[#4ade80]/10 text-[#4ade80]',
        }
      : {
          label: 'Drift Detected',
          dotClass: 'bg-[#eab308]',
          badgeClass: 'border-[#eab308]/30 bg-[#eab308]/10 text-[#eab308]',
        };

  const hasMetadataIssues =
    drift.neo4j.reachable &&
    (drift.neo4j.battlesMissingViews > 0 || drift.neo4j.battlesMissingName > 0);

  return (
    <section className="bg-[#0d0d0d] border border-neutral-800 rounded-none mb-5">
      {/* Section Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-neutral-800/80">
        <div className="flex items-center gap-3">
          <h2 className="text-[10px] uppercase tracking-widest text-neutral-300 font-semibold">
            Archive &rarr; Neo4j Sync
          </h2>
          <span
            className="text-[10px] font-mono text-neutral-600"
            title={drift.checkedAt}
            suppressHydrationWarning
          >
            Checked {formatRelativeTime(drift.checkedAt)}
          </span>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 px-2 py-0.5 border rounded-none text-[9px] font-mono uppercase tracking-widest font-semibold ${statusConfig.badgeClass}`}
        >
          <span className={`w-1.5 h-1.5 ${statusConfig.dotClass}`} aria-hidden="true" />
          <span>{statusConfig.label}</span>
        </span>
      </div>

      {/* Telemetry Tiles */}
      <div className="p-5">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          <DriftComparisonTile
            label="Emcees"
            neo4jCount={drift.neo4j.emcees}
            supabaseCount={drift.supabase.emcees}
            reachable={drift.neo4j.reachable}
          />
          <DriftComparisonTile
            label="Battles"
            neo4jCount={drift.neo4j.battles}
            supabaseCount={drift.supabase.battles}
            reachable={drift.neo4j.reachable}
          />
          <DriftComparisonTile
            label="Events"
            neo4jCount={drift.neo4j.events}
            supabaseCount={drift.supabase.events}
            reachable={drift.neo4j.reachable}
          />

          <div className="bg-neutral-950 border border-neutral-800/80 rounded-none p-3.5">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className="text-[9px] uppercase tracking-widest text-neutral-500 font-semibold">
                Team Hubs
              </span>
              <span className="w-1.5 h-1.5 bg-[#38bdf8]" aria-hidden="true" />
            </div>
            <div className="font-mono tabular-nums text-base font-semibold text-white leading-tight">
              {drift.neo4j.teams.toLocaleString()}
            </div>
            <span className="block text-[10px] text-neutral-600 mt-1">Synthesized 2v2+</span>
          </div>

          <div
            className={`col-span-2 sm:col-span-1 bg-neutral-950 border rounded-none p-3.5 ${
              hasMetadataIssues
                ? 'border-neutral-800 border-t-2 border-t-[#eab308]'
                : 'border-neutral-800/80'
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className="text-[9px] uppercase tracking-widest text-neutral-500 font-semibold">
                Metadata
              </span>
              {drift.neo4j.reachable && (
                <span
                  className={`text-[9px] font-mono uppercase font-semibold ${
                    hasMetadataIssues ? 'text-[#eab308]' : 'text-[#4ade80]'
                  }`}
                >
                  {hasMetadataIssues ? 'Check' : 'OK'}
                </span>
              )}
            </div>
            <div
              className={`font-mono tabular-nums text-sm font-semibold leading-tight ${
                hasMetadataIssues ? 'text-[#eab308]' : 'text-neutral-200'
              }`}
            >
              {drift.neo4j.battlesMissingViews.toLocaleString()} no views
            </div>
            <span className="block font-mono tabular-nums text-[10px] text-neutral-500 mt-1">
              {drift.neo4j.battlesMissingName.toLocaleString()} missing name
            </span>
          </div>
        </div>

        {(!drift.neo4j.reachable || !drift.ok) && (drift.neo4j.error || drift.error) && (
          <div className="mt-4 px-3.5 py-2.5 bg-[#f87171]/5 border border-[#f87171]/30 rounded-none font-mono text-[11px] text-[#f87171] leading-relaxed">
            {drift.neo4j.error || drift.error}
          </div>
        )}

        <SyncControls />
      </div>
    </section>
  );
}
