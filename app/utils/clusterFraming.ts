import { GraphLink, GraphNode } from '../types/graph';
import { getEndpointId } from './graph';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface ClusterCameraTarget {
  position: Vec3;
  lookAt: Vec3;
  distance: number;
  dir: Vec3;
  clusterSize: number;
  totalSize: number;
  hasSatellites: boolean;
}

export interface ClusterFramingOptions {
  mode?: 'core' | 'all';
  aspect: number;
  fovDeg?: number;
  isMobile?: boolean;
  preferredDir?: Vec3 | null;
}

const DEFAULT_DIR_RAW: Vec3 = { x: 0.16, y: 0.1, z: 1.0 };

function normalizeVec3(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  if (!Number.isFinite(len) || len < 1e-5) {
    const defLen = Math.hypot(DEFAULT_DIR_RAW.x, DEFAULT_DIR_RAW.y, DEFAULT_DIR_RAW.z);
    return {
      x: DEFAULT_DIR_RAW.x / defLen,
      y: DEFAULT_DIR_RAW.y / defLen,
      z: DEFAULT_DIR_RAW.z / defLen,
    };
  }
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

export const INITIAL_CLUSTER_CAMERA_DIR: Vec3 = normalizeVec3(DEFAULT_DIR_RAW);

/**
 * Computes an aspect-aware camera position and lookAt target centered on the
 * largest connected component's degree-weighted core (excluding disconnected
 * satellite islands and trimming wispy peripheral outliers).
 */
export function computeClusterCameraTarget(
  nodes: GraphNode[],
  links: GraphLink[],
  options: ClusterFramingOptions
): ClusterCameraTarget | null {
  const {
    mode = 'core',
    aspect,
    fovDeg = 60,
    isMobile = false,
    preferredDir = null,
  } = options;

  const validNodeById = new Map<string, GraphNode & { x: number; y: number; z: number }>();
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    const rx = typeof n.targetX === 'number' && Number.isFinite(n.targetX) ? n.targetX : n.x;
    const ry = typeof n.targetY === 'number' && Number.isFinite(n.targetY) ? n.targetY : n.y;
    const rz = typeof n.targetZ === 'number' && Number.isFinite(n.targetZ) ? n.targetZ : n.z;
    if (
      typeof rx === 'number' &&
      typeof ry === 'number' &&
      typeof rz === 'number' &&
      Number.isFinite(rx) &&
      Number.isFinite(ry) &&
      Number.isFinite(rz)
    ) {
      validNodeById.set(n.id, { ...n, x: rx, y: ry, z: rz });
    }
  }

  const totalSize = validNodeById.size;
  if (totalSize === 0) return null;

  // Build undirected adjacency list over all visible links (including MEMBER_OF)
  const adjacency = new Map<string, Set<string>>();
  validNodeById.forEach((_, id) => adjacency.set(id, new Set<string>()));

  for (let i = 0; i < links.length; i++) {
    const sId = getEndpointId(links[i].source);
    const tId = getEndpointId(links[i].target);
    if (!sId || !tId || sId === tId) continue;
    const sAdj = adjacency.get(sId);
    const tAdj = adjacency.get(tId);
    if (sAdj && tAdj) {
      sAdj.add(tId);
      tAdj.add(sId);
    }
  }

  // Partition connected components via BFS to locate the Giant Connected Component (GCC)
  const visited = new Set<string>();
  let largestComponent: string[] = [];

  validNodeById.forEach((_, startId) => {
    if (visited.has(startId)) return;
    const component: string[] = [];
    const queue: string[] = [startId];
    visited.add(startId);

    for (let head = 0; head < queue.length; head++) {
      const curr = queue[head];
      component.push(curr);
      const neighbors = adjacency.get(curr);
      if (neighbors) {
        neighbors.forEach((nextId) => {
          if (!visited.has(nextId)) {
            visited.add(nextId);
            queue.push(nextId);
          }
        });
      }
    }

    if (component.length > largestComponent.length) {
      largestComponent = component;
    }
  });

  // Use GCC when a dominant main cluster exists; fall back to all visible nodes for fragmented filters
  const useMainComponent =
    mode === 'core' && largestComponent.length >= Math.max(10, Math.floor(totalSize * 0.3));

  const targetIds = useMainComponent ? largestComponent : Array.from(validNodeById.keys());
  const clusterSize = targetIds.length;
  const hasSatellites = largestComponent.length < totalSize;

  // Sub-linear degree-weighted centroid balances the dense FlipTop core against neighboring leagues
  let sumX = 0;
  let sumY = 0;
  let sumZ = 0;
  let sumW = 0;

  for (let i = 0; i < targetIds.length; i++) {
    const id = targetIds[i];
    const node = validNodeById.get(id)!;
    const deg = adjacency.get(id)?.size ?? 0;
    const weight = 1 + Math.sqrt(deg);
    sumX += node.x * weight;
    sumY += node.y * weight;
    sumZ += node.z * weight;
    sumW += weight;
  }

  const lookAt: Vec3 =
    sumW > 0
      ? { x: sumX / sumW, y: sumY / sumW, z: sumZ / sumW }
      : { x: 0, y: 0, z: 0 };

  // Compute radial distances from the core centroid
  const distances = new Array<number>(targetIds.length);
  for (let i = 0; i < targetIds.length; i++) {
    const node = validNodeById.get(targetIds[i])!;
    distances[i] = Math.hypot(node.x - lookAt.x, node.y - lookAt.y, node.z - lookAt.z);
  }
  distances.sort((a, b) => a - b);

  // Frame at 89th percentile in 'core' mode so all major league galaxies & meta-channels sit cleanly in view
  let frameRadius: number;
  if (mode === 'core' && targetIds.length >= 25) {
    const p89Index = Math.min(distances.length - 1, Math.floor((distances.length - 1) * 0.89));
    frameRadius = distances[p89Index];
  } else {
    frameRadius = distances[distances.length - 1] ?? 100;
  }

  // Exact aspect-aware perspective framing distance
  const safeAspect = Number.isFinite(aspect) && aspect > 0.1 ? aspect : 16 / 9;
  const safeFovRad = ((Number.isFinite(fovDeg) && fovDeg > 10 && fovDeg < 140 ? fovDeg : 60) * Math.PI) / 180;
  const vHalf = safeFovRad / 2;
  const hHalf = Math.atan(Math.tan(vHalf) * safeAspect);
  const limitingHalf = Math.min(vHalf, hHalf);
  const fillFraction = isMobile ? 0.88 : 0.85;

  const rawDistance = frameRadius / (Math.tan(limitingHalf) * fillFraction);
  const distance = Math.max(180, Number.isFinite(rawDistance) ? rawDistance : 450);

  const dir = preferredDir ? normalizeVec3(preferredDir) : INITIAL_CLUSTER_CAMERA_DIR;

  return {
    position: {
      x: lookAt.x + dir.x * distance,
      y: lookAt.y + dir.y * distance,
      z: lookAt.z + dir.z * distance,
    },
    lookAt,
    distance,
    dir,
    clusterSize,
    totalSize,
    hasSatellites,
  };
}
