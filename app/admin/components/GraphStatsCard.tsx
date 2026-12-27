import type { Neo4jStatsData } from '../actions';

export function GraphStatsCard({ stats }: { stats: Neo4jStatsData }) {
  const totalNodes = stats.nodes.reduce((acc, curr) => acc + curr.count, 0);
  const totalRelationships = stats.relationships.reduce((acc, curr) => acc + curr.count, 0);

  return (
    <div className="bg-white/[0.02] border border-white/5 rounded-xl p-6">
      <h2 className="text-sm font-medium text-[#A3A3A3] uppercase tracking-wider mb-4">
        Graph Statistics
      </h2>
      <div className="space-y-4">
        <div className="flex justify-between items-center pb-4 border-b border-white/5">
          <span className="text-[#EFEFEF]">Total Nodes</span>
          <span className="text-2xl font-bold text-white">{totalNodes}</span>
        </div>
        {stats.nodes.map((node) => (
          <div key={node.label ?? 'unlabeled'} className="flex justify-between items-center text-sm">
            <span className="text-[#888888]">{node.label ?? 'Unlabeled'}</span>
            <span className="text-[#EFEFEF]">{node.count}</span>
          </div>
        ))}

        <div className="flex justify-between items-center py-4 border-b border-t border-white/5 mt-4">
          <span className="text-[#EFEFEF]">Total Relationships</span>
          <span className="text-2xl font-bold text-white">{totalRelationships}</span>
        </div>
        {stats.relationships.map((rel) => (
          <div key={rel.type} className="flex justify-between items-center text-sm">
            <span className="text-[#888888]">{rel.type}</span>
            <span className="text-[#EFEFEF]">{rel.count}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
