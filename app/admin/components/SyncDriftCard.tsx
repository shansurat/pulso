import type { SyncDriftReport } from '@/lib/neo4j-sync';
import { SyncControls } from '../SyncControls';

interface DriftCellProps {
  label: string;
  neo4jCount: number;
  supabaseCount: number;
  reachable: boolean;
  className?: string;
}

function DriftComparisonCell({
  label,
  neo4jCount,
  supabaseCount,
  reachable,
  className = '',
}: DriftCellProps) {
  const delta = neo4jCount - supabaseCount;
  const hasDrift = reachable && delta !== 0;

  return (
    <div className={className}>
      <span className="block text-[9px] uppercase tracking-widest text-neutral-500 font-semibold mb-1.5">
        {label}
      </span>
      <div className="font-mono tabular-nums text-base font-semibold text-white leading-tight">
        {neo4jCount.toLocaleString()}
        <span className="text-neutral-600 text-xs font-normal">
          {' '}
          / {supabaseCount.toLocaleString()}
        </span>
      </div>
      {hasDrift && (
        <span className="block mt-1 font-mono tabular-nums text-[11px] font-semibold text-[#eab308]">
          {delta > 0 ? `+${delta.toLocaleString()}` : delta.toLocaleString()}
        </span>
      )}
    </div>
  );
}

export function SyncDriftCard({ drift }: { drift: SyncDriftReport }) {
  const statusConfig = !drift.neo4j.reachable
    ? {
        label: 'Offline',
        dotClass: 'bg-[#f87171]',
        textClass: 'text-[#f87171]',
      }
    : drift.inSync
      ? {
          label: 'In Sync',
          dotClass: 'bg-[#4ade80]',
          textClass: 'text-[#4ade80]',
        }
      : {
          label: 'Drift',
          dotClass: 'bg-[#eab308]',
          textClass: 'text-[#eab308]',
        };

  const missingParts: string[] = [];
  if (drift.neo4j.battlesMissingViews > 0) {
    missingParts.push(`${drift.neo4j.battlesMissingViews.toLocaleString()} views`);
  }
  if (drift.neo4j.battlesMissingName > 0) {
    missingParts.push(`${drift.neo4j.battlesMissingName.toLocaleString()} names`);
  }
  const hasMetadataIssues = drift.neo4j.reachable && missingParts.length > 0;

  return (
    <section>
      <div className="flex items-center justify-between gap-3 mb-3">
        <h2 className="text-[10px] uppercase tracking-widest text-neutral-400 font-semibold">
          Sync
        </h2>
        <span
          className={`inline-flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-widest font-semibold ${statusConfig.textClass}`}
        >
          <span className={`w-1.5 h-1.5 ${statusConfig.dotClass}`} aria-hidden="true" />
          <span>{statusConfig.label}</span>
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 border-y border-neutral-800/80 sm:divide-x divide-neutral-800/80">
        <DriftComparisonCell
          label="Emcees"
          neo4jCount={drift.neo4j.emcees}
          supabaseCount={drift.supabase.emcees}
          reachable={drift.neo4j.reachable}
          className="py-3.5 pr-4 sm:py-4 sm:pl-0 border-b border-neutral-900 sm:border-b-0"
        />
        <DriftComparisonCell
          label="Battles"
          neo4jCount={drift.neo4j.battles}
          supabaseCount={drift.supabase.battles}
          reachable={drift.neo4j.reachable}
          className="py-3.5 pl-4 sm:py-4 sm:px-4 border-b border-neutral-900 sm:border-b-0"
        />
        <DriftComparisonCell
          label="Events"
          neo4jCount={drift.neo4j.events}
          supabaseCount={drift.supabase.events}
          reachable={drift.neo4j.reachable}
          className="py-3.5 pr-4 sm:py-4 sm:px-4 border-b border-neutral-900 sm:border-b-0"
        />

        <div className="py-3.5 pl-4 sm:py-4 sm:px-4 border-b border-neutral-900 sm:border-b-0">
          <span className="block text-[9px] uppercase tracking-widest text-neutral-500 font-semibold mb-1.5">
            Teams
          </span>
          <div className="font-mono tabular-nums text-base font-semibold text-white leading-tight">
            {drift.neo4j.teams.toLocaleString()}
          </div>
        </div>

        <div className="col-span-2 sm:col-span-1 py-3.5 sm:py-4 sm:pl-4">
          <span className="block text-[9px] uppercase tracking-widest text-neutral-500 font-semibold mb-1.5">
            Metadata
          </span>
          <div
            className={`font-mono tabular-nums text-sm font-semibold leading-snug ${
              !drift.neo4j.reachable
                ? 'text-neutral-600'
                : hasMetadataIssues
                  ? 'text-[#eab308]'
                  : 'text-neutral-300'
            }`}
          >
            {!drift.neo4j.reachable
              ? '—'
              : hasMetadataIssues
                ? missingParts.join(' · ')
                : '0 missing'}
          </div>
        </div>
      </div>

      {(!drift.neo4j.reachable || !drift.ok) && (drift.neo4j.error || drift.error) && (
        <p className="mt-4 border-l-2 border-[#f87171] pl-3 font-mono text-[11px] text-[#f87171] leading-relaxed">
          {drift.neo4j.error || drift.error}
        </p>
      )}

      <SyncControls />
    </section>
  );
}
