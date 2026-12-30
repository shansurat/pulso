import * as THREE from 'three';
import { getLeagueColor, getLeagueLinkColor, hexToRgba } from '../../utils/leagues';
import {
  LINK_PALETTE,
  SELECTED_LINK_PALETTE,
  getTeamNodeColor,
} from '../../utils/graphPalette';
import { getEndpointId } from '../../utils/graph';
import {
  DUO_HALF_SEPARATION,
  DUO_LOBE_RADIUS,
  PENTAMER_LOBE_CENTERS,
  PENTAMER_LOBE_RADIUS,
  TRIO_LOBE_CENTERS,
  TRIO_LOBE_RADIUS,
} from '../../utils/geometries';
import type { GraphLink, GraphNode } from '../../types/graph';
import type { GraphFrameState, NodeShape } from './types';

export const BATTLE_NODE_COLOR = '#eab308';
export const BATTLE_NODE_EMISSIVE = '#713f12';
export const BATTLE_NODE_EMISSIVE_INTENSITY = 0.35;

const BATTLE_SCALE_3WAY = 4.5;
const BATTLE_SCALE_RUMBLE = 5.2;
const BATTLE_VIEWS_SCALE_MIN = 4.0;
const BATTLE_VIEWS_SCALE_SPAN = 3.5;
const BATTLE_VIEWS_SCALE_MAX = 7.5;
const BATTLE_VIEWS_REF = 6_000_000;

const TEAM_SCALE_MIN = 2.6;
const TEAM_SCALE_BASE = 2.0;
const TEAM_SCALE_SPAN = 5.5;
const TEAM_SCALE_MAX = 7.5;
const TEAM_BATTLES_REF = 8;
const TEAM_VIEWS_REF = 100_000_000;

const TRIO_SCALE_MULT = 1.35;
const TRIO_SCALE_MIN = 4.6;
const TRIO_SCALE_MAX = 8.2;

const SQUAD_SCALE_MULT = 1.65;
const SQUAD_SCALE_MIN = 5.8;
const SQUAD_SCALE_MAX = 9.0;

const ADAPTIVE_DEGREE_PIVOT = 10;
const ADAPTIVE_DEGREE_EXPONENT = 0.42;
const ADAPTIVE_THICKNESS_MIN = 0.38;
const ADAPTIVE_THICKNESS_MAX = 1.15;

const DUO_WORLD_AXIS = new THREE.Vector3();
const INV_QUAT = new THREE.Quaternion();
const LOCAL_DIR = new THREE.Vector3();

export function computeNodeTargetScale(
  node: Pick<GraphNode, 'group' | 'total_views' | 'battleCount' | 'memberIds' | 'match_format'>,
  sizeBasis: 'battles' | 'views'
): number {
  if (node.group === 'Battle') {
    if (sizeBasis === 'views') {
      const views = Math.max(0, node.total_views ?? 0);
      const scaled =
        BATTLE_VIEWS_SCALE_MIN +
        Math.pow(views / BATTLE_VIEWS_REF, 0.4) * BATTLE_VIEWS_SCALE_SPAN;
      return Math.max(BATTLE_VIEWS_SCALE_MIN, Math.min(BATTLE_VIEWS_SCALE_MAX, scaled));
    }
    return node.match_format === '3way' ? BATTLE_SCALE_3WAY : BATTLE_SCALE_RUMBLE;
  }

  if (node.group === 'Team') {
    let baseScale: number;
    if (sizeBasis === 'views') {
      const views = Math.max(0, node.total_views ?? 0);
      baseScale = TEAM_SCALE_BASE + Math.pow(views / TEAM_VIEWS_REF, 0.4) * TEAM_SCALE_SPAN;
    } else {
      const battles = Math.max(0, node.battleCount ?? 0);
      baseScale = TEAM_SCALE_BASE + Math.pow(battles / TEAM_BATTLES_REF, 0.65) * TEAM_SCALE_SPAN;
    }

    const memberCount = node.memberIds?.length ?? 2;
    if (memberCount >= 4) {
      return Math.max(SQUAD_SCALE_MIN, Math.min(SQUAD_SCALE_MAX, baseScale * SQUAD_SCALE_MULT));
    }
    if (memberCount === 3) {
      return Math.max(TRIO_SCALE_MIN, Math.min(TRIO_SCALE_MAX, baseScale * TRIO_SCALE_MULT));
    }
    return Math.max(TEAM_SCALE_MIN, Math.min(TEAM_SCALE_MAX, baseScale));
  }

  if (sizeBasis === 'views') {
    const views = Math.max(0, node.total_views ?? 0);
    // Map 0 to 300M views on a steeper curve up to size 12.0 to make differences more obvious
    return Math.max(1.0, Math.min(12.0, 1.0 + Math.pow(views / 300_000_000, 0.4) * 11.0));
  }
  const battles = Math.max(0, node.battleCount ?? 0);
  // Map 0 to 40 battles on a steeper curve up to size 12.0 to make differences more obvious
  return Math.max(1.0, Math.min(12.0, 1.0 + Math.pow(battles / 40, 0.6) * 11.0));
}

