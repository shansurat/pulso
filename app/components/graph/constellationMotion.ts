import * as THREE from 'three';
import type { GraphLink, GraphNode } from '../../types/graph';
import type { NodeRegistry, ThreeLinkObject } from './types';

export interface NodeTransitionTrack {
  id: string;
  node: GraphNode;
  sx: number;
  sy: number;
  sz: number;
  tx: number;
  ty: number;
  tz: number;
  cx: number;
  cy: number;
  cz: number;
  delayMs: number;
  durationMs: number;
  swirlRad: number;
  /** Normalized progress [0..1] for the node's staggered scale bloom. */
  bloomFactor: number;
}

export interface ConstellationTransitionState {
  active: boolean;
  mode: 'unfurl' | 'morph';
  startTime: number;
  linkFadeStartMs: number;
  linkFadeDurationMs: number;
  /** Global link opacity multiplier [0..1] so battle filaments illuminate organically on first load. */
  linkRevealAlpha: number;
  tracks: NodeTransitionTrack[];
  trackById: Map<string, NodeTransitionTrack>;
  /** Last rendered positions preserved across filter changes so surviving nodes glide smoothly. */
  lastRenderedById: Map<string, { x: number; y: number; z: number }>;
}

const LINK_START = new THREE.Vector3();
const LINK_END = new THREE.Vector3();

const UNFURL_DURATION_MS = 1950;
const UNFURL_MAX_STAGGER_MS = 380;
const UNFURL_SEED_SCALE = 0.24;
const UNFURL_MAX_SWIRL_RAD = 0.36; // ~20.6° helical uncoil from outer rim
const UNFURL_LINK_FADE_START_MS = 120;
const UNFURL_LINK_FADE_DURATION_MS = 1050;

const MORPH_DURATION_MS = 760;
const MORPH_NEW_NODE_SCALE = 0.64;

function easeOutQuint(u: number): number {
  const inv = 1 - u;
  return 1 - inv * inv * inv * inv * inv;
}

function easeOutCubic(u: number): number {
  const inv = 1 - u;
  return 1 - inv * inv * inv;
}

export function createConstellationTransitionState(): ConstellationTransitionState {
  return {
    active: false,
    mode: 'unfurl',
    startTime: 0,
    linkFadeStartMs: 0,
    linkFadeDurationMs: 0,
    linkRevealAlpha: 1,
    tracks: [],
    trackById: new Map(),
    lastRenderedById: new Map(),
  };
}

function getEquilibriumCoord(node: GraphNode): { x: number; y: number; z: number } {
  const x = typeof node.targetX === 'number' && Number.isFinite(node.targetX)
    ? node.targetX
    : typeof node.x === 'number' && Number.isFinite(node.x)
      ? node.x
      : 0;
  const y = typeof node.targetY === 'number' && Number.isFinite(node.targetY)
    ? node.targetY
    : typeof node.y === 'number' && Number.isFinite(node.y)
      ? node.y
      : 0;
  const z = typeof node.targetZ === 'number' && Number.isFinite(node.targetZ)
    ? node.targetZ
    : typeof node.z === 'number' && Number.isFinite(node.z)
      ? node.z
      : 0;
  return { x, y, z };
}

function computeWeightedCentroid(nodes: ReadonlyArray<GraphNode>): { x: number; y: number; z: number } {
  let sx = 0;
  let sy = 0;
  let sz = 0;
  let sw = 0;
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    const eq = getEquilibriumCoord(n);
    const w = 1 + Math.sqrt(Math.max(0, n.battleCount ?? 0));
    sx += eq.x * w;
    sy += eq.y * w;
    sz += eq.z * w;
    sw += w;
  }
  return sw > 0 ? { x: sx / sw, y: sy / sw, z: sz / sw } : { x: 0, y: 0, z: 0 };
}

/**
 * Updates all straight cylinder link meshes directly in Three.js with zero GC allocations.
 */
