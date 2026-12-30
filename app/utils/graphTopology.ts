export interface TopologyLinkInput {
  source: string | { id: string };
  target: string | { id: string };
  type?: string;
}

export interface LouvainOptions {
  resolution?: number;
  maxClusters?: number;
  maxLevels?: number;
  minClusterSize?: number;
}

export interface LouvainResult {
  /** Maps each member node ID to its consolidated community index [0..commCount-1]. */
  commById: Map<string, number>;
  /** Number of significant consolidated sub-communities discovered. */
  commCount: number;
  /** Final modularity Q of the discovered partition. */
  modularity: number;
}

function resolveId(endpoint: string | { id: string }): string {
  return typeof endpoint === 'object' ? endpoint.id : endpoint;
}

/**
 * Exact O(V + E) Batagelj–Zaversnik k-core peeling over combat links.
 * Returns each node's k-core shell index (higher = deeper structural pillar).
 */
export function computeKCoreNumbers(
  nodeIds: ReadonlyArray<string>,
  links: ReadonlyArray<TopologyLinkInput>
): Map<string, number> {
  const localAdj = new Map<string, Set<string>>();
  for (let i = 0; i < nodeIds.length; i++) {
    localAdj.set(nodeIds[i], new Set<string>());
  }

  for (let i = 0; i < links.length; i++) {
    const l = links[i];
    if (l.type === 'MEMBER_OF' || !l.source || !l.target) continue;
    const s = resolveId(l.source);
    const t = resolveId(l.target);
    if (s === t) continue;
    const sAdj = localAdj.get(s);
    const tAdj = localAdj.get(t);
    if (sAdj && tAdj) {
      sAdj.add(t);
      tAdj.add(s);
    }
  }

  const deg = new Map<string, number>();
  let maxDeg = 0;
  localAdj.forEach((neighbors, id) => {
    const d = neighbors.size;
    deg.set(id, d);
    if (d > maxDeg) maxDeg = d;
  });

  const buckets: Array<Set<string>> = Array.from({ length: maxDeg + 1 }, () => new Set<string>());
  deg.forEach((d, id) => buckets[d].add(id));

  const core = new Map<string, number>();
  const removed = new Set<string>();

  for (let k = 0; k <= maxDeg; k++) {
    while (buckets[k].size > 0) {
      const id = buckets[k].values().next().value as string;
      buckets[k].delete(id);
      removed.add(id);
      core.set(id, k);

      const neighbors = localAdj.get(id);
      if (!neighbors) continue;
      neighbors.forEach((nb) => {
        if (removed.has(nb)) return;
        const dn = deg.get(nb) ?? 0;
        if (dn > k) {
          buckets[dn].delete(nb);
          deg.set(nb, dn - 1);
          buckets[dn - 1].add(nb);
        }
      });
    }
  }

  return core;
}

/**
 * Deterministic Multi-Level Louvain modularity detection (Phase 1 local moving +
 * Phase 2 super-node graph coarsening). Consolidates into up to `maxClusters`
 * major sub-communities and assigns tiny fragments by strongest edge vote.
 */
