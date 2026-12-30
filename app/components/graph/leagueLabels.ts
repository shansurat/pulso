import * as THREE from 'three';
import SpriteText from 'three-spritetext';
import {
  UNASSIGNED_LEAGUE,
  formatShortLeagueLabel,
  getLeagueColor,
} from '../../utils/leagues';
import type { GraphNode } from '../../types/graph';
import type { ConstellationTransitionState } from './constellationMotion';
import type { GraphFrameState } from './types';

export interface LeagueLabelEntry {
  league: string;
  shortLabel: string;
  sprite: SpriteText;
  centroid: THREE.Vector3;
  baseScaleX: number;
  baseScaleY: number;
}

export interface LeagueLabelRegistry {
  group: THREE.Group;
  entries: LeagueLabelEntry[];
  attachedScene: THREE.Scene | null;
  builtForNodes: ReadonlyArray<GraphNode> | null;
}

const LABEL_FONT_FACE = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
const NOOP_RAYCAST = () => {};

const MIN_NODES_FOR_LABEL = 6;
const MIN_LEAGUES_FOR_MULTI_VIEW = 2;
const OVERVIEW_MAX_OPACITY = 0.78;
const ZOOM_FADE_START_DIST = 540;
const ZOOM_FADE_END_DIST = 300;

function tintHexTowardWhite(hex: string, whiteMix = 0.35): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '#e5e5e5';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const mr = Math.round(r + (255 - r) * whiteMix);
  const mg = Math.round(g + (255 - g) * whiteMix);
  const mb = Math.round(b + (255 - b) * whiteMix);
  return `#${mr.toString(16).padStart(2, '0')}${mg.toString(16).padStart(2, '0')}${mb.toString(16).padStart(2, '0')}`;
}

export function createLeagueLabelRegistry(): LeagueLabelRegistry {
  const group = new THREE.Group();
  group.name = 'league-region-labels';
  group.raycast = NOOP_RAYCAST;
  return {
    group,
    entries: [],
    attachedScene: null,
    builtForNodes: null,
  };
}

function disposeEntries(registry: LeagueLabelRegistry): void {
  for (let i = 0; i < registry.entries.length; i++) {
    const { sprite } = registry.entries[i];
    registry.group.remove(sprite);
    if (sprite.material) {
      sprite.material.map?.dispose();
      sprite.material.dispose();
    }
  }
  registry.entries.length = 0;
}

export function clearLeagueLabels(registry: LeagueLabelRegistry): void {
  disposeEntries(registry);
  if (registry.attachedScene && registry.group.parent === registry.attachedScene) {
    registry.attachedScene.remove(registry.group);
  }
  registry.attachedScene = null;
  registry.builtForNodes = null;
}

/**
 * Lazily builds floating 3D uppercase region headers above each major visible league
 * whenever >= 2 leagues are visible, using settled equilibrium `targetX/Y/Z` coordinates.
 */
