import {
  forceCenter,
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  forceZ,
} from 'd3-force-3d';
import { UNASSIGNED_LEAGUE } from './leagues';
import { computeKCoreNumbers, detectLouvainCommunities } from './graphTopology';

/**
 * Increment whenever the equilibrium layout algorithm changes so cached
 * Redis payloads can be upgraded cleanly (and recomputed in-memory in dev
 * without mutating production Redis).
 */
export const GRAPH_LAYOUT_VERSION = 4;

export interface PhysicsNodeInput {
  id: string;
  group?: string;
  x?: number;
  y?: number;
  z?: number;
  memberIds?: string[];
  match_format?: string | null;
}

export interface PhysicsLinkInput {
  source: string | { id: string };
  target: string | { id: string };
  type?: string;
  leagues?: string[] | null;
}

export interface EquilibriumLayoutOptions {
  /** Phase 1 topology convergence ticks (auto-tuned per graph size and mode). */
  ticks?: number;
  /** Phase 2 zero-overlap collision polish ticks (auto-tuned per graph size). */
  polishTicks?: number;
  /** Phase 1 simulation alpha decay rate. */
  alphaDecay?: number;
  /** Seed from existing coordinates (softly compressed) to preserve spatial orientation on filter morphs. */
  preserveSeedPositions?: boolean;
  /** Round output coordinates to 0.1 precision to keep cached Redis payloads compact. */
  roundCoords?: boolean;
}

interface LeagueAnchor {
  x: number;
  y: number;
  z: number;
  visualR: number;
}

interface MetaLeagueNode {
  id: string;
  count: number;
  visualR: number;
  x: number;
  y: number;
}

interface MetaLeagueLink {
  source: string | MetaLeagueNode;
  target: string | MetaLeagueNode;
  shared: number;
}

interface SimNode {
  id: string;
  deg: number;
  r: number;
  inGcc: boolean;
  primaryLeague: string;
  /** Fraction of this node's battles in its primary league (1.0 = pure home, 0.5 = 50/50 crossover). */
  primaryShare: number;
  /** Normalized k-core depth within the node's home league [0..1] (1 = deep pillar, ~0 = newcomer). */
  normCore: number;
  /** Sub-community key `${league}:${commIdx}` for internal Louvain petals. */
  subKey: string;
  homeVisualR: number;
  fx0: number;
  fy0: number;
  fz0: number;
  x?: number;
  y?: number;
  z?: number;
  vx?: number;
  vy?: number;
  vz?: number;
}

interface SimLink {
  source: string | SimNode;
  target: string | SimNode;
  type: string;
  isCrossLeague: boolean;
  isCrossSub: boolean;
}

const HUB_LINK_TYPES = new Set(['WON', 'LOST', 'PARTICIPATED_IN']);

function resolveEndpointId(endpoint: string | { id: string }): string {
  return typeof endpoint === 'object' ? endpoint.id : endpoint;
}

function deterministicHash01(str: string, seed = 7): number {
  let h = seed >>> 0;
  for (let i = 0; i < str.length; i++) {
    h = (Math.imul(h, 31) + str.charCodeAt(i)) >>> 0;
  }
  return (h % 10000) / 10000;
}

/**
 * Approximates each node's rendered 3D sphere/molecule radius (matching `nodeStyling.ts`)
 * so link distances, charge repulsion, and Phase 2 collision prevent sphere clipping.
 */
function estimateRenderedRadius(
  node: PhysicsNodeInput,
  battleCount: number,
  memberCount: number
): number {
  if (node.group === 'Battle') {
    return node.match_format === '3way' ? 4.5 : 5.2;
  }

  if (node.group === 'Team') {
    const base = 2.0 + Math.pow(Math.max(0, battleCount) / 8, 0.65) * 5.5;
    const mc = Math.max(2, node.memberIds?.length ?? memberCount);
    if (mc >= 4) return Math.max(5.8, Math.min(9.0, base * 1.65));
    if (mc === 3) return Math.max(4.6, Math.min(8.2, base * 1.35));
    return Math.max(2.6, Math.min(7.5, base));
  }

  return Math.max(1.0, Math.min(12.0, 1.0 + Math.pow(Math.max(0, battleCount) / 40, 0.6) * 11.0));
}