export function syncLinkPositionsFast(links: ReadonlyArray<GraphLink>): void {
  for (let i = 0; i < links.length; i++) {
    const link = links[i] as ThreeLinkObject;
    const lineContainer = link.__lineObj;
    if (!lineContainer) continue;

    const src = link.source;
    const tgt = link.target;
    if (
      !src ||
      !tgt ||
      typeof src !== 'object' ||
      typeof tgt !== 'object' ||
      typeof src.x !== 'number' ||
      typeof tgt.x !== 'number'
    ) {
      continue;
    }

    const line =
      lineContainer.type === 'Group' && lineContainer.children.length > 0
        ? lineContainer.children[0]
        : lineContainer;

    if (line.type !== 'Mesh') continue;

    LINK_START.set(src.x, src.y || 0, src.z || 0);
    LINK_END.set(tgt.x, tgt.y || 0, tgt.z || 0);
    const dist = LINK_START.distanceTo(LINK_END);

    line.position.copy(LINK_START);
    line.scale.z = dist > 1e-4 ? dist : 1e-4;
    if (line.parent) {
      line.parent.localToWorld(LINK_END);
    }
    line.lookAt(LINK_END);
  }
}

function evaluateTrackPosition(
  track: NodeTransitionTrack,
  mode: 'unfurl' | 'morph',
  eased: number,
  out: { x: number; y: number; z: number }
): void {
  if (mode === 'unfurl') {
    const dx = track.tx - track.cx;
    const dy = track.ty - track.cy;
    const dz = track.tz - track.cz;
    const radialFactor = UNFURL_SEED_SCALE + (1 - UNFURL_SEED_SCALE) * eased;
    const rx = dx * radialFactor;
    const ry = dy * radialFactor;
    const rz = dz * radialFactor;
    const theta = track.swirlRad * (1 - eased);
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);

    out.x = track.cx + rx * cosT - rz * sinT;
    out.y = track.cy + ry;
    out.z = track.cz + rx * sinT + rz * cosT;
    return;
  }

  out.x = track.sx + (track.tx - track.sx) * eased;
  out.y = track.sy + (track.ty - track.sy) * eased;
  out.z = track.sz + (track.tz - track.sz) * eased;
}

const EVAL_POS = { x: 0, y: 0, z: 0 };

/**
 * Prepares the first-load radial-helical constellation unfurl and snaps all Three.js objects
 * to their t = 0 seed pose so the reveal starts with zero pop or flash.
 */