export function ensureLeagueLabelsBuilt(
  scene: THREE.Scene,
  nodes: ReadonlyArray<GraphNode>,
  registry: LeagueLabelRegistry
): void {
  if (registry.attachedScene !== scene) {
    if (registry.attachedScene && registry.group.parent === registry.attachedScene) {
      registry.attachedScene.remove(registry.group);
    }
    scene.add(registry.group);
    registry.attachedScene = scene;
  }

  if (registry.builtForNodes === nodes) return;
  registry.builtForNodes = nodes;
  disposeEntries(registry);

  const byLeague = new Map<string, Array<{ x: number; y: number; z: number }>>();
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (n.group === 'Battle') continue;
    const lg = n.primaryLeague;
    if (!lg || lg === UNASSIGNED_LEAGUE) continue;
    const x = typeof n.targetX === 'number' && Number.isFinite(n.targetX) ? n.targetX : n.x;
    const y = typeof n.targetY === 'number' && Number.isFinite(n.targetY) ? n.targetY : n.y;
    const z = typeof n.targetZ === 'number' && Number.isFinite(n.targetZ) ? n.targetZ : n.z;
    if (
      typeof x !== 'number' ||
      typeof y !== 'number' ||
      typeof z !== 'number' ||
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      !Number.isFinite(z)
    ) {
      continue;
    }

    let list = byLeague.get(lg);
    if (!list) {
      list = [];
      byLeague.set(lg, list);
    }
    list.push({ x, y, z });
  }

  // Only show macro league labels when viewing multiple leagues
  const qualifying = Array.from(byLeague.entries()).filter(
    ([, pts]) => pts.length >= MIN_NODES_FOR_LABEL
  );
  if (qualifying.length < MIN_LEAGUES_FOR_MULTI_VIEW) return;

  for (let i = 0; i < qualifying.length; i++) {
    const [league, pts] = qualifying[i];
    const shortLabel = formatShortLeagueLabel(league);
    if (!shortLabel) continue;

    let sx = 0;
    let sy = 0;
    let sz = 0;
    for (let j = 0; j < pts.length; j++) {
      sx += pts[j].x;
      sy += pts[j].y;
      sz += pts[j].z;
    }
    const cx = sx / pts.length;
    const cy = sy / pts.length;
    const cz = sz / pts.length;

    // Anchor smoothly above the 86th-percentile vertical rim of this league's cloud
    const dyList = pts.map((p) => p.y - cy).sort((a, b) => a - b);
    const p86Y = dyList[Math.min(dyList.length - 1, Math.floor((dyList.length - 1) * 0.86))] ?? 40;
    const topOffset = Math.max(42, Math.min(220, p86Y + 26));

    const tintColor = tintHexTowardWhite(getLeagueColor(league), 0.35);
    const sprite = new SpriteText(shortLabel, 10, tintColor);
    sprite.name = `league-label-${shortLabel}`;
    sprite.fontFace = LABEL_FONT_FACE;
    sprite.fontWeight = '700';
    sprite.material.transparent = true;
    sprite.material.opacity = 0;
    sprite.material.depthTest = false;
    sprite.material.depthWrite = false;
    sprite.renderOrder = 25;
    sprite.raycast = NOOP_RAYCAST;
    sprite.visible = false;
    sprite.position.set(cx, cy + topOffset, cz);

    registry.group.add(sprite);
    registry.entries.push({
      league,
      shortLabel,
      sprite,
      centroid: new THREE.Vector3(cx, cy, cz),
      baseScaleX: sprite.scale.x,
      baseScaleY: sprite.scale.y,
    });
  }
}

/**
 * Syncs floating 3D league region label opacities and crisp distance-adaptive sizing per frame.
 */
export function syncLeagueLabelsFrame(
  camera: THREE.Camera,
  state: GraphFrameState,
  registry: LeagueLabelRegistry,
  transition?: ConstellationTransitionState
): boolean {
  let needsNextFrame = false;
  const entries = registry.entries;
  if (entries.length === 0) return false;

  const hasSelection = Boolean(state.selectedNodeId || state.selectedLink);
  const revealFactor =
    transition?.active && transition.mode === 'unfurl'
      ? Math.pow(Math.max(0, Math.min(1, transition.linkRevealAlpha)), 2.2)
      : 1;

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const { sprite } = entry;

    let targetOpacity = 0;
    if (state.showLeagueLabels && !hasSelection) {
      const dist = camera.position.distanceTo(entry.centroid);
      const zoomFade = Math.max(
        0,
        Math.min(1, (dist - ZOOM_FADE_END_DIST) / (ZOOM_FADE_START_DIST - ZOOM_FADE_END_DIST))
      );
      targetOpacity = OVERVIEW_MAX_OPACITY * zoomFade * revealFactor;

      // Crisp, editorial scale proportional to viewing distance
      const desiredHeight = Math.max(11, Math.min(25, dist * 0.017));
      const scaleFactor = desiredHeight / 10;
      const desiredX = entry.baseScaleX * scaleFactor;
      const desiredY = entry.baseScaleY * scaleFactor;
      if (Math.abs(sprite.scale.x - desiredX) > 0.02) {
        sprite.scale.set(desiredX, desiredY, 1);
        needsNextFrame = true;
      }
    }

    const currentOpacity = sprite.material.opacity;
    const diff = targetOpacity - currentOpacity;
    if (Math.abs(diff) > 0.008) {
      sprite.material.opacity = currentOpacity + diff * 0.18;
      needsNextFrame = true;
    } else if (currentOpacity !== targetOpacity) {
      sprite.material.opacity = targetOpacity;
    }

    const shouldBeVisible = sprite.material.opacity > 0.015;
    if (sprite.visible !== shouldBeVisible) {
      sprite.visible = shouldBeVisible;
      needsNextFrame = true;
    }
  }

  return needsNextFrame;
}