/**
 * Stage 1 — True 2.5D Meta-Graph League Anchor Solver:
 * Treats every active league as a super-node sized by its visual radius, links leagues
 * by shared crossover emcees, and enforces guaranteed non-overlapping dark channels
 * with widescreen XY framing and graceful ±Z depth parallax. Works for any future league.
 */
function computeMetaGraphAnchors(
  primaryCounts: Map<string, number>,
  nodeLeagueCounts: Map<string, Map<string, number>>,
  scale: number
): Map<string, LeagueAnchor> {
  const ranked = Array.from(primaryCounts.entries())
    .filter(([lg, count]) => lg !== UNASSIGNED_LEAGUE && count >= 1)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

  const anchors = new Map<string, LeagueAnchor>();
  if (ranked.length === 0) return anchors;

  const bridges = new Map<string, number>();
  nodeLeagueCounts.forEach((lMap) => {
    if (lMap.size < 2) return;
    const lgs = Array.from(lMap.keys()).filter((lg) => lg !== UNASSIGNED_LEAGUE);
    for (let i = 0; i < lgs.length; i++) {
      for (let j = i + 1; j < lgs.length; j++) {
        const key = lgs[i] < lgs[j] ? `${lgs[i]}|${lgs[j]}` : `${lgs[j]}|${lgs[i]}`;
        bridges.set(key, (bridges.get(key) ?? 0) + 1);
      }
    }
  });

  const metaNodes: MetaLeagueNode[] = ranked.map(([lg, count], idx) => {
    const visualR = (42 + Math.sqrt(count) * 11.2) * scale;
    const angle =
      idx === 0
        ? Math.PI * 0.62
        : idx === 1
          ? -Math.PI * 0.22
          : idx === 2
            ? -Math.PI * 0.8
            : idx === 3
              ? Math.PI * 0.12
              : ((idx - 3) / Math.max(1, ranked.length - 3)) * Math.PI * 2 + 0.55;
    const seedR = (idx === 0 ? 120 : 320 + idx * 35) * scale;
    return {
      id: lg,
      count,
      visualR,
      x: Math.cos(angle) * seedR,
      y: Math.sin(angle) * seedR * 0.82,
    };
  });

  const metaLinks: MetaLeagueLink[] = [];
  bridges.forEach((shared, key) => {
    const [a, b] = key.split('|');
    if (primaryCounts.has(a) && primaryCounts.has(b)) {
      metaLinks.push({ source: a, target: b, shared });
    }
  });

  const channelGap = 175 * scale;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mSim = (forceSimulation as any)(metaNodes, 2)
    .alphaDecay(0.05)
    .velocityDecay(0.4)
    .force(
      'link',
      forceLink(metaLinks)
        .id((d: MetaLeagueNode) => d.id)
        .distance((l: MetaLeagueLink) => {
          const s = l.source as MetaLeagueNode;
          const t = l.target as MetaLeagueNode;
          return (
            s.visualR +
            t.visualR +
            channelGap * (1.2 - Math.min(0.4, Math.log1p(l.shared) * 0.08))
          );
        })
        .strength((l: MetaLeagueLink) => Math.min(0.5, 0.08 + Math.log1p(l.shared) * 0.09))
    )
    .force(
      'charge',
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (forceManyBody as any)()
        .strength((d: MetaLeagueNode) => -(2200 + d.visualR * 26) * scale)
        .distanceMax(1600 * scale)
    )
    .force(
      'collide',
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (forceCollide as any)((d: MetaLeagueNode) => d.visualR + channelGap * 0.65)
        .strength(1.0)
        .iterations(4)
    )
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .force('center', (forceCenter as any)(0, 0))
    .stop();

  for (let i = 0; i < 120; i++) {
    mSim.tick();
  }

  for (let i = 0; i < metaNodes.length; i++) {
    const mn = metaNodes[i];
    const zDepth = (i % 2 === 0 ? 1 : -1) * (50 + ((i * 37) % 85)) * scale;
    anchors.set(mn.id, {
      x: mn.x * 1.08,
      y: mn.y * 0.86,
      z: zDepth,
      visualR: mn.visualR,
    });
  }

  return anchors;
}

