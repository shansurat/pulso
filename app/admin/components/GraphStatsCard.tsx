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
    <section>
      <div className="pb-2.5 border-b border-neutral-800/80 mb-5">
        <h2 className="text-[10px] uppercase tracking-widest text-neutral-400 font-semibold">
          Topology
        </h2>
      </div>

      {error ? (
        <p className="border-l-2 border-[#f87171] pl-3 font-mono text-[11px] text-[#f87171] leading-relaxed">
          {error}
        </p>
      ) : (
        <div className="space-y-6">
          <div>
            <div className="flex items-baseline justify-between mb-2">
              <span className="text-[9px] uppercase tracking-widest text-neutral-500 font-semibold">
                Nodes
              </span>
              <span className="font-mono tabular-nums text-xs font-semibold text-white">
                {totalNodes.toLocaleString()}
              </span>
            </div>
            <div className="divide-y divide-neutral-900 border-t border-neutral-900">
              {nodes.map((node) => (
                <div key={node.label} className="flex items-center justify-between py-2 text-xs">
                  <span className="flex items-center gap-2 text-neutral-300">
                    <span
                      className="w-1.5 h-1.5 shrink-0"
                      style={{ backgroundColor: LABEL_ACCENTS[node.label] ?? '#525252' }}
                      aria-hidden="true"
                    />
                    <span>{node.label}</span>
                  </span>
                  <span className="font-mono tabular-nums text-neutral-200">
                    {node.count.toLocaleString()}
                  </span>
                </div>
              ))}
              {nodes.length === 0 && (
                <div className="py-2 text-xs font-mono text-neutral-600">None</div>
              )}
            </div>
          </div>

          <div>
            <div className="flex items-baseline justify-between mb-2">
              <span className="text-[9px] uppercase tracking-widest text-neutral-500 font-semibold">
                Edges
              </span>
              <span className="font-mono tabular-nums text-xs font-semibold text-white">
                {totalRelationships.toLocaleString()}
              </span>
            </div>
            <div className="divide-y divide-neutral-900 border-t border-neutral-900">
              {relationships.map((rel) => (
                <div key={rel.type} className="flex items-center justify-between py-2 text-xs">
                  <span className="flex items-center gap-2 font-mono text-[11px] text-neutral-300">
                    <span
                      className="w-2.5 h-0.5 shrink-0"
                      style={{ backgroundColor: REL_ACCENTS[rel.type] ?? '#525252' }}
                      aria-hidden="true"
                    />
                    <span>{rel.type}</span>
                  </span>
                  <span className="font-mono tabular-nums text-neutral-200">
                    {rel.count.toLocaleString()}
                  </span>
                </div>
              ))}
              {relationships.length === 0 && (
                <div className="py-2 text-xs font-mono text-neutral-600">None</div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