export function getNodeDirectionalExtent(
  mesh: THREE.Mesh,
  shape: NodeShape | undefined,
  worldDir: THREE.Vector3,
  scaleOverride?: number
): number {
  const scale = scaleOverride ?? (mesh.scale.x || 1);
  if (shape === 'octahedron') {
    INV_QUAT.copy(mesh.quaternion).invert();
    LOCAL_DIR.copy(worldDir).applyQuaternion(INV_QUAT);
    return Math.max(Math.abs(LOCAL_DIR.x), Math.abs(LOCAL_DIR.y), Math.abs(LOCAL_DIR.z)) * scale;
  }
  if (shape === 'duo') {
    DUO_WORLD_AXIS.set(1, 0, 0).applyQuaternion(mesh.quaternion);
    return (DUO_HALF_SEPARATION * Math.abs(DUO_WORLD_AXIS.dot(worldDir)) + DUO_LOBE_RADIUS) * scale;
  }
  if (shape === 'trio' || shape === 'pentamer') {
    const centers = shape === 'trio' ? TRIO_LOBE_CENTERS : PENTAMER_LOBE_CENTERS;
    const lobeRadius = shape === 'trio' ? TRIO_LOBE_RADIUS : PENTAMER_LOBE_RADIUS;
    INV_QUAT.copy(mesh.quaternion).invert();
    LOCAL_DIR.copy(worldDir).applyQuaternion(INV_QUAT);
    let maxProj = -Infinity;
    for (let i = 0; i < centers.length; i++) {
      const proj = centers[i].dot(LOCAL_DIR);
      if (proj > maxProj) maxProj = proj;
    }
    return (maxProj + lobeRadius) * scale;
  }
  return scale;
}

