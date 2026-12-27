import * as THREE from 'three';
import SpriteText from 'three-spritetext';
import { getTeamNodeColor } from '../../utils/graphPalette';
import {
  getDuoMoleculeGeometry,
  getPentamerMoleculeGeometry,
  getSharedDodecahedronGeometry,
  getSharedOctahedronGeometry,
  getSharedSphereGeometry,
  getTrioMoleculeGeometry,
} from '../../utils/geometries';
import type { GraphNode } from '../../types/graph';
import {
  BATTLE_NODE_COLOR,
  BATTLE_NODE_EMISSIVE,
  BATTLE_NODE_EMISSIVE_INTENSITY,
} from './nodeStyling';
import type { NodeRegistry, NodeSceneEntry, NodeShape } from './types';

export const UNIT_X = new THREE.Vector3(1, 0, 0);
export const DUO_FALLBACK_AXIS = new THREE.Vector3(0.85, 0.4, 0.34).normalize();
export const TRIO_FALLBACK_QUAT = new THREE.Quaternion().setFromEuler(
  new THREE.Euler(0.35, 0.45, 0.2)
);

const LABEL_FONT_FACE = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

export function createNodeRegistry(): NodeRegistry {
  return {
    entries: [],
    byId: new Map<string, NodeSceneEntry>(),
  };
}

export function clearNodeRegistry(registry: NodeRegistry): void {
  registry.entries.length = 0;
  registry.byId.clear();
}

export function registerNodeEntry(registry: NodeRegistry, entry: NodeSceneEntry): void {
  const existing = registry.byId.get(entry.id);
  if (existing) {
    const idx = registry.entries.indexOf(existing);
    if (idx !== -1) registry.entries.splice(idx, 1);
  }
  registry.entries.push(entry);
  registry.byId.set(entry.id, entry);
}

/**
 * Builds the 3D Group + Mesh for a graph node with a dedicated MeshLambertMaterial
 * (so per-node selection dimming never leaks across instances).
 * SpriteText labels are created lazily on first visibility via `ensureNodeSprite`.
 */
export function createNodeEntry(node: GraphNode, isAnchor: boolean): NodeSceneEntry {
  const group = new THREE.Group();
  group.name = 'node-group';
  group.userData = { node, isAnchor };

  const memberCount = node.group === 'Team' ? (node.memberIds?.length ?? 0) : 0;
  const nodeShape: NodeShape | undefined =
    node.group === 'Battle'
      ? 'octahedron'
      : memberCount === 2
        ? 'duo'
        : memberCount === 3
          ? 'trio'
          : memberCount >= 5
            ? 'pentamer'
            : undefined;

  let geometry: THREE.BufferGeometry = getSharedSphereGeometry();
  let color = '#a3a3a3';
  let material: THREE.MeshLambertMaterial;

  if (node.group === 'Battle') {
    geometry = getSharedOctahedronGeometry();
    color = BATTLE_NODE_COLOR;
    material = new THREE.MeshLambertMaterial({
      color,
      emissive: BATTLE_NODE_EMISSIVE,
      emissiveIntensity: BATTLE_NODE_EMISSIVE_INTENSITY,
      transparent: true,
      opacity: 0.9,
    });
  } else if (node.group === 'Team') {
    geometry =
      nodeShape === 'duo'
        ? getDuoMoleculeGeometry()
        : nodeShape === 'trio'
          ? getTrioMoleculeGeometry()
          : nodeShape === 'pentamer'
            ? getPentamerMoleculeGeometry()
            : getSharedDodecahedronGeometry();
    color = getTeamNodeColor(memberCount);
    material = new THREE.MeshLambertMaterial({
      color,
      transparent: true,
      opacity: 0.9,
    });
  } else {
    material = new THREE.MeshLambertMaterial({
      color,
      transparent: true,
      opacity: 0.9,
    });
  }

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'node-mesh';

  if (nodeShape === 'duo') {
    mesh.quaternion.setFromUnitVectors(UNIT_X, DUO_FALLBACK_AXIS);
  } else if (nodeShape === 'trio' || nodeShape === 'pentamer') {
    mesh.quaternion.copy(TRIO_FALLBACK_QUAT);
  }

  // Start scaled near zero so nodes organically bloom outward via frameSync lerp
  mesh.scale.setScalar(0.01);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);

  return {
    id: node.id,
    group,
    mesh,
    sprite: null,
    node,
    nodeShape,
    isAnchor,
    currentColor: color,
    lastAxisX: DUO_FALLBACK_AXIS.x,
    lastAxisY: DUO_FALLBACK_AXIS.y,
    lastAxisZ: DUO_FALLBACK_AXIS.z,
    spriteBaseScaleX: 1,
    spriteBaseScaleY: 1,
    spriteCurrentY: undefined,
    originalGroupRaycast: group.raycast,
    originalMeshRaycast: mesh.raycast,
    originalSpriteRaycast: null,
  };
}

/**
 * Lazily creates and attaches a SpriteText label only on the first frame it becomes visible.
 * Uses the 3-arg constructor + single fontFace setter (2 canvas draws vs 5 previously) and
 * relies on SpriteText's default transparent background (`false`, avoiding an extra fillRect).
 */
export function ensureNodeSprite(entry: NodeSceneEntry, labelText: string): SpriteText {
  if (entry.sprite) return entry.sprite;

  const cleanLabel = labelText.replaceAll(' & ', ' / ');
  const sprite = new SpriteText(cleanLabel, 3.5, '#ffffff');
  sprite.name = 'node-label';
  sprite.fontFace = LABEL_FONT_FACE;
  sprite.material.depthWrite = false;
  sprite.material.depthTest = false;
  sprite.renderOrder = 30;
  sprite.visible = false;

  entry.sprite = sprite;
  entry.spriteBaseScaleX = sprite.scale.x;
  entry.spriteBaseScaleY = sprite.scale.y;
  entry.originalSpriteRaycast = sprite.raycast;
  entry.group.add(sprite);

  return sprite;
}
