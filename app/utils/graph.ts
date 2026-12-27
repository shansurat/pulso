import { GraphLink, GraphNode } from '../types/graph';

export function getEndpointId(
  endpoint: string | { id?: string } | null | undefined
): string {
  if (!endpoint) return '';
  if (typeof endpoint === 'string') return endpoint;
  return typeof endpoint.id === 'string' ? endpoint.id : '';
}

export function buildNodeMap(nodes: GraphNode[]): Map<string, GraphNode> {
  const map = new Map<string, GraphNode>();
  for (let i = 0; i < nodes.length; i++) {
    map.set(nodes[i].id, nodes[i]);
  }
  return map;
}

export interface NodeNeighborhood {
  /** Includes the selected nodeId plus all connected neighbors across teams & battle hubs. */
  nodeIds: Set<string>;
  /** Connected neighbors excluding the selected nodeId itself. */
  neighborIds: Set<string>;
  /** Links belonging to the expanded neighborhood. */
  links: Set<GraphLink>;
}

/**
 * Expands a selected node's 3-pass neighborhood in O(E):
 * 1. Direct neighbors (collecting Battle hubs and Team memberships)
 * 2. Team battles and opponents (excluding MEMBER_OF edges on opponent teams)
 * 3. All participants of any discovered Battle hubs (3-Way / Royal Rumble)
 */
export function collectNodeNeighborhood(
  nodeId: string,
  nodeById: Map<string, GraphNode>,
  links: GraphLink[]
): NodeNeighborhood {
  const nodeIds = new Set<string>([nodeId]);
  const neighborIds = new Set<string>();
  const matchedLinks = new Set<GraphLink>();
  const hubIds = new Set<string>();
  const teamIds = new Set<string>();

  const addNeighbor = (id: string) => {
    nodeIds.add(id);
    if (id !== nodeId) neighborIds.add(id);
  };

  // Pass 1: direct neighbors, Battle hubs, and Teams the node is a member of
  for (let i = 0; i < links.length; i++) {
    const link = links[i];
    const sourceId = getEndpointId(link.source);
    const targetId = getEndpointId(link.target);

    if (sourceId === nodeId) {
      matchedLinks.add(link);
      addNeighbor(targetId);
      const targetGroup = nodeById.get(targetId)?.group;
      if (targetGroup === 'Battle') hubIds.add(targetId);
      if (targetGroup === 'Team' && link.type === 'MEMBER_OF') teamIds.add(targetId);
    } else if (targetId === nodeId) {
      matchedLinks.add(link);
      addNeighbor(sourceId);
      const sourceGroup = nodeById.get(sourceId)?.group;
      if (sourceGroup === 'Battle') hubIds.add(sourceId);
      if (sourceGroup === 'Team' && link.type === 'MEMBER_OF') teamIds.add(sourceId);
    }
  }

  // Pass 2: battles and opponents of any Teams this node belongs to
  if (teamIds.size > 0) {
    for (let i = 0; i < links.length; i++) {
      const link = links[i];
      if (link.type === 'MEMBER_OF') continue;

      const sourceId = getEndpointId(link.source);
      const targetId = getEndpointId(link.target);

      if (teamIds.has(sourceId)) {
        matchedLinks.add(link);
        addNeighbor(targetId);
        if (nodeById.get(targetId)?.group === 'Battle') hubIds.add(targetId);
      } else if (teamIds.has(targetId)) {
        matchedLinks.add(link);
        addNeighbor(sourceId);
        if (nodeById.get(sourceId)?.group === 'Battle') hubIds.add(sourceId);
      }
    }
  }

  // Pass 3: expand all participants of discovered Battle hubs
  if (hubIds.size > 0) {
    for (let i = 0; i < links.length; i++) {
      const link = links[i];
      const sourceId = getEndpointId(link.source);
      const targetId = getEndpointId(link.target);

      if (hubIds.has(sourceId)) {
        matchedLinks.add(link);
        addNeighbor(targetId);
      } else if (hubIds.has(targetId)) {
        matchedLinks.add(link);
        addNeighbor(sourceId);
      }
    }
  }

  return { nodeIds, neighborIds, links: matchedLinks };
}