/**
 * Multi-attractor League-Foci + k-Core Shell force:
 * - Pulls GCC nodes gently toward their league/sub-nebula focal anchor (softer on hubs & 50/50 bridges).
 * - Applies k-core radial stratification so deep league pillars anchor the inner heart while
 *   1-2 battle newcomers blossom cleanly into the outer corona.
 * - Orbits disconnected mini-islands politely outside their own home league's rim.
 */
function createArchipelagoFocusForce(focusStrength: number, shellStrength: number) {
  let simNodes: SimNode[] = [];

  const force = (alpha: number) => {
    const baseK = focusStrength * alpha;
    const satK = 0.1 * alpha;
    const shellK = shellStrength * alpha;

    for (let i = 0; i < simNodes.length; i++) {
      const d = simNodes[i];
      const x = d.x ?? 0;
      const y = d.y ?? 0;
      const z = d.z ?? 0;

      if (d.inGcc) {
        const shareBoost = 0.55 + 0.65 * d.primaryShare;
        const hubRelax = d.deg >= 12 ? 0.82 : 1.0;
        const k = baseK * shareBoost * hubRelax;
        d.vx = (d.vx ?? 0) + (d.fx0 - x) * k;
        d.vy = (d.vy ?? 0) + (d.fy0 - y) * k;
        d.vz = (d.vz ?? 0) + (d.fz0 - z) * k;

        if (shellK > 0 && d.primaryShare >= 0.72) {
          const dx = x - d.fx0;
          const dy = y - d.fy0;
          const dz = z - d.fz0;
          const r = Math.hypot(dx, dy, dz) || 1;
          const localR = d.homeVisualR * 0.55;
          const targetShellR = localR * (0.22 + 0.82 * (1 - d.normCore));
          const pull =
            ((targetShellR - r) / r) * shellK * (d.normCore < 0.35 ? 1.15 : 0.6);
          d.vx = (d.vx ?? 0) + dx * pull;
          d.vy = (d.vy ?? 0) + dy * pull;
          d.vz = (d.vz ?? 0) + dz * pull;
        }
      } else {
        const dx = x - d.fx0;
        const dy = y - d.fy0;
        const dz = z - d.fz0;
        const r = Math.hypot(dx, dy, dz);
        const targetLocalR = Math.max(95, d.homeVisualR * 1.1);

        if (r < 1e-4) {
          const phi = (i * 2.399963229728653) % (Math.PI * 2);
          const u = ((i * 0.618033988749895) % 1 + 1) % 1;
          const cosTheta = 1 - 2 * u;
          const sinTheta = Math.sqrt(Math.max(0, 1 - cosTheta * cosTheta));
          d.vx = (d.vx ?? 0) + sinTheta * Math.cos(phi) * targetLocalR * satK;
          d.vy = (d.vy ?? 0) + cosTheta * targetLocalR * satK;
          d.vz = (d.vz ?? 0) + sinTheta * Math.sin(phi) * targetLocalR * satK;
        } else {
          const pull = ((targetLocalR - r) / r) * satK;
          d.vx = (d.vx ?? 0) + dx * pull;
          d.vy = (d.vy ?? 0) + dy * pull;
          d.vz = (d.vz ?? 0) + dz * pull;
        }
      }
    }
  };

  force.initialize = (nodes: SimNode[]) => {
    simNodes = nodes;
  };

  return force;
}

/**
 * Custom 3D radial soft-shell force applied to disconnected mini-islands (`!inGcc`)
 * when viewing a single-league constellation centered at `(0, 0, 0)`.
 */
