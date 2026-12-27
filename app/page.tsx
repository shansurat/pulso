import { fetchGraphDataForVisualization } from '@/lib/graph-data';
import GraphClient from './ForceGraphWrapper';

// Enable Incremental Static Regeneration (ISR) - cached for 1 hour at edge, on-demand revalidated on updates
export const revalidate = 3600;

export default async function VisualizationPage() {
  const result = await fetchGraphDataForVisualization();
  const graphData = result.success && result.data ? result.data : { nodes: [], links: [] };

  return (
    <div className="w-full h-[100dvh] bg-black text-white relative overflow-hidden">
      <div className="w-full h-full">
        <GraphClient graphData={graphData} />
      </div>
    </div>
  );
}
