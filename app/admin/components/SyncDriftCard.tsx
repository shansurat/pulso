import type { SyncDriftReport } from '@/lib/neo4j-sync';
import { SyncControls } from '../SyncControls';

export function SyncDriftCard({ drift }: { drift: SyncDriftReport }) {
  return (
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

      {(!drift.neo4j.reachable || !drift.ok) && (drift.neo4j.error || drift.error) && (
        <p className="text-xs text-red-400 mt-3">{drift.neo4j.error || drift.error}</p>
      )}

      <SyncControls />
    </div>
  );
}
