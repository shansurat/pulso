import type { Neo4jStatsData } from '../actions';

const LABEL_ACCENTS: Record<string, string> = {
  Emcee: '#a3a3a3',
  Team: '#38bdf8',
  Battle: '#eab308',
  Event: '#a855f7',
};

const REL_ACCENTS: Record<string, string> = {
  DEFEATED: '#eab308',
  BATTLED: '#a3a3a3',
  MEMBER_OF: '#0ea5e9',
  HELD_AT: '#737373',
};

interface GraphStatsCardProps {
  stats: Neo4jStatsData | null;
  error?: string | null;
}

export function GraphStatsCard({ stats, error }: GraphStatsCardProps) {
  const nodes = stats?.nodes ?? [];
  const relationships = stats?.relationships ?? [];
  const totalNodes = nodes.reduce((acc, curr) => acc + curr.count, 0);
  const totalRelationships = relationships.reduce((acc, curr) => acc + curr.count, 0);

  return (
    <section className="bg-[#0d0d0d] border border-neutral-800 rounded-none flex flex-col">
      <div className="px-5 py-3.5 border-b border-neutral-800/80 flex items-center justify-between">
        <h2 className="text-[10px] uppercase tracking-widest text-neutral-300 font-semibold">
          Graph Topology
        </h2>
        <span className="text-[9px] font-mono uppercase tracking-widest text-neutral-600">
          Neo4j Read Model
        </span>
      </div>

      {error ? (
        <div className="p-5">
          <div className="px-3.5 py-2.5 bg-[#f87171]/5 border border-[#f87171]/30 rounded-none font-mono text-[11px] text-[#f87171] leading-relaxed">
            {error}
          </div>
        </div>
      ) : (
        <div className="p-5 space-y-5">
          {/* Summary Totals */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="bg-neutral-950 border border-neutral-800/80 rounded-none p-3.5">
              <span className="block text-[9px] uppercase tracking-widest text-neutral-500 font-semibold mb-1">
                Total Nodes
              </span>
              <span className="font-mono tabular-nums text-xl font-bold text-white">
                {totalNodes.toLocaleString()}
              </span>
            </div>
            <div className="bg-neutral-950 border border-neutral-800/80 rounded-none p-3.5">
              <span className="block text-[9px] uppercase tracking-widest text-neutral-500 font-semibold mb-1">
                Total Edges
              </span>
              <span className="font-mono tabular-nums text-xl font-bold text-white">
                {totalRelationships.toLocaleString()}
              </span>
            </div>
          </div>

          {/* Node Labels Breakdown */}
          <div>
            <span className="block text-[9px] uppercase tracking-widest text-neutral-500 font-semibold mb-2">
              Nodes by Label
            </span>
            <div className="divide-y divide-neutral-900 border-t border-b border-neutral-900">
              {nodes.map((node) => (
                <div
                  key={node.label}
                  className="flex items-center justify-between py-2 text-xs"
                >
                  <span className="flex items-center gap-2 text-neutral-300">
                    <span
                      className="w-1.5 h-1.5 shrink-0"
                      style={{ backgroundColor: LABEL_ACCENTS[node.label] ?? '#525252' }}
                      aria-hidden="true"
                    />
                    <span>{node.label}</span>
                  </span>
                  <span className="font-mono tabular-nums text-neutral-100">
                    {node.count.toLocaleString()}
                  </span>
                </div>
              ))}
              {nodes.length === 0 && (
                <div className="py-2.5 text-xs text-neutral-600">No nodes recorded.</div>
              )}
            </div>
          </div>

          {/* Relationship Types Breakdown */}
          <div>
            <span className="block text-[9px] uppercase tracking-widest text-neutral-500 font-semibold mb-2">
              Edges by Type
            </span>
            <div className="divide-y divide-neutral-900 border-t border-b border-neutral-900">
              {relationships.map((rel) => (
                <div
                  key={rel.type}
                  className="flex items-center justify-between py-2 text-xs"
                >
                  <span className="flex items-center gap-2 font-mono text-[11px] text-neutral-300">
                    <span
                      className="w-2.5 h-0.5 shrink-0"
                      style={{ backgroundColor: REL_ACCENTS[rel.type] ?? '#525252' }}
                      aria-hidden="true"
                    />
                    <span>{rel.type}</span>
                  </span>
                  <span className="font-mono tabular-nums text-neutral-100">
                    {rel.count.toLocaleString()}
                  </span>
                </div>
              ))}
              {relationships.length === 0 && (
                <div className="py-2.5 text-xs text-neutral-600">No relationships recorded.</div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
