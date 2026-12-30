import {
  forceCenter,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  forceZ,
} from 'd3-force-3d';

export interface PhysicsNodeInput {
  id: string;
  group?: string;
  x?: number;
  y?: number;
  z?: number;
}

export interface PhysicsLinkInput {
  source: string | { id: string };
  target: string | { id: string };
  type?: string;
}

export interface EquilibriumLayoutOptions {
  /** Number of d3-force-3d ticks to run (default 210 for converged server equilibrium). */
  ticks?: number;
  /** Simulation alpha decay rate (default 0.03 so 210 ticks reaches alpha < 0.002). */
  alphaDecay?: number;
  /** Seed from existing coordinates (softly compressed) to preserve spatial orientation on filter morphs. */
  preserveSeedPositions?: boolean;
  /** Round output coordinates to 0.1 precision to keep cached Redis payloads compact. */
  roundCoords?: boolean;
}

interface SimNode {
  id: string;
  deg: number;
  x?: number;
  y?: number;
  z?: number;
}

interface SimLink {
  source: string | SimNode;
  target: string | SimNode;
  type: string;
}

const HUB_LINK_TYPES = new Set(['WON', 'LOST', 'PARTICIPATED_IN']);

function resolveEndpointId(endpoint: string | { id: string }): string {
  return typeof endpoint === 'object' ? endpoint.id : endpoint;
}

/**
 * Computes a converged, spherically balanced 3D constellation equilibrium layout.
 * Shared between server-side cache precomputation (`lib/graph-data.ts`) and focused
 * client-side filter subsets (`useGraphData.ts`) so equilibrium form stays consistent.
 */
export function computeEquilibriumPositions(
  nodes: ReadonlyArray<PhysicsNodeInput>,
  links: ReadonlyArray<PhysicsLinkInput>,
  options: EquilibriumLayoutOptions = {}
): Map<string, { x: number; y: number; z: number }> {
  const coordsMap = new Map<string, { x: number; y: number; z: number }>();
  if (nodes.length === 0) return coordsMap;

  const {
    ticks = 160,
    alphaDecay = 0.04,
    preserveSeedPositions = false,
    roundCoords = false,
  } = options;

  const validIds = new Set<string>();
  const degreeById = new Map<string, number>();

  for (let i = 0; i < nodes.length; i++) {
    const id = nodes[i].id;
    validIds.add(id);
    degreeById.set(id, 0);
  }

  const simLinks: SimLink[] = [];
  for (let i = 0; i < links.length; i++) {
    const l = links[i];
    if (!l.source || !l.target) continue;
    const sId = resolveEndpointId(l.source);
    const tId = resolveEndpointId(l.target);
    if (!validIds.has(sId) || !validIds.has(tId) || sId === tId) continue;

    const type = l.type || 'BATTLED';
    simLinks.push({ source: sId, target: tId, type });

    if (type !== 'MEMBER_OF') {
      degreeById.set(sId, (degreeById.get(sId) ?? 0) + 1);
      degreeById.set(tId, (degreeById.get(tId) ?? 0) + 1);
    }
  }

  // Compute centroid of existing coordinates if preserving orientation for filter re-layouts
  let seedCx = 0;
  let seedCy = 0;
  let seedCz = 0;
  let seedCount = 0;
  if (preserveSeedPositions) {
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      if (
        typeof n.x === 'number' &&
        typeof n.y === 'number' &&
        typeof n.z === 'number' &&
        Number.isFinite(n.x) &&
        Number.isFinite(n.y) &&
        Number.isFinite(n.z)
      ) {
        seedCx += n.x;
        seedCy += n.y;
        seedCz += n.z;
        seedCount++;
      }
    }
    if (seedCount > 0) {
      seedCx /= seedCount;
      seedCy /= seedCount;
      seedCz /= seedCount;
    }
  }

  const simNodes: SimNode[] = nodes.map((n) => {
    const base: SimNode = {
      id: n.id,
      deg: degreeById.get(n.id) ?? 0,
    };
    if (
      preserveSeedPositions &&
      typeof n.x === 'number' &&
      typeof n.y === 'number' &&
      typeof n.z === 'number' &&
      Number.isFinite(n.x) &&
      Number.isFinite(n.y) &&
      Number.isFinite(n.z)
    ) {
      base.x = (n.x - seedCx) * 0.65;
      base.y = (n.y - seedCy) * 0.65;
      base.z = (n.z - seedCz) * 0.65;
    }
    return base;
  });

  const isSmallGraph = nodes.length < 80;
  const chargeStrength = isSmallGraph ? -62 : -75;
  const gravityStrength = (d: SimNode) => (d.deg >= 12 ? 0.085 : 0.055);

  const linkForce = forceLink(simLinks)
    .id((d: SimNode) => d.id)
    .distance((l: SimLink) => {
      if (l.type === 'MEMBER_OF') return 14;
      if (HUB_LINK_TYPES.has(l.type)) return 22;
      return 38;
    })
    .strength((l: SimLink) => {
      if (l.type === 'MEMBER_OF') return 0.9;
      if (HUB_LINK_TYPES.has(l.type)) return 0.55;
      const sNode = l.source as SimNode;
      const tNode = l.target as SimNode;
      const sd = Math.max(1, sNode.deg ?? degreeById.get(sNode.id) ?? 1);
      const td = Math.max(1, tNode.deg ?? degreeById.get(tNode.id) ?? 1);
      return 1 / Math.min(sd, td);
    });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sim = (forceSimulation as any)(simNodes, 3)
    .alphaDecay(alphaDecay)
    .velocityDecay(0.35)
    .force('link', linkForce)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .force('charge', (forceManyBody as any)().strength(chargeStrength).distanceMax(260).theta(1.25))
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .force('center', (forceCenter as any)())
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .force('x', (forceX as any)(0).strength(gravityStrength))
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .force('y', (forceY as any)(0).strength(gravityStrength))
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .force('z', (forceZ as any)(0).strength(gravityStrength))
    .stop();

  for (let i = 0; i < ticks; i++) {
    sim.tick();
  }

  for (let i = 0; i < simNodes.length; i++) {
    const sn = simNodes[i];
    const x = Number.isFinite(sn.x) ? (sn.x as number) : 0;
    const y = Number.isFinite(sn.y) ? (sn.y as number) : 0;
    const z = Number.isFinite(sn.z) ? (sn.z as number) : 0;
    coordsMap.set(
      sn.id,
      roundCoords
        ? {
            x: Math.round(x * 10) / 10,
            y: Math.round(y * 10) / 10,
            z: Math.round(z * 10) / 10,
          }
        : { x, y, z }
    );
  }

  return coordsMap;
}

export function applyEquilibriumLayout<T extends PhysicsNodeInput>(
  nodes: ReadonlyArray<T>,
  links: ReadonlyArray<PhysicsLinkInput>,
  options: EquilibriumLayoutOptions = {}
): T[] {
  const coordsMap = computeEquilibriumPositions(nodes, links, options);
  return nodes.map((n) => {
    const c = coordsMap.get(n.id);
    return c ? { ...n, x: c.x, y: c.y, z: c.z } : n;
  });
}