export function detectLouvainCommunities(
  memberIds: ReadonlyArray<string>,
  links: ReadonlyArray<TopologyLinkInput>,
  options: LouvainOptions = {}
): LouvainResult {
  const {
    resolution = 0.95,
    maxClusters = 4,
    maxLevels = 4,
    minClusterSize,
  } = options;

  const ids = [...memberIds].sort();
  const n0 = ids.length;
  if (n0 === 0) {
    return { commById: new Map(), commCount: 0, modularity: 0 };
  }

  const idxById = new Map<string, number>();
  for (let i = 0; i < n0; i++) {
    idxById.set(ids[i], i);
  }

  let curN = n0;
  let curNeighbors: Array<Map<number, number>> = Array.from(
    { length: curN },
    () => new Map<number, number>()
  );
  let m2 = 0;

  for (let i = 0; i < links.length; i++) {
    const l = links[i];
    if (!l.source || !l.target) continue;
    const s = resolveId(l.source);
    const t = resolveId(l.target);
    if (s === t) continue;
    const u = idxById.get(s);
    const v = idxById.get(t);
    if (u === undefined || v === undefined) continue;

    const w = l.type === 'MEMBER_OF' ? 2.0 : 1.0;
    curNeighbors[u].set(v, (curNeighbors[u].get(v) ?? 0) + w);
    curNeighbors[v].set(u, (curNeighbors[v].get(u) ?? 0) + w);
    m2 += 2 * w;
  }

  if (m2 <= 0) {
    return { commById: new Map(), commCount: 0, modularity: 0 };
  }

  const origNeighbors = curNeighbors;
  const origKi = new Float64Array(n0);
  for (let u = 0; u < n0; u++) {
    origNeighbors[u].forEach((w) => {
      origKi[u] += w;
    });
  }

  const nodeToSuper = Int32Array.from({ length: n0 }, (_, i) => i);

  for (let level = 0; level < maxLevels; level++) {
    const ki = new Float64Array(curN);
    for (let u = 0; u < curN; u++) {
      curNeighbors[u].forEach((w) => {
        ki[u] += w;
      });
    }

    const comm = Int32Array.from({ length: curN }, (_, i) => i);
    const tot = Float64Array.from(ki);
    let anyMovedThisLevel = false;

    // Phase 1: Iterative local modularity optimization
    for (let pass = 0; pass < 20; pass++) {
      let moved = 0;
      for (let u = 0; u < curN; u++) {
        if (ki[u] === 0) continue;
        const curC = comm[u];
        tot[curC] -= ki[u];

        const kToComm = new Map<number, number>();
        curNeighbors[u].forEach((w, v) => {
          if (v === u) return;
          const cv = comm[v];
          kToComm.set(cv, (kToComm.get(cv) ?? 0) + w);
        });

        let bestC = curC;
        let bestGain = (kToComm.get(curC) ?? 0) - (resolution * tot[curC] * ki[u]) / m2;

        kToComm.forEach((kIn, c) => {
          const gain = kIn - (resolution * tot[c] * ki[u]) / m2;
          if (gain > bestGain + 1e-9 || (Math.abs(gain - bestGain) <= 1e-9 && c < bestC)) {
            bestGain = gain;
            bestC = c;
          }
        });

        comm[u] = bestC;
        tot[bestC] += ki[u];
        if (bestC !== curC) {
          moved++;
          anyMovedThisLevel = true;
        }
      }
      if (moved === 0) break;
    }

    if (!anyMovedThisLevel) break;

    // Phase 2: Coarsen communities into super-nodes
    const remap = new Map<number, number>();
    let nextId = 0;
    for (let u = 0; u < curN; u++) {
      if (!remap.has(comm[u])) {
        remap.set(comm[u], nextId++);
      }
    }
    for (let i = 0; i < n0; i++) {
      nodeToSuper[i] = remap.get(comm[nodeToSuper[i]]) ?? 0;
    }

    if (nextId === curN || nextId <= maxClusters) break;

    const nextNeighbors: Array<Map<number, number>> = Array.from(
      { length: nextId },
      () => new Map<number, number>()
    );
    for (let u = 0; u < curN; u++) {
      const cu = remap.get(comm[u]) ?? 0;
      curNeighbors[u].forEach((w, v) => {
        const cv = remap.get(comm[v]) ?? 0;
        nextNeighbors[cu].set(cv, (nextNeighbors[cu].get(cv) ?? 0) + w);
      });
    }

    curN = nextId;
    curNeighbors = nextNeighbors;
  }

  let modularity = 0;
  for (let u = 0; u < n0; u++) {
    origNeighbors[u].forEach((w, v) => {
      if (nodeToSuper[u] === nodeToSuper[v]) {
        modularity += w - (origKi[u] * origKi[v]) / m2;
      }
    });
  }
  modularity /= m2;

  const groups = new Map<number, number[]>();
  for (let i = 0; i < n0; i++) {
    const c = nodeToSuper[i];
    let arr = groups.get(c);
    if (!arr) {
      arr = [];
      groups.set(c, arr);
    }
    arr.push(i);
  }

  const sizeFloor = minClusterSize ?? Math.max(12, Math.floor(n0 * 0.08));
  const kept = Array.from(groups.entries())
    .sort((a, b) => b[1].length - a[1].length || a[0] - b[0])
    .filter(([, arr]) => arr.length >= sizeFloor)
    .slice(0, maxClusters);

  const keptSet = new Set(kept.map(([c]) => c));
  const finalMap = new Map<number, number>(kept.map(([c], idx) => [c, idx]));

  const commById = new Map<string, number>();
  for (let i = 0; i < n0; i++) {
    const c = nodeToSuper[i];
    if (keptSet.has(c)) {
      commById.set(ids[i], finalMap.get(c) ?? 0);
    } else {
      const votes = new Map<number, number>();
      origNeighbors[i].forEach((w, v) => {
        if (keptSet.has(nodeToSuper[v])) {
          const idx = finalMap.get(nodeToSuper[v]) ?? 0;
          votes.set(idx, (votes.get(idx) ?? 0) + w);
        }
      });
      let bestIdx = 0;
      let bestW = -1;
      votes.forEach((w, idx) => {
        if (w > bestW || (w === bestW && idx < bestIdx)) {
          bestW = w;
          bestIdx = idx;
        }
      });
      commById.set(ids[i], bestIdx);
    }
  }

  return { commById, commCount: kept.length, modularity };
}