export function initUnfurlTransition(
  state: ConstellationTransitionState,
  nodes: ReadonlyArray<GraphNode>,
  links: ReadonlyArray<GraphLink>,
  registry: NodeRegistry,
  reducedMotion: boolean
): void {
  state.tracks = [];
  state.trackById.clear();

  if (reducedMotion || nodes.length === 0) {
    state.active = false;
    state.mode = 'unfurl';
    state.linkRevealAlpha = 1;
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      const eq = getEquilibriumCoord(node);
      node.x = eq.x;
      node.y = eq.y;
      node.z = eq.z;
      const entry = registry.byId.get(node.id);
      if (entry) entry.group.position.set(eq.x, eq.y, eq.z);
      state.lastRenderedById.set(node.id, { x: eq.x, y: eq.y, z: eq.z });
    }
    syncLinkPositionsFast(links);
    return;
  }

  const centroid = computeWeightedCentroid(nodes);
  const radii: number[] = new Array(nodes.length);
  for (let i = 0; i < nodes.length; i++) {
    const eq = getEquilibriumCoord(nodes[i]);
    radii[i] = Math.hypot(eq.x - centroid.x, eq.y - centroid.y, eq.z - centroid.z);
  }
  const sortedRadii = [...radii].sort((a, b) => a - b);
  const p90Radius = Math.max(
    60,
    sortedRadii[Math.min(sortedRadii.length - 1, Math.floor(sortedRadii.length * 0.9))] || 250
  );

  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    const eq = getEquilibriumCoord(node);
    const normR = Math.min(1, radii[i] / p90Radius);
    const swirlRad = UNFURL_MAX_SWIRL_RAD * (0.35 + 0.65 * normR);

    const track: NodeTransitionTrack = {
      id: node.id,
      node,
      sx: eq.x,
      sy: eq.y,
      sz: eq.z,
      tx: eq.x,
      ty: eq.y,
      tz: eq.z,
      cx: centroid.x,
      cy: centroid.y,
      cz: centroid.z,
      delayMs: Math.round(normR * UNFURL_MAX_STAGGER_MS),
      durationMs: UNFURL_DURATION_MS,
      swirlRad,
      bloomFactor: 0.01,
    };

    evaluateTrackPosition(track, 'unfurl', 0, EVAL_POS);
    track.sx = EVAL_POS.x;
    track.sy = EVAL_POS.y;
    track.sz = EVAL_POS.z;

    node.x = EVAL_POS.x;
    node.y = EVAL_POS.y;
    node.z = EVAL_POS.z;

    const entry = registry.byId.get(node.id);
    if (entry) {
      entry.group.position.set(EVAL_POS.x, EVAL_POS.y, EVAL_POS.z);
    }

    state.tracks.push(track);
    state.trackById.set(node.id, track);
    state.lastRenderedById.set(node.id, { x: EVAL_POS.x, y: EVAL_POS.y, z: EVAL_POS.z });
  }

  state.active = true;
  state.mode = 'unfurl';
  state.startTime = performance.now();
  state.linkFadeStartMs = UNFURL_LINK_FADE_START_MS;
  state.linkFadeDurationMs = UNFURL_LINK_FADE_DURATION_MS;
  state.linkRevealAlpha = 0;

  syncLinkPositionsFast(links);
}

/**
 * Prepares a smooth 60fps morph when filters change: surviving nodes glide from their
 * last rendered 3D coordinates into their new equilibrium layout while newly visible nodes bloom in.
 */
export function initMorphTransition(
  state: ConstellationTransitionState,
  nodes: ReadonlyArray<GraphNode>,
  links: ReadonlyArray<GraphLink>,
  registry: NodeRegistry,
  reducedMotion: boolean
): void {
  state.tracks = [];
  state.trackById.clear();

  if (reducedMotion || nodes.length === 0) {
    state.active = false;
    state.mode = 'morph';
    state.linkRevealAlpha = 1;
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      const eq = getEquilibriumCoord(node);
      node.x = eq.x;
      node.y = eq.y;
      node.z = eq.z;
      const entry = registry.byId.get(node.id);
      if (entry) entry.group.position.set(eq.x, eq.y, eq.z);
      state.lastRenderedById.set(node.id, { x: eq.x, y: eq.y, z: eq.z });
    }
    syncLinkPositionsFast(links);
    return;
  }

  const centroid = computeWeightedCentroid(nodes);
  let anyMoved = false;

  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    const eq = getEquilibriumCoord(node);
    const prev = state.lastRenderedById.get(node.id);

    const sx = prev ? prev.x : centroid.x + (eq.x - centroid.x) * MORPH_NEW_NODE_SCALE;
    const sy = prev ? prev.y : centroid.y + (eq.y - centroid.y) * MORPH_NEW_NODE_SCALE;
    const sz = prev ? prev.z : centroid.z + (eq.z - centroid.z) * MORPH_NEW_NODE_SCALE;

    if (
      Math.abs(sx - eq.x) > 0.2 ||
      Math.abs(sy - eq.y) > 0.2 ||
      Math.abs(sz - eq.z) > 0.2
    ) {
      anyMoved = true;
    }

    const track: NodeTransitionTrack = {
      id: node.id,
      node,
      sx,
      sy,
      sz,
      tx: eq.x,
      ty: eq.y,
      tz: eq.z,
      cx: centroid.x,
      cy: centroid.y,
      cz: centroid.z,
      delayMs: 0,
      durationMs: MORPH_DURATION_MS,
      swirlRad: 0,
      bloomFactor: prev ? 1 : 0.01,
    };

    node.x = sx;
    node.y = sy;
    node.z = sz;

    const entry = registry.byId.get(node.id);
    if (entry) {
      entry.group.position.set(sx, sy, sz);
    }

    state.tracks.push(track);
    state.trackById.set(node.id, track);
  }

  if (!anyMoved) {
    state.active = false;
    state.linkRevealAlpha = 1;
    syncLinkPositionsFast(links);
    return;
  }

  state.active = true;
  state.mode = 'morph';
  state.startTime = performance.now();
  state.linkFadeStartMs = 0;
  state.linkFadeDurationMs = 260;
  state.linkRevealAlpha = 0.45;

  syncLinkPositionsFast(links);
}