function createSatelliteOrbitForce(strength = 0.09) {
  let simNodes: SimNode[] = [];

  const force = (alpha: number) => {
    let sumR = 0;
    let gccCount = 0;
    let maxGccR = 0;

    for (let i = 0; i < simNodes.length; i++) {
      const d = simNodes[i];
      if (!d.inGcc) continue;
      const r = Math.hypot(d.x ?? 0, d.y ?? 0, d.z ?? 0);
      sumR += r;
      gccCount++;
      if (r > maxGccR) maxGccR = r;
    }

    if (gccCount === 0) return;
    const avgGccR = sumR / gccCount;
    const targetR = Math.max(avgGccR * 1.65, maxGccR * 0.96);
    if (targetR <= 0) return;

    const k = strength * alpha;
    for (let i = 0; i < simNodes.length; i++) {
      const d = simNodes[i];
      if (d.inGcc) continue;

      const x = d.x ?? 0;
      const y = d.y ?? 0;
      const z = d.z ?? 0;
      const r = Math.hypot(x, y, z);

      if (r < 1e-4) {
        const phi = (i * 2.399963229728653) % (Math.PI * 2);
        const u = ((i * 0.618033988749895) % 1 + 1) % 1;
        const cosTheta = 1 - 2 * u;
        const sinTheta = Math.sqrt(Math.max(0, 1 - cosTheta * cosTheta));
        d.vx = (d.vx ?? 0) + sinTheta * Math.cos(phi) * targetR * k;
        d.vy = (d.vy ?? 0) + cosTheta * targetR * k;
        d.vz = (d.vz ?? 0) + sinTheta * Math.sin(phi) * targetR * k;
        continue;
      }

      const factor = ((targetR - r) / r) * k;
      d.vx = (d.vx ?? 0) + x * factor;
      d.vy = (d.vy ?? 0) + y * factor;
      d.vz = (d.vz ?? 0) + z * factor;
    }
  };

  force.initialize = (nodes: SimNode[]) => {
    simNodes = nodes;
  };

  return force;
}

/**
 * Computes a converged, zero-overlap 3D equilibrium layout:
 * - Multi-league views (`>= 2` active leagues) run a 2.5D Meta-Graph League Solver +
 *   Multi-Level Louvain Sub-Nebulae inside large leagues (`>= 100` primary nodes) +
 *   k-core inner-heart / outer-corona stratification + LinLog-style relaxed bridges.
 * - Single-league views center cleanly around `(0, 0, 0)` (with Louvain sub-nebulae when `>= 100` nodes).
 */