function interpolateHex(hex1: string, hex2: string, t: number): string {
  const r1 = parseInt(hex1.slice(1, 3), 16);
  const g1 = parseInt(hex1.slice(3, 5), 16);
  const b1 = parseInt(hex1.slice(5, 7), 16);
  const r2 = parseInt(hex2.slice(1, 3), 16);
  const g2 = parseInt(hex2.slice(3, 5), 16);
  const b2 = parseInt(hex2.slice(5, 7), 16);
  const r = Math.round(r1 + (r2 - r1) * t);
  const g = Math.round(g1 + (g2 - g1) * t);
  const b = Math.round(b1 + (b2 - b1) * t);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

export function getViewsColor(views: number): string {
  // Power curve spreads colors out because view counts are heavily right-skewed
  const t = Math.min(1, Math.pow(views / 150_000_000, 0.4));
  if (t < 0.5) {
    return interpolateHex('#38bdf8', '#eab308', t * 2);
  }
  return interpolateHex('#eab308', '#f43f5e', (t - 0.5) * 2);
}

export function getBattlesColor(battles: number): string {
  const t = Math.min(1, Math.pow(battles / 40, 0.6));
  if (t < 0.5) {
    return interpolateHex('#38bdf8', '#eab308', t * 2);
  }
  return interpolateHex('#eab308', '#f43f5e', (t - 0.5) * 2);
}

export function getWinRateColor(rate: number): string {
  let h: number;
  let s: number;
  let l: number;
  if (rate < 0.5) {
    const t = rate / 0.5;
    h = t * 40;
    s = 75;
    l = 60 - t * 5;
  } else {
    const t = (rate - 0.5) / 0.5;
    h = 40 + t * 105;
    s = 75 - t * 10;
    l = 55;
  }
  return `hsl(${Math.round(h)}, ${Math.round(s)}%, ${Math.round(l)}%)`;
}

export function resolveNodeColor(
  node: GraphNode,
  state: Pick<GraphFrameState, 'selectedNodeId' | 'selectedLink' | 'colorMode' | 'nodeStats'>,
  isCenter: boolean,
  isHighlighted: boolean
): string {
  if ((state.selectedNodeId || state.selectedLink) && !isCenter && !isHighlighted) {
    return '#333333';
  }
  if (node.group === 'Battle') return BATTLE_NODE_COLOR;
  if (node.group === 'Team') return getTeamNodeColor(node.memberIds?.length ?? 0);
  if (state.colorMode === 'league') return getLeagueColor(node.primaryLeague);
  if (state.colorMode === 'views') return getViewsColor(node.total_views ?? 0);
  if (state.colorMode === 'battles') return getBattlesColor(node.battleCount ?? 0);
  return state.colorMode === 'winRate'
    ? getWinRateColor(state.nodeStats[node.id]?.winRate ?? 0.5)
    : '#a3a3a3';
}

export function resolveLinkColor(
  link: GraphLink,
  params: {
    selectedNodeId: string | null;
    selectedLink: GraphLink | null;
    highlightLinks: Set<GraphLink>;
    showBackgroundLinks: boolean;
    linkColorMode: 'relation' | 'battle_type' | 'format' | 'league';
  }
): string {
  const { selectedNodeId, selectedLink, highlightLinks, showBackgroundLinks, linkColorMode } = params;

  if (selectedNodeId || selectedLink) {
    if (highlightLinks.has(link)) {
      if (link.type === 'MEMBER_OF') return SELECTED_LINK_PALETTE.memberOf;
      if (link.type === 'WON') return SELECTED_LINK_PALETTE.won;
      if (link.type === 'LOST') return SELECTED_LINK_PALETTE.lost;
      if (link.type === 'DEFEATED') {
        const sourceId = getEndpointId(link.source);
        return sourceId === selectedNodeId
          ? SELECTED_LINK_PALETTE.won
          : SELECTED_LINK_PALETTE.lost;
      }
      return SELECTED_LINK_PALETTE.neutral;
    }
    return showBackgroundLinks ? 'rgba(255, 255, 255, 0.18)' : 'rgba(0,0,0,0)';
  }

  if (linkColorMode === 'battle_type') {
    if (link.match_type === 'tournament' || link.match_type === 'non_tournament_judged') {
      return hexToRgba(LINK_PALETTE.judged, 0.65);
    }
    if (link.match_type === 'promo') return hexToRgba(LINK_PALETTE.promo, 0.65);
    if (link.match_type === 'tryout') return hexToRgba(LINK_PALETTE.tryout, 0.65);
    return hexToRgba(LINK_PALETTE.neutral, 0.5);
  }

  if (linkColorMode === 'format') {
    if (link.match_format === '2v2') return hexToRgba(LINK_PALETTE.format2v2, 0.65);
    if (link.match_format === 'royal_rumble') return hexToRgba(LINK_PALETTE.formatRoyalRumble, 0.65);
    if (link.match_format === '3way') return hexToRgba(LINK_PALETTE.format3way, 0.65);
    if (link.match_format === '3v3' || link.match_format === '5v5') {
      return hexToRgba(LINK_PALETTE.formatTeam, 0.65);
    }
    if (link.match_format === 'handicap') return hexToRgba(LINK_PALETTE.formatHandicap, 0.65);
    return hexToRgba(LINK_PALETTE.neutral, 0.5);
  }

  if (linkColorMode === 'league') {
    if (link.type === 'MEMBER_OF') return hexToRgba(LINK_PALETTE.memberOf, 0.42);
    const primaryLeague = Array.isArray(link.leagues) && link.leagues.length > 0 ? link.leagues[0] : null;
    return hexToRgba(getLeagueLinkColor(primaryLeague), 0.72);
  }

  // relation (default)
  if (link.type === 'MEMBER_OF') return hexToRgba(LINK_PALETTE.memberOf, 0.4);
  if (link.type === 'WON') return hexToRgba(LINK_PALETTE.won, 0.65);
  if (link.type === 'LOST') return hexToRgba(LINK_PALETTE.lost, 0.55);
  if (link.match_type === 'tournament' || link.match_type === 'non_tournament_judged') {
    return hexToRgba(LINK_PALETTE.judged, 0.55);
  }
  if (link.match_type === 'promo') return hexToRgba(LINK_PALETTE.promo, 0.55);
  return hexToRgba(LINK_PALETTE.neutral, 0.5);
}

/**
 * Pre-computes inverse-degree thickness multipliers per visible link in O(E):
 * sparse outer nodes get crisper connectors (up to 1.15x) while dense veteran hubs thin out (down to 0.38x).
 */
export function buildLinkDegreeScaleMap(links: GraphLink[]): Map<GraphLink, number> {
  const degreeById = new Map<string, number>();
  for (let i = 0; i < links.length; i++) {
    const l = links[i];
    const sId = getEndpointId(l.source);
    const tId = getEndpointId(l.target);
    if (sId) degreeById.set(sId, (degreeById.get(sId) ?? 0) + 1);
    if (tId) degreeById.set(tId, (degreeById.get(tId) ?? 0) + 1);
  }

  const scaleByLink = new Map<GraphLink, number>();
  for (let i = 0; i < links.length; i++) {
    const l = links[i];
    const sId = getEndpointId(l.source);
    const tId = getEndpointId(l.target);
    const degS = Math.max(1, degreeById.get(sId) ?? 1);
    const degT = Math.max(1, degreeById.get(tId) ?? 1);
    const effDeg = Math.sqrt(degS * degT);
    const factor = Math.max(
      ADAPTIVE_THICKNESS_MIN,
      Math.min(ADAPTIVE_THICKNESS_MAX, Math.pow(ADAPTIVE_DEGREE_PIVOT / effDeg, ADAPTIVE_DEGREE_EXPONENT))
    );
    scaleByLink.set(l, factor);
  }
  return scaleByLink;
}

/**
 * Pre-computes zero-FPS-cost ambient opacity multipliers per visible link in O(E):
 * - Cross-league bridge highways stay crisp (`1.05`, clamped at render time)
 * - Dense intra-league hub-to-hub edges attenuate down to `0.32x` to dissolve interior haze
 * - Sparse local links stay crisp (`1.0x`) and `MEMBER_OF` tethers stay subtle (`0.78x`).
 */
export function buildLinkOpacityScaleMap(
  links: GraphLink[],
  nodeById: Map<string, GraphNode>
): Map<GraphLink, number> {
  const degreeById = new Map<string, number>();
  for (let i = 0; i < links.length; i++) {
    const l = links[i];
    if (l.type === 'MEMBER_OF') continue;
    const sId = getEndpointId(l.source);
    const tId = getEndpointId(l.target);
    if (sId) degreeById.set(sId, (degreeById.get(sId) ?? 0) + 1);
    if (tId) degreeById.set(tId, (degreeById.get(tId) ?? 0) + 1);
  }

  const opacityByLink = new Map<GraphLink, number>();
  for (let i = 0; i < links.length; i++) {
    const l = links[i];
    if (l.type === 'MEMBER_OF') {
      opacityByLink.set(l, 0.78);
      continue;
    }

    const sId = getEndpointId(l.source);
    const tId = getEndpointId(l.target);
    const sNode = nodeById.get(sId);
    const tNode = nodeById.get(tId);
    const isCrossLeague = Boolean(
      sNode?.primaryLeague &&
        tNode?.primaryLeague &&
        sNode.primaryLeague !== tNode.primaryLeague
    );

    if (isCrossLeague) {
      opacityByLink.set(l, 1.05);
      continue;
    }

    const degS = Math.max(1, degreeById.get(sId) ?? 1);
    const degT = Math.max(1, degreeById.get(tId) ?? 1);
    const effDeg = Math.sqrt(degS * degT);
    const scale = Math.max(0.32, Math.min(1.0, Math.pow(7 / effDeg, 0.52)));
    opacityByLink.set(l, scale);
  }

  return opacityByLink;
}