/**
 * Advances the active unfurl or morph transition by one frame.
 * Returns true if the transition is still running and requires another animation frame.
 */
export function stepConstellationTransition(
  state: ConstellationTransitionState,
  links: ReadonlyArray<GraphLink>,
  registry: NodeRegistry,
  now: number
): boolean {
  if (!state.active) return false;

  const elapsed = Math.max(0, now - state.startTime);
  let stillRunning = false;

  if (state.mode === 'unfurl') {
    const fadeU =
      state.linkFadeDurationMs > 0
        ? Math.max(0, Math.min(1, (elapsed - state.linkFadeStartMs) / state.linkFadeDurationMs))
        : 1;
    state.linkRevealAlpha = easeOutCubic(fadeU);
    if (fadeU < 1) stillRunning = true;
  } else {
    const fadeU =
      state.linkFadeDurationMs > 0
        ? Math.max(0, Math.min(1, elapsed / state.linkFadeDurationMs))
        : 1;
    state.linkRevealAlpha = 0.45 + 0.55 * easeOutCubic(fadeU);
    if (fadeU < 1) stillRunning = true;
  }

  const tracks = state.tracks;
  for (let i = 0; i < tracks.length; i++) {
    const track = tracks[i];
    const localElapsed = elapsed - track.delayMs;

    if (localElapsed <= 0) {
      stillRunning = true;
      track.bloomFactor = state.mode === 'unfurl' ? 0.01 : track.bloomFactor;
      const entry = registry.byId.get(track.id);
      if (entry) {
        entry.group.position.set(track.sx, track.sy, track.sz);
      }
      continue;
    }

    const u = Math.min(1, localElapsed / track.durationMs);
    if (u < 1) stillRunning = true;

    const eased = u >= 1 ? 1 : easeOutQuint(u);
    evaluateTrackPosition(track, state.mode, eased, EVAL_POS);

    track.node.x = EVAL_POS.x;
    track.node.y = EVAL_POS.y;
    track.node.z = EVAL_POS.z;

    if (state.mode === 'unfurl') {
      const bloomU = Math.min(1, u * 1.9);
      track.bloomFactor = 0.01 + 0.99 * easeOutCubic(bloomU);
    } else {
      track.bloomFactor = 1;
    }

    const entry = registry.byId.get(track.id);
    if (entry) {
      entry.group.position.set(EVAL_POS.x, EVAL_POS.y, EVAL_POS.z);
    }

    const cached = state.lastRenderedById.get(track.id);
    if (cached) {
      cached.x = EVAL_POS.x;
      cached.y = EVAL_POS.y;
      cached.z = EVAL_POS.z;
    } else {
      state.lastRenderedById.set(track.id, {
        x: EVAL_POS.x,
        y: EVAL_POS.y,
        z: EVAL_POS.z,
      });
    }
  }

  syncLinkPositionsFast(links);

  if (!stillRunning) {
    state.active = false;
    state.linkRevealAlpha = 1;
    for (let i = 0; i < tracks.length; i++) {
      tracks[i].bloomFactor = 1;
    }
  }

  return stillRunning;
}