export function computeEquilibriumPositions(
  nodes: ReadonlyArray<PhysicsNodeInput>,
  links: ReadonlyArray<PhysicsLinkInput>,
  options: EquilibriumLayoutOptions = {}
): Map<string, { x: number; y: number; z: number }> {
  const coordsMap = new Map<string, { x: number; y: number; z: number }>();
  if (nodes.length === 0) return coordsMap;

  const isSmallGraph = nodes.length < 100;
  const isSubsetScale = nodes.length <= 220;
  const scale = isSmallGraph ? 0.78 : isSubsetScale ? 0.88 : 1.0;

  const { preserveSeedPositions = false, roundCoords = false } = options;

  const validIds = new Set<string>();
  const nodeIds: string[] = new Array(nodes.length);
  const degreeById = new Map<string, number>();
  const adjacency = new Map<string, Set<string>>();
  const teamMemberCount = new Map<string, number>();
  const emceeTeams = new Map<string, Set<string>>();
  const nodeLeagueCounts = new Map<string, Map<string, number>>();

  for (let i = 0; i < nodes.length; i++) {
    const id = nodes[i].id;
    nodeIds[i] = id;
    validIds.add(id);
    degreeById.set(id, 0);
    adjacency.set(id, new Set<string>());
    nodeLeagueCounts.set(id, new Map<string, number>());
  }

  const rawValidLinks: Array<{ source: string; target: string; type: string }> = [];
  for (let i = 0; i < links.length; i++) {
    const l = links[i];
    if (!l.source || !l.target) continue;
    const sId = resolveEndpointId(l.source);
    const tId = resolveEndpointId(l.target);
    if (!validIds.has(sId) || !validIds.has(tId) || sId === tId) continue;

    const type = l.type || 'BATTLED';
    rawValidLinks.push({ source: sId, target: tId, type });

    adjacency.get(sId)!.add(tId);
    adjacency.get(tId)!.add(sId);

    if (type === 'MEMBER_OF') {
      teamMemberCount.set(tId, (teamMemberCount.get(tId) ?? 0) + 1);
      let teams = emceeTeams.get(sId);
      if (!teams) {
        teams = new Set<string>();
        emceeTeams.set(sId, teams);
      }
      teams.add(tId);
    } else {
      degreeById.set(sId, (degreeById.get(sId) ?? 0) + 1);
      degreeById.set(tId, (degreeById.get(tId) ?? 0) + 1);

      const linkLeagues =
        Array.isArray(l.leagues) && l.leagues.length > 0 ? l.leagues : [UNASSIGNED_LEAGUE];
      const sMap = nodeLeagueCounts.get(sId)!;
      const tMap = nodeLeagueCounts.get(tId)!;
      for (let j = 0; j < linkLeagues.length; j++) {
        const lg = linkLeagues[j]?.trim() || UNASSIGNED_LEAGUE;
        sMap.set(lg, (sMap.get(lg) ?? 0) + 1);
        tMap.set(lg, (tMap.get(lg) ?? 0) + 1);
      }
    }
  }

  // Propagate team league affinities onto member Emcees (at 0.5x weight)
  emceeTeams.forEach((teamSet, emceeId) => {
    const eMap = nodeLeagueCounts.get(emceeId);
    if (!eMap) return;
    teamSet.forEach((teamId) => {
      const tMap = nodeLeagueCounts.get(teamId);
      if (!tMap) return;
      tMap.forEach((cnt, lg) => {
        eMap.set(lg, (eMap.get(lg) ?? 0) + cnt * 0.5);
      });
    });
  });

  // Determine each node's primary league & tally active leagues
  const primaryLeagueById = new Map<string, string>();
  const primaryShareById = new Map<string, number>();
  const primaryCounts = new Map<string, number>();

  for (let i = 0; i < nodes.length; i++) {
    const id = nodes[i].id;
    const lMap = nodeLeagueCounts.get(id)!;
    let bestLg = UNASSIGNED_LEAGUE;
    let bestCnt = -1;
    let totalCnt = 0;

    lMap.forEach((cnt, lg) => {
      totalCnt += cnt;
      if (lg === UNASSIGNED_LEAGUE) return;
      if (cnt > bestCnt || (cnt === bestCnt && lg < bestLg)) {
        bestLg = lg;
        bestCnt = cnt;
      }
    });

    if (bestCnt <= 0 && lMap.has(UNASSIGNED_LEAGUE)) {
      bestLg = UNASSIGNED_LEAGUE;
      bestCnt = lMap.get(UNASSIGNED_LEAGUE) ?? 0;
    }

    primaryLeagueById.set(id, bestLg);
    primaryShareById.set(id, totalCnt > 0 && bestCnt > 0 ? bestCnt / totalCnt : 1.0);

    if ((degreeById.get(id) ?? 0) > 0 || teamMemberCount.has(id)) {
      if (bestLg !== UNASSIGNED_LEAGUE) {
        primaryCounts.set(bestLg, (primaryCounts.get(bestLg) ?? 0) + 1);
      }
    }
  }

  const activeLeagues = Array.from(primaryCounts.entries()).filter(([, count]) => count >= 2);
  const useLeagueArchipelago = activeLeagues.length >= 2;
  const leagueAnchors = useLeagueArchipelago
    ? computeMetaGraphAnchors(primaryCounts, nodeLeagueCounts, scale)
    : new Map<string, LeagueAnchor>();

  // Stage 2: Multi-Level Louvain sub-nebulae inside large leagues (>= 100 active nodes)
  const subKeyById = new Map<string, string>();
  const subOffsetById = new Map<string, { dx: number; dy: number; dz: number }>();

  const attachLouvainPetals = (
    groupKey: string,
    memberIds: string[],
    visualR: number
  ) => {
    if (memberIds.length < 100) return;
    const { commById, commCount } = detectLouvainCommunities(memberIds, rawValidLinks, {
      resolution: 0.95,
      maxClusters: 4,
    });
    if (commCount < 2) return;

    const clusterSizes = Array.from({ length: commCount }, (_, c) => ({ c, size: 0 }));
    for (let i = 0; i < memberIds.length; i++) {
      const c = commById.get(memberIds[i]) ?? 0;
      if (clusterSizes[c]) clusterSizes[c].size++;
    }
    clusterSizes.sort((a, b) => b.size - a.size || a.c - b.c);

    const subPos = new Map<number, { dx: number; dy: number; dz: number }>();
    const petalR = visualR * 0.88;
    const petalCount = clusterSizes.length - 1;

    // Largest sub-cluster anchors the league's heart; remaining 2-3 fan out into 3D galaxy petals
    subPos.set(clusterSizes[0].c, { dx: 0, dy: 0, dz: 0 });
    for (let p = 0; p < petalCount; p++) {
      const item = clusterSizes[p + 1];
      const angle = (p / petalCount) * Math.PI * 2 + 0.55;
      const dist = petalR * (item.size < 65 ? 1.12 : 0.92);
      subPos.set(item.c, {
        dx: Math.cos(angle) * dist,
        dy: Math.sin(angle) * dist * 0.9,
        dz: (p % 2 === 0 ? 1 : -1) * dist * 0.45,
      });
    }

    for (let i = 0; i < memberIds.length; i++) {
      const id = memberIds[i];
      const c = commById.get(id) ?? 0;
      subKeyById.set(id, `${groupKey}:${c}`);
      const offset = subPos.get(c);
      if (offset) subOffsetById.set(id, offset);
    }
  };

  if (useLeagueArchipelago) {
    primaryCounts.forEach((count, lg) => {
      if (count < 100) return;
      const anchor = leagueAnchors.get(lg);
      if (!anchor) return;
      const members: string[] = [];
      for (let i = 0; i < nodes.length; i++) {
        const id = nodes[i].id;
        if (primaryLeagueById.get(id) === lg && (degreeById.get(id) ?? 0) > 0) {
          members.push(id);
        }
      }
      attachLouvainPetals(lg, members, anchor.visualR);
    });
  } else if (nodes.length >= 100) {
    const activeIds = nodeIds.filter((id) => (degreeById.get(id) ?? 0) > 0);
    const singleVisualR = (42 + Math.sqrt(activeIds.length) * 11.2) * scale;
    attachLouvainPetals('single', activeIds, singleVisualR);
  }

  // Stage 3: Exact O(V + E) k-core shell indices for inner-heart / outer-corona stratification
  const kCoreById = computeKCoreNumbers(nodeIds, rawValidLinks);
  const maxCoreByLeague = new Map<string, number>();
  for (let i = 0; i < nodes.length; i++) {
    const id = nodes[i].id;
    const lg = primaryLeagueById.get(id) ?? UNASSIGNED_LEAGUE;
    const kc = kCoreById.get(id) ?? 0;
    if (kc > (maxCoreByLeague.get(lg) ?? 0)) {
      maxCoreByLeague.set(lg, kc);
    }
  }

  // Locate Giant Connected Component (GCC) via O(V + E) BFS
  const visited = new Set<string>();
  let largestComponent: string[] = [];

  for (let i = 0; i < nodes.length; i++) {
    const startId = nodes[i].id;
    if (visited.has(startId)) continue;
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
  }

  const hasDominantGcc =
    largestComponent.length >= Math.max(8, Math.floor(nodes.length * 0.25));
  const gccSet = hasDominantGcc ? new Set(largestComponent) : validIds;

  // Compute centroid of existing coordinates if preserving orientation on filter morphs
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

  const defaultSingleVisualR = (42 + Math.sqrt(Math.max(1, nodes.length)) * 11.2) * scale;
  const hasSingleSubPetals = !useLeagueArchipelago && subOffsetById.size > 0;

  const simNodes: SimNode[] = nodes.map((n) => {
    const deg = degreeById.get(n.id) ?? 0;
    let totalBattleCount = deg;
    if (n.group !== 'Team' && n.group !== 'Battle') {
      const joinedTeams = emceeTeams.get(n.id);
      if (joinedTeams) {
        joinedTeams.forEach((teamId) => {
          totalBattleCount += degreeById.get(teamId) ?? 0;
        });
      }
    }

    const primaryLeague = primaryLeagueById.get(n.id) ?? UNASSIGNED_LEAGUE;
    const primaryShare = primaryShareById.get(n.id) ?? 1.0;
    const maxCore = Math.max(1, maxCoreByLeague.get(primaryLeague) ?? 1);
    const normCore = (kCoreById.get(n.id) ?? 0) / maxCore;
    const homeAnchor = leagueAnchors.get(primaryLeague);
    const homeVisualR = homeAnchor?.visualR ?? defaultSingleVisualR;

    let fx0 = 0;
    let fy0 = 0;
    let fz0 = 0;
    if (useLeagueArchipelago) {
      let wSum = 0;
      const lMap = nodeLeagueCounts.get(n.id)!;
      lMap.forEach((cnt, lg) => {
        const anchor = leagueAnchors.get(lg);
        if (!anchor || cnt <= 0) return;
        const w = Math.pow(cnt, 1.65);
        fx0 += anchor.x * w;
        fy0 += anchor.y * w;
        fz0 += anchor.z * w;
        wSum += w;
      });
      if (wSum > 0) {
        fx0 /= wSum;
        fy0 /= wSum;
        fz0 /= wSum;
      }
    }

    const subOffset = subOffsetById.get(n.id);
    if (subOffset && (hasSingleSubPetals || primaryShare >= 0.6)) {
      const weight = hasSingleSubPetals ? 0.72 : primaryShare;
      fx0 += subOffset.dx * weight;
      fy0 += subOffset.dy * weight;
      fz0 += subOffset.dz * weight;
    }

    const base: SimNode = {
      id: n.id,
      deg,
      r: estimateRenderedRadius(n, totalBattleCount, teamMemberCount.get(n.id) ?? 2),
      inGcc: gccSet.has(n.id),
      primaryLeague,
      primaryShare,
      normCore,
      subKey: subKeyById.get(n.id) ?? primaryLeague,
      homeVisualR,
      fx0,
      fy0,
      fz0,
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
    } else if (useLeagueArchipelago || hasSingleSubPetals) {
      const h1 = deterministicHash01(n.id, 7);
      const h2 = deterministicHash01(n.id, 7919);
      const theta = h1 * Math.PI * 2;
      const phi = Math.acos(2 * h2 - 1);
      const jitter = (40 + (1 - normCore) * 75) * scale;
      base.x = fx0 + Math.sin(phi) * Math.cos(theta) * jitter;
      base.y = fy0 + Math.sin(phi) * Math.sin(theta) * jitter;
      base.z = fz0 + Math.cos(phi) * jitter;
    }

    return base;
  });

  const simLinks: SimLink[] = rawValidLinks.map(({ source, target, type }) => {
    const sLg = primaryLeagueById.get(source) ?? UNASSIGNED_LEAGUE;
    const tLg = primaryLeagueById.get(target) ?? UNASSIGNED_LEAGUE;
    const isCrossLeague =
      useLeagueArchipelago &&
      type !== 'MEMBER_OF' &&
      sLg !== UNASSIGNED_LEAGUE &&
      tLg !== UNASSIGNED_LEAGUE &&
      sLg !== tLg;
    const sSub = subKeyById.get(source) ?? sLg;
    const tSub = subKeyById.get(target) ?? tLg;
    const isCrossSub = !isCrossLeague && type !== 'MEMBER_OF' && sSub !== tSub;
    return { source, target, type, isCrossLeague, isCrossSub };
  });

  const ticks =
    options.ticks ??
    (useLeagueArchipelago
      ? isSmallGraph
        ? 70
        : isSubsetScale
          ? 60
          : 95
      : isSmallGraph
        ? 75
        : isSubsetScale
          ? 65
          : 105);

  const polishTicks =
    options.polishTicks ??
    (useLeagueArchipelago ? (isSubsetScale ? 16 : 22) : isSubsetScale ? 16 : 24);

  const alphaDecay =
    options.alphaDecay ??
    (useLeagueArchipelago ? (isSubsetScale ? 0.058 : 0.05) : isSubsetScale ? 0.055 : 0.048);

  const linkForce = forceLink(simLinks)
    .id((d: SimNode) => d.id)
    .distance((l: SimLink) => {
      const sNode = l.source as SimNode;
      const tNode = l.target as SimNode;
      const sr = sNode.r ?? 2;
      const tr = tNode.r ?? 2;

      if (l.type === 'MEMBER_OF') {
        return (sr + tr + 8) * scale;
      }
      if (HUB_LINK_TYPES.has(l.type)) {
        return (sr + tr + 20) * scale;
      }
      if (l.isCrossLeague) {
        return 215 * scale + sr + tr;
      }
      if (l.isCrossSub) {
        // Relax inter-sub-community bridges so FlipTop/Motus Louvain petals bloom cleanly
        return 145 * scale + 1.2 * (sr + tr);
      }

      const minDeg = Math.min(sNode.deg ?? 1, tNode.deg ?? 1);
      if (useLeagueArchipelago || hasSingleSubPetals) {
        if (minDeg >= 10) return (48 + 1.25 * (sr + tr)) * scale;
        if (minDeg <= 2) return (22 + sr + tr) * scale;
        return (32 + 1.1 * (sr + tr)) * scale;
      }
      if (minDeg >= 10) return (60 + 1.35 * (sr + tr)) * scale;
      if (minDeg <= 2) return (24 + sr + tr) * scale;
      return (36 + 1.15 * (sr + tr)) * scale;
    })
    .strength((l: SimLink) => {
      if (l.type === 'MEMBER_OF') return 0.9;
      if (HUB_LINK_TYPES.has(l.type)) return 0.6;
      const sNode = l.source as SimNode;
      const tNode = l.target as SimNode;
      const sd = Math.max(1, sNode.deg ?? degreeById.get(sNode.id) ?? 1);
      const td = Math.max(1, tNode.deg ?? degreeById.get(tNode.id) ?? 1);

      if (l.isCrossLeague) {
        return 0.075 / Math.sqrt(sd * td);
      }
      if (l.isCrossSub) {
        return 0.14 / Math.sqrt(sd * td);
      }

      const minDeg = Math.min(sd, td);
      if (minDeg <= 2) return useLeagueArchipelago ? 0.85 : 0.82;
      if (minDeg >= 10) return 0.44 / Math.sqrt(sd * td);
      return 0.78 / Math.pow(sd * td, 0.45);
    });

  const chargeStrength =
    useLeagueArchipelago || hasSingleSubPetals
      ? (d: SimNode) => (d.deg <= 2 ? -(34 + d.r * 8) : -(64 + d.r * 22 + d.deg * 6.0)) * scale
      : (d: SimNode) => (d.deg <= 2 ? -(38 + d.r * 9) : -(68 + d.r * 24 + d.deg * 7.5)) * scale;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sim = (forceSimulation as any)(simNodes, 3)
    .alphaDecay(alphaDecay)
    .velocityDecay(useLeagueArchipelago ? 0.36 : 0.35)
    .force('link', linkForce)
    .force(
      'charge',
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (forceManyBody as any)()
        .strength(chargeStrength)
        .distanceMax((useLeagueArchipelago ? 340 : 380) * scale)
        .theta(1.25)
    )
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .force('center', (forceCenter as any)());

  if (useLeagueArchipelago) {
    sim.force('archipelagoFocus', createArchipelagoFocusForce(0.21, 0.07));
  } else if (hasSingleSubPetals) {
    sim.force('archipelagoFocus', createArchipelagoFocusForce(0.11, 0.05));
  } else {
    const gccGravity = (d: SimNode) => {
      if (!d.inGcc) return 0;
      return d.deg >= 12 ? 0.022 : 0.036;
    };
    sim
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .force('x', (forceX as any)(0).strength(gccGravity))
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .force('y', (forceY as any)(0).strength(gccGravity))
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .force('z', (forceZ as any)(0).strength(gccGravity));

    if (hasDominantGcc && gccSet.size < nodes.length) {
      sim.force('satOrbit', createSatelliteOrbitForce(0.09));
    }
  }

  sim.stop();

  // Stage 4a: Global topology convergence
  for (let i = 0; i < ticks; i++) {
    sim.tick();
  }

  // Stage 4b: Local zero-overlap collision polish
  if (polishTicks > 0) {
    const collidePad = isSmallGraph ? 6 : 8.0;
    sim
      .force(
        'collide',
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (forceCollide as any)((d: SimNode) => d.r + collidePad)
          .strength(0.95)
          .iterations(1)
      )
      .alpha(0.22)
      .alphaDecay(0.09);

    for (let i = 0; i < polishTicks; i++) {
      sim.tick();
    }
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
