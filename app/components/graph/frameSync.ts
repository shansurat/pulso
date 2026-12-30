import * as THREE from 'three';
import {
  BATTLE_NODE_EMISSIVE,
  BATTLE_NODE_EMISSIVE_INTENSITY,
  computeNodeTargetScale,
  getNodeDirectionalExtent,
  resolveNodeColor,
} from './nodeStyling';
import {
  DUO_FALLBACK_AXIS,
  TRIO_FALLBACK_QUAT,
  UNIT_X,
  ensureNodeSprite,
} from './nodeFactory';
import type {
  CameraEntranceGlide,
  CameraMotionState,
  GraphFrameState,
  NodeRegistry,
  NodeSceneEntry,
  ThreeLinkObject,
  TooltipRenderState,
  TrackballControlsLike,
} from './types';
import type { ConstellationTransitionState } from './constellationMotion';

export const IDLE_ORBIT_DELAY_MS = 1200;

const PARALLAX_BASE_MAX_ANGLE = 0.14; // ~±8.0° across viewport
const IDLE_ORBIT_RAD_PER_SEC = 0.12; // ~6.9°/s gentle continuous orbit
const IDLE_ORBIT_RAMP_SEC = 1.4; // smooth 0 -> 1 angular velocity ramp

const TOOLTIP_GAP_PX = 8;
const TOOLTIP_CARET_HEIGHT_PX = 7;
const TOOLTIP_MARGIN_PX = 12;

const NOOP_RAYCAST = () => {};

// Module-scoped scratch objects to avoid per-frame GC allocations
const WORLD_UP = new THREE.Vector3(0, 1, 0);
const GLIDE_DIR = new THREE.Vector3();
const GLIDE_RIGHT = new THREE.Vector3();
const GLIDE_YAW_QUAT = new THREE.Quaternion();
const GLIDE_PITCH_QUAT = new THREE.Quaternion();
const DUO_DIR = new THREE.Vector3();
const TRIO_TARGET_QUAT = new THREE.Quaternion();
const TRIO_BASIS = new THREE.Matrix4();
const TRIO_CENTROID = new THREE.Vector3();
const TRIO_U = new THREE.Vector3();
const TRIO_V = new THREE.Vector3();
const TRIO_W = new THREE.Vector3();
const TRIO_AB = new THREE.Vector3();
const TRIO_AC = new THREE.Vector3();
const NEG_CAM_UP = new THREE.Vector3();
const SPRITE_CAM_UP = new THREE.Vector3();
const PARALLAX_OFFSET = new THREE.Vector3();
const PARALLAX_UP = new THREE.Vector3();
const PARALLAX_RIGHT = new THREE.Vector3();
const PARALLAX_YAW_QUAT = new THREE.Quaternion();
const PARALLAX_PITCH_QUAT = new THREE.Quaternion();
const ORBIT_AXIS = new THREE.Vector3();
const ORBIT_QUAT = new THREE.Quaternion();
const LOCK_WORLD_POS = new THREE.Vector3();
const TOOLTIP_WORLD_CENTER = new THREE.Vector3();
const TOOLTIP_CAM_UP = new THREE.Vector3();
const TOOLTIP_EDGE_POS = new THREE.Vector3();
const TOOLTIP_NDC = new THREE.Vector3();

/**
 * Positions the camera along a smooth spherical-orbit arc for the initial constellation reveal.
 */
export function applyEntranceGlidePose(
  camera: THREE.Camera,
  controls: TrackballControlsLike,
  glide: CameraEntranceGlide,
  rawU: number
): void {
  const u = Math.max(0, Math.min(1, rawU));
  const inv = 1 - u;
  const eased = 1 - inv * inv * inv * inv * inv; // easeOutQuint

  const dist = glide.startDistance + (glide.endDistance - glide.startDistance) * eased;
  const yaw = glide.startYawOffset * (1 - eased);
  const pitch = glide.startPitchOffset * (1 - eased);

  GLIDE_DIR.set(glide.endDir.x, glide.endDir.y, glide.endDir.z).normalize();
  GLIDE_YAW_QUAT.setFromAxisAngle(WORLD_UP, yaw);
  GLIDE_DIR.applyQuaternion(GLIDE_YAW_QUAT);

  GLIDE_RIGHT.crossVectors(WORLD_UP, GLIDE_DIR);
  if (GLIDE_RIGHT.lengthSq() > 1e-6) {
    GLIDE_RIGHT.normalize();
    GLIDE_PITCH_QUAT.setFromAxisAngle(GLIDE_RIGHT, pitch);
    GLIDE_DIR.applyQuaternion(GLIDE_PITCH_QUAT).normalize();
  }

  controls.target.set(glide.lookAt.x, glide.lookAt.y, glide.lookAt.z);
  camera.up.set(0, 1, 0);
  camera.position.set(
    glide.lookAt.x + GLIDE_DIR.x * dist,
    glide.lookAt.y + GLIDE_DIR.y * dist,
    glide.lookAt.z + GLIDE_DIR.z * dist
  );
  camera.lookAt(controls.target);
  camera.updateMatrixWorld();
}

/**
 * Steps entrance camera glide, camera lock-on lerp, TrackballControls idle auto-orbit,
 * and 3D rotational cursor parallax. Returns true if another animation frame is required.
 */
export function stepCameraMotion(
  camera: THREE.Camera,
  controls: TrackballControlsLike,
  state: GraphFrameState,
  motion: CameraMotionState,
  registry: NodeRegistry,
  transitionUntil: number,
  now: number,
  onClearHover: () => void
): boolean {
  let needsNextFrame = false;
  const camPos = camera.position;
  const isTransitioning = now < transitionUntil;
  const isHoveringTarget = Boolean(state.hoveredNodeId || state.hoveredLink);
  const isLocked = Boolean(state.isCameraLocked && state.selectedNodeId);

  // Curved spherical entrance glide on first load (aborts instantly on user input or selection)
  const glide = motion.entranceGlide;
  if (glide?.active) {
    if (motion.isDragging || isTransitioning || state.selectedNodeId || state.selectedLink) {
      motion.entranceGlide = null;
    } else {
      const rawU = glide.durationMs > 0 ? (now - glide.startTime) / glide.durationMs : 1;
      applyEntranceGlidePose(camera, controls, glide, rawU);
      motion.parallaxCurrent.yaw = 0;
      motion.parallaxCurrent.pitch = 0;
      motion.parallaxAnchor.nx = motion.pointerNorm.x;
      motion.parallaxAnchor.ny = motion.pointerNorm.y;

      if (rawU >= 1) {
        motion.entranceGlide = null;
        // Hand off seamlessly into ramped ambient drift with no dead-still pause
        motion.orbitRamp = 0;
        motion.lastOrbitFrameAt = now;
        motion.lastInteractionAt = now - IDLE_ORBIT_DELAY_MS;
      }
      return true;
    }
  }

  // Keep orbit pivot locked onto the selected node once camera fly-in finishes
  if (isLocked && !isTransitioning && state.selectedNodeId) {
    const selectedEntry = registry.byId.get(state.selectedNodeId);
    if (selectedEntry && selectedEntry.group.parent) {
      selectedEntry.group.getWorldPosition(LOCK_WORLD_POS);
      if (controls.target.distanceToSquared(LOCK_WORLD_POS) > 1e-4) {
        controls.target.lerp(LOCK_WORLD_POS, 0.15);
        camera.lookAt(controls.target);
        camera.updateMatrixWorld();
        needsNextFrame = true;
      }
    }
  }

  // TrackballControls has no built-in autoRotate and does not lock camera.up to world Y.
  // Drive Idle Orbit & 3D Cursor Parallax via camera-local quaternions so they work at any 360° angle.
  const shouldAutoRotate = Boolean(
    !motion.reducedMotion &&
      state.ambientDrift &&
      !motion.isDragging &&
      !isTransitioning &&
      !state.selectedLink &&
      now - motion.lastInteractionAt > IDLE_ORBIT_DELAY_MS
  );
  motion.isIdleOrbiting = shouldAutoRotate;

  if (shouldAutoRotate) {
    if (state.hoveredNodeId || state.hoveredLink) {
      onClearHover();
    }

    const dt =
      motion.lastOrbitFrameAt > 0
        ? Math.min(0.05, (now - motion.lastOrbitFrameAt) / 1000)
        : 0.016;
    motion.lastOrbitFrameAt = now;

    // Smoothstep velocity ramp so idle drift eases in softly instead of snapping
    motion.orbitRamp = Math.min(1, motion.orbitRamp + dt / IDLE_ORBIT_RAMP_SEC);
    const ramp = motion.orbitRamp;
    const smoothRamp = ramp * ramp * (3 - 2 * ramp);

    PARALLAX_OFFSET.copy(camPos).sub(controls.target);
    if (PARALLAX_OFFSET.lengthSq() > 1e-3) {
      ORBIT_AXIS.copy(camera.up).normalize();
      ORBIT_QUAT.setFromAxisAngle(ORBIT_AXIS, IDLE_ORBIT_RAD_PER_SEC * smoothRamp * dt);
      PARALLAX_OFFSET.applyQuaternion(ORBIT_QUAT);
      camPos.copy(controls.target).add(PARALLAX_OFFSET);
      camera.lookAt(controls.target);
      camera.updateMatrixWorld();
    }
    needsNextFrame = true;
  } else {
    motion.lastOrbitFrameAt = 0;
    motion.orbitRamp = 0;
  }

  if (!motion.reducedMotion && motion.finePointer && state.cursorParallax) {
    const maxAngle =
      PARALLAX_BASE_MAX_ANGLE * Math.max(0.5, Math.min(2.0, state.cameraSensitivity));
    const cur = motion.parallaxCurrent;
    const anchor = motion.parallaxAnchor;
    const ptr = motion.pointerNorm;

    let targetYaw = cur.yaw;
    let targetPitch = cur.pitch;

    if (isTransitioning) {
      cur.yaw = 0;
      cur.pitch = 0;
      targetYaw = 0;
      targetPitch = 0;
      anchor.nx = ptr.x;
      anchor.ny = ptr.y;
    } else if (motion.isDragging || isHoveringTarget || isLocked) {
      if (maxAngle > 0) {
        anchor.nx = ptr.x - cur.yaw / maxAngle;
        anchor.ny = ptr.y - cur.pitch / maxAngle;
      }
    } else {
      targetYaw = Math.max(-maxAngle, Math.min(maxAngle, (ptr.x - anchor.nx) * maxAngle));
      targetPitch = Math.max(-maxAngle, Math.min(maxAngle, (ptr.y - anchor.ny) * maxAngle));
    }

    if (
      Math.abs(targetYaw - cur.yaw) > 0.00008 ||
      Math.abs(targetPitch - cur.pitch) > 0.00008
    ) {
      const nextYaw = cur.yaw + (targetYaw - cur.yaw) * 0.11;
      const nextPitch = cur.pitch + (targetPitch - cur.pitch) * 0.11;
      const dYaw = nextYaw - cur.yaw;
      const dPitch = nextPitch - cur.pitch;

      PARALLAX_OFFSET.copy(camPos).sub(controls.target);
      if (PARALLAX_OFFSET.lengthSq() > 1e-3) {
        PARALLAX_UP.copy(camera.up).normalize();
        PARALLAX_RIGHT.crossVectors(PARALLAX_UP, PARALLAX_OFFSET);
        if (PARALLAX_RIGHT.lengthSq() > 1e-6) {
          PARALLAX_RIGHT.normalize();
          PARALLAX_YAW_QUAT.setFromAxisAngle(PARALLAX_UP, dYaw);
          PARALLAX_PITCH_QUAT.setFromAxisAngle(PARALLAX_RIGHT, dPitch);

          PARALLAX_OFFSET.applyQuaternion(PARALLAX_YAW_QUAT).applyQuaternion(PARALLAX_PITCH_QUAT);
          camera.up.applyQuaternion(PARALLAX_PITCH_QUAT).normalize();

          camPos.copy(controls.target).add(PARALLAX_OFFSET);
          camera.lookAt(controls.target);
          camera.updateMatrixWorld();
        }
      }

      cur.yaw = nextYaw;
      cur.pitch = nextPitch;
      needsNextFrame = true;
    }
  }

  return needsNextFrame;
}

/**
 * Syncs link visibility, adaptive cylinder thickness, renderOrder, raycast gating, and opacity.
 */
export function syncLinksFrame(state: GraphFrameState, linkRevealAlpha = 1): boolean {
  let needsNextFrame = false;
  let missingLinkMeshes = false;
  const hasSelection = Boolean(state.selectedNodeId || state.selectedLink);
  const links = state.displayData.links;

  for (let i = 0; i < links.length; i++) {
    const rawLink = links[i];
    const link = rawLink as ThreeLinkObject;
    const lineContainer = link.__lineObj;
    if (!lineContainer) {
      missingLinkMeshes = true;
      continue;
    }

    const isHighlighted = hasSelection ? state.highlightLinks.has(rawLink) : false;
    const isHoveredLink = state.hoveredLink === rawLink;
    const isHiddenBackground = Boolean(hasSelection && !isHighlighted && !state.showBackgroundLinks);

    if (lineContainer.visible !== !isHiddenBackground) {
      lineContainer.visible = !isHiddenBackground;
      needsNextFrame = true;
    }

    const meshObj = (
      lineContainer.type === 'Group' && lineContainer.children.length > 0
        ? lineContainer.children[0]
        : lineContainer
    ) as THREE.Mesh;

    if (meshObj.type === 'Mesh') {
      const rawDegreeScale = state.adaptiveLinkThickness
        ? (state.linkDegreeScaleMap.get(rawLink) ?? 1.0)
        : 1.0;
      let targetWidthScale: number;

      if (isHiddenBackground) {
        targetWidthScale = 0.001;
      } else if (hasSelection && !isHighlighted) {
        targetWidthScale = state.linkThickness * 0.55 * Math.min(1.0, rawDegreeScale);
      } else if (hasSelection && isHighlighted) {
        const focusedScale = state.adaptiveLinkThickness
          ? 0.5 * rawDegreeScale + 0.5 * 1.15
          : 1.0;
        targetWidthScale = isHoveredLink
          ? Math.max(state.linkThickness * 1.25, state.linkThickness * focusedScale * 1.25)
          : state.linkThickness * focusedScale;
      } else if (isHoveredLink) {
        targetWidthScale = Math.max(
          state.linkThickness * 1.2,
          state.linkThickness * rawDegreeScale * 1.3
        );
      } else {
        targetWidthScale = state.linkThickness * rawDegreeScale;
      }

      if (
        Math.abs(meshObj.scale.x - targetWidthScale) > 0.005 ||
        Math.abs(meshObj.scale.y - targetWidthScale) > 0.005
      ) {
        meshObj.scale.x = targetWidthScale;
        meshObj.scale.y = targetWidthScale;
        needsNextFrame = true;
      }
    }

    const targetRenderOrder = hasSelection && isHighlighted ? 10 : 0;
    if (lineContainer.renderOrder !== targetRenderOrder) {
      lineContainer.renderOrder = targetRenderOrder;
      needsNextFrame = true;
    }

    if (!lineContainer.userData.originalRaycast) {
      lineContainer.userData.originalRaycast = lineContainer.raycast;
    }
    if (hasSelection && !isHighlighted) {
      lineContainer.raycast = NOOP_RAYCAST;
    } else {
      lineContainer.raycast = lineContainer.userData.originalRaycast as typeof lineContainer.raycast;
    }

    if (meshObj.material) {
      const currentMat = Array.isArray(meshObj.material) ? meshObj.material[0] : meshObj.material;
      if (currentMat && !currentMat.userData?.isPulsoClone) {
        const newMat = currentMat.clone();
        newMat.userData = {
          ...newMat.userData,
          isPulsoClone: true,
          baseOpacity: currentMat.opacity,
        };
        meshObj.material = Array.isArray(meshObj.material) ? [newMat] : newMat;
        needsNextFrame = true;
      }

      const mat = Array.isArray(meshObj.material) ? meshObj.material[0] : meshObj.material;
      if (mat) {
        const baseOpacity =
          typeof mat.userData?.baseOpacity === 'number' ? mat.userData.baseOpacity : 0.2;
        const ambientAttenuation = isHoveredLink
          ? 1.0
          : (state.linkOpacityScaleMap.get(rawLink) ?? 1.0);
        const baseTargetOpacity =
          hasSelection && !isHighlighted
            ? state.showBackgroundLinks
              ? 0.06 * state.linkOpacity
              : 0.0
            : isHighlighted
              ? Math.min(1, Math.max(baseOpacity, 0.35) * state.linkOpacity)
              : Math.min(1, baseOpacity * ambientAttenuation * state.linkOpacity);
        const targetOpacity = baseTargetOpacity * linkRevealAlpha;
        const targetDepthWrite = targetOpacity >= 0.99;

        if (mat.depthTest !== true) {
          mat.depthTest = true;
          mat.needsUpdate = true;
          needsNextFrame = true;
        }
        if (mat.depthWrite !== targetDepthWrite) {
          mat.depthWrite = targetDepthWrite;
        }
        if (!mat.transparent && targetOpacity < 1) {
          mat.transparent = true;
          mat.needsUpdate = true;
        }
        if (Math.abs(mat.opacity - targetOpacity) > 0.005) {
          mat.opacity = targetOpacity;
          needsNextFrame = true;
        }
      }
    }
  }

  return needsNextFrame || missingLinkMeshes;
}

function alignMolecularNode(entry: NodeSceneEntry, state: GraphFrameState): boolean {
  const node = state.nodeById.get(entry.id) ?? entry.node;

  if (entry.nodeShape === 'duo') {
    const memberIds = node.memberIds;
    const nodeA = memberIds && memberIds.length === 2 ? state.nodeById.get(memberIds[0]) : undefined;
    const nodeB = memberIds && memberIds.length === 2 ? state.nodeById.get(memberIds[1]) : undefined;

    if (
      nodeA &&
      nodeB &&
      typeof nodeA.x === 'number' &&
      typeof nodeA.y === 'number' &&
      typeof nodeA.z === 'number' &&
      typeof nodeB.x === 'number' &&
      typeof nodeB.y === 'number' &&
      typeof nodeB.z === 'number'
    ) {
      DUO_DIR.set(nodeB.x - nodeA.x, nodeB.y - nodeA.y, nodeB.z - nodeA.z);
      if (DUO_DIR.lengthSq() > 1e-4) {
        DUO_DIR.normalize();
        if (DUO_DIR.x < 0) DUO_DIR.negate();
      } else {
        DUO_DIR.copy(DUO_FALLBACK_AXIS);
      }
    } else {
      DUO_DIR.copy(DUO_FALLBACK_AXIS);
    }

    if (
      Math.abs(entry.lastAxisX - DUO_DIR.x) > 0.001 ||
      Math.abs(entry.lastAxisY - DUO_DIR.y) > 0.001 ||
      Math.abs(entry.lastAxisZ - DUO_DIR.z) > 0.001
    ) {
      entry.mesh.quaternion.setFromUnitVectors(UNIT_X, DUO_DIR);
      entry.lastAxisX = DUO_DIR.x;
      entry.lastAxisY = DUO_DIR.y;
      entry.lastAxisZ = DUO_DIR.z;
      return true;
    }
    return false;
  }

  if (entry.nodeShape === 'trio' || entry.nodeShape === 'pentamer') {
    const memberIds = node.memberIds;
    const nodeA = memberIds && memberIds.length >= 3 ? state.nodeById.get(memberIds[0]) : undefined;
    const nodeB = memberIds && memberIds.length >= 3 ? state.nodeById.get(memberIds[1]) : undefined;
    const nodeC = memberIds && memberIds.length >= 3 ? state.nodeById.get(memberIds[2]) : undefined;

    let aligned = false;
    if (
      nodeA &&
      nodeB &&
      nodeC &&
      typeof nodeA.x === 'number' &&
      typeof nodeA.y === 'number' &&
      typeof nodeA.z === 'number' &&
      typeof nodeB.x === 'number' &&
      typeof nodeB.y === 'number' &&
      typeof nodeB.z === 'number' &&
      typeof nodeC.x === 'number' &&
      typeof nodeC.y === 'number' &&
      typeof nodeC.z === 'number'
    ) {
      TRIO_CENTROID.set(
        (nodeA.x + nodeB.x + nodeC.x) / 3,
        (nodeA.y + nodeB.y + nodeC.y) / 3,
        (nodeA.z + nodeB.z + nodeC.z) / 3
      );
      TRIO_AB.set(nodeB.x - nodeA.x, nodeB.y - nodeA.y, nodeB.z - nodeA.z);
      TRIO_AC.set(nodeC.x - nodeA.x, nodeC.y - nodeA.y, nodeC.z - nodeA.z);
      TRIO_W.crossVectors(TRIO_AB, TRIO_AC);
      TRIO_U.set(
        nodeA.x - TRIO_CENTROID.x,
        nodeA.y - TRIO_CENTROID.y,
        nodeA.z - TRIO_CENTROID.z
      );

      if (TRIO_W.lengthSq() > 1e-4 && TRIO_U.lengthSq() > 1e-4) {
        TRIO_W.normalize();
        TRIO_U.normalize();
        TRIO_V.crossVectors(TRIO_W, TRIO_U).normalize();
        TRIO_BASIS.makeBasis(TRIO_U, TRIO_V, TRIO_W);
        TRIO_TARGET_QUAT.setFromRotationMatrix(TRIO_BASIS);
        aligned = true;
      }
    }

    if (!aligned) {
      TRIO_TARGET_QUAT.copy(TRIO_FALLBACK_QUAT);
    }

    if (Math.abs(entry.mesh.quaternion.dot(TRIO_TARGET_QUAT)) < 0.999998) {
      entry.mesh.quaternion.copy(TRIO_TARGET_QUAT);
      return true;
    }
  }

  return false;
}

/**
 * Syncs node render order, raycast gating, opacity, bloom scale, Lambert colors,
 * molecular orientations, and LOD SpriteText labels (lazily created on first visibility).
 */
export function syncNodesAndSpritesFrame(
  camera: THREE.Camera,
  state: GraphFrameState,
  registry: NodeRegistry,
  transition?: ConstellationTransitionState
): boolean {
  let needsNextFrame = false;
  const camPos = camera.position;
  const hasSelection = Boolean(state.selectedNodeId || state.selectedLink);

  // Compute camera up-vector once per frame for SpriteText offsets and directional extents
  SPRITE_CAM_UP.setFromMatrixColumn(camera.matrixWorld, 1).normalize();

  const entries = registry.entries;
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const obj = entry.group;
    if (obj.parent === null) continue; // Unattached nodes will be attached by three-forcegraph shortly

    const mesh = entry.mesh;
    const node = state.nodeById.get(entry.id) ?? entry.node;

    const isCenter = state.selectedNodeId === node.id;
    const isHighlighted = state.highlightNodes.has(node.id);
    const isInteractive = !hasSelection || isCenter || isHighlighted;

    // Render order & depth write for subgraph foregrounding
    let targetRenderOrder = 0;
    let targetDepthWrite = true;
    if (hasSelection) {
      if (isCenter || isHighlighted) {
        targetRenderOrder = 20;
        targetDepthWrite = true;
      } else {
        targetRenderOrder = 0;
        targetDepthWrite = false;
      }
    }

    if (obj.renderOrder !== targetRenderOrder) {
      obj.renderOrder = targetRenderOrder;
      mesh.renderOrder = targetRenderOrder;
      if (entry.sprite) entry.sprite.renderOrder = 30;
      needsNextFrame = true;
    }

    // Raycast gating for dimmed background nodes
    if (!isInteractive) {
      obj.raycast = NOOP_RAYCAST;
      mesh.raycast = NOOP_RAYCAST;
      if (entry.sprite) entry.sprite.raycast = NOOP_RAYCAST;
    } else {
      obj.raycast = entry.originalGroupRaycast;
      mesh.raycast = entry.originalMeshRaycast;
      if (entry.sprite && entry.originalSpriteRaycast) {
        entry.sprite.raycast = entry.originalSpriteRaycast;
      }
    }

    // Material opacity & depth settings
    const activeMat = (
      Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
    ) as THREE.MeshLambertMaterial | undefined;

    if (activeMat) {
      if (activeMat.depthTest !== true) {
        activeMat.depthTest = true;
        activeMat.needsUpdate = true;
        needsNextFrame = true;
      }
      if (activeMat.depthWrite !== targetDepthWrite) {
        activeMat.depthWrite = targetDepthWrite;
        activeMat.needsUpdate = true;
        needsNextFrame = true;
      }

      let targetNodeOpacity = 0.9;
      if (hasSelection) {
        if (!isCenter && !isHighlighted) {
          targetNodeOpacity = 0.03;
        } else if (isHighlighted && !isCenter) {
          targetNodeOpacity = state.hoveredNodeId === node.id ? 1.0 : 0.7;
        }
      }

      if (Math.abs(activeMat.opacity - targetNodeOpacity) > 0.01) {
        activeMat.opacity = targetNodeOpacity;
        activeMat.transparent = true;
        activeMat.needsUpdate = true;
        needsNextFrame = true;
      }
    }

    // Scale node geometry smoothly (locked to radial unfurl wave during first-load reveal)
    const targetScale = computeNodeTargetScale(node, state.sizeBasis);
    const activeUnfurlTrack =
      transition?.active && transition.mode === 'unfurl'
        ? transition.trackById.get(entry.id)
        : undefined;

    if (activeUnfurlTrack) {
      const waveScale = Math.max(0.01, targetScale * activeUnfurlTrack.bloomFactor);
      if (Math.abs(mesh.scale.x - waveScale) > 0.005) {
        mesh.scale.setScalar(waveScale);
      }
      needsNextFrame = true;
    } else {
      const currentScale = mesh.scale.x;
      if (Math.abs(currentScale - targetScale) > 0.01) {
        const nextScale = currentScale + (targetScale - currentScale) * 0.15;
        mesh.scale.setScalar(nextScale);
        needsNextFrame = true;
      }
    }

    // Per-node Lambert color & Battle emissive floor
    const targetColorStr = resolveNodeColor(node, state, isCenter, isHighlighted);
    if (entry.currentColor !== targetColorStr && activeMat) {
      activeMat.color.set(targetColorStr);
      if (node.group === 'Battle') {
        const isDimmed = targetColorStr === '#333333';
        activeMat.emissive.set(isDimmed ? '#000000' : BATTLE_NODE_EMISSIVE);
        activeMat.emissiveIntensity = isDimmed ? 0 : BATTLE_NODE_EMISSIVE_INTENSITY;
      }
      entry.currentColor = targetColorStr;
      needsNextFrame = true;
    }

    // Molecular orientation for Team nodes
    if (entry.nodeShape === 'duo' || entry.nodeShape === 'trio' || entry.nodeShape === 'pentamer') {
      if (alignMolecularNode(entry, state)) {
        needsNextFrame = true;
      }
    }

    // Ambient 3D text labels (Battle hubs intentionally omit SpriteText)
    if (node.group === 'Battle') continue;

    if (!state.showLabels || (activeUnfurlTrack && activeUnfurlTrack.bloomFactor < 0.72)) {
      if (entry.sprite && entry.sprite.visible) {
        entry.sprite.visible = false;
        needsNextFrame = true;
      }
      continue;
    }

    const distance = Math.max(10, camPos.distanceTo(obj.position));
    const nodeHeight = getNodeDirectionalExtent(mesh, entry.nodeShape, SPRITE_CAM_UP, targetScale);
    let targetVisible = false;
    let tgtHeight = 5.5;
    let targetY = nodeHeight + 3.5;
    let targetOpacity = 0.7;

    if (hasSelection) {
      const constantScreenScale = distance / 400;

      if (isCenter) {
        let distanceOpacity = 1.0;
        if (distance > 1500) distanceOpacity = Math.max(0, 1.0 - (distance - 1500) / 500);

        targetVisible = distanceOpacity > 0;
        tgtHeight = 8.0 * constantScreenScale;
        targetY = nodeHeight + 4.5 * constantScreenScale;
        targetOpacity = distanceOpacity;
      } else if (isHighlighted) {
        if (!state.showNeighborLabels && state.hoveredNodeId !== node.id) {
          targetVisible = false;
        } else {
          let distanceOpacity = 1.0;
          if (distance > 200) {
            distanceOpacity = Math.max(0, 1.0 - (distance - 200) / 250);
          }

          targetVisible = distanceOpacity > 0;
          tgtHeight = 5.5 * constantScreenScale;
          targetY = nodeHeight + 3.5 * constantScreenScale;
          targetOpacity = state.hoveredNodeId === node.id ? 1.0 : 0.85 * distanceOpacity;
        }
      }
    } else {
      const distSq = camPos.distanceToSquared(obj.position);
      const maxDistSq = entry.isAnchor ? 1280 * 1280 : 520 * 520;

      if (distSq < maxDistSq || state.hoveredNodeId === node.id) {
        targetVisible = true;
        if (state.hoveredNodeId === node.id) {
          targetOpacity = 1.0;
        } else if (entry.isAnchor) {
          const dist = Math.sqrt(distSq);
          targetOpacity = 0.45 * Math.max(0, Math.min(1, (1280 - dist) / 320));
        } else {
          const dist = Math.sqrt(distSq);
          targetOpacity = 0.6 * Math.max(0, Math.min(1, (520 - dist) / 130));
        }
      }
    }

    if (!targetVisible) {
      if (entry.sprite && entry.sprite.visible) {
        entry.sprite.visible = false;
        needsNextFrame = true;
      }
      continue;
    }

    // Lazily create SpriteText only when this node's label actually becomes visible
    const sprite = entry.sprite ?? ensureNodeSprite(entry, node.name);

    if (!sprite.visible) {
      sprite.visible = true;
      needsNextFrame = true;
    }

    if (Math.abs(sprite.material.opacity - targetOpacity) > 0.02) {
      sprite.material.opacity = targetOpacity;
      needsNextFrame = true;
    }

    // Scale sprite on GPU without recreating canvas
    const scaleFactor = tgtHeight / 3.5;
    const desiredScaleX = entry.spriteBaseScaleX * scaleFactor;
    const desiredScaleY = entry.spriteBaseScaleY * scaleFactor;
    if (Math.abs(sprite.scale.x - desiredScaleX) > 0.01) {
      sprite.scale.set(desiredScaleX, desiredScaleY, 1);
      needsNextFrame = true;
    }

    if (entry.spriteCurrentY === undefined) entry.spriteCurrentY = targetY;
    const diff = targetY - entry.spriteCurrentY;
    if (Math.abs(diff) > 0.01) {
      entry.spriteCurrentY += diff * 0.15;
      needsNextFrame = true;
    }

    sprite.position.copy(SPRITE_CAM_UP).multiplyScalar(entry.spriteCurrentY);
  }

  return needsNextFrame;
}

/**
 * Projects the hovered 3D node to viewport coordinates and positions the anchored tooltip
 * directly via DOM refs (zero React re-renders per frame).
 */
export function updateTooltipPosition(
  camera: THREE.Camera,
  state: GraphFrameState,
  motion: CameraMotionState,
  registry: NodeRegistry,
  tooltipEl: HTMLDivElement | null,
  arrowEl: HTMLDivElement | null,
  lastTip: TooltipRenderState
): void {
  if (!tooltipEl || !arrowEl) return;

  const activeHoverId = state.hoveredNodeId;
  const hasSelection = Boolean(state.selectedNodeId || state.selectedLink);
  const isHoverSelectable = Boolean(
    activeHoverId &&
      (!hasSelection ||
        state.selectedNodeId === activeHoverId ||
        state.highlightNodes.has(activeHoverId))
  );
  const hoveredEntry =
    isHoverSelectable && activeHoverId ? registry.byId.get(activeHoverId) : undefined;

  if (
    !motion.finePointer ||
    motion.isIdleOrbiting ||
    !hoveredEntry ||
    hoveredEntry.group.parent === null
  ) {
    if (lastTip.visible) {
      tooltipEl.style.opacity = '0';
      lastTip.visible = false;
    }
    return;
  }

  const canvasWidth = state.dimensions.width;
  const canvasHeight = state.dimensions.height;
  const tooltipWidth = tooltipEl.offsetWidth;
  const tooltipHeight = tooltipEl.offsetHeight;

  hoveredEntry.group.getWorldPosition(TOOLTIP_WORLD_CENTER);
  TOOLTIP_NDC.copy(TOOLTIP_WORLD_CENTER).project(camera);

  const inClipDepth = TOOLTIP_NDC.z >= -1 && TOOLTIP_NDC.z <= 1;
  const screenX = (TOOLTIP_NDC.x * 0.5 + 0.5) * canvasWidth;
  const centerScreenY = (-TOOLTIP_NDC.y * 0.5 + 0.5) * canvasHeight;

  TOOLTIP_CAM_UP.setFromMatrixColumn(camera.matrixWorld, 1).normalize();
  NEG_CAM_UP.copy(TOOLTIP_CAM_UP).negate();
  const bottomRadius = getNodeDirectionalExtent(
    hoveredEntry.mesh,
    hoveredEntry.nodeShape,
    NEG_CAM_UP
  );

  TOOLTIP_EDGE_POS.copy(TOOLTIP_WORLD_CENTER)
    .addScaledVector(TOOLTIP_CAM_UP, -bottomRadius)
    .project(camera);
  const bottomY = Math.max(centerScreenY, (-TOOLTIP_EDGE_POS.y * 0.5 + 0.5) * canvasHeight);
  const visualRadiusPx = bottomY - centerScreenY;

  const isOffScreen =
    !inClipDepth ||
    tooltipWidth === 0 ||
    screenX < -visualRadiusPx ||
    screenX > canvasWidth + visualRadiusPx ||
    centerScreenY < -visualRadiusPx ||
    centerScreenY > canvasHeight + visualRadiusPx;

  if (isOffScreen) {
    if (lastTip.visible) {
      tooltipEl.style.opacity = '0';
      lastTip.visible = false;
    }
    return;
  }

  const belowTopY = bottomY + TOOLTIP_GAP_PX + TOOLTIP_CARET_HEIGHT_PX;
  const fitsBelow = belowTopY + tooltipHeight + TOOLTIP_MARGIN_PX <= canvasHeight;

  let flipped = false;
  let bubbleTopY = belowTopY;

  if (!fitsBelow) {
    const topRadius = getNodeDirectionalExtent(
      hoveredEntry.mesh,
      hoveredEntry.nodeShape,
      TOOLTIP_CAM_UP
    );
    TOOLTIP_EDGE_POS.copy(TOOLTIP_WORLD_CENTER)
      .addScaledVector(TOOLTIP_CAM_UP, topRadius)
      .project(camera);
    const topY = Math.min(centerScreenY, (-TOOLTIP_EDGE_POS.y * 0.5 + 0.5) * canvasHeight);
    const aboveTopY = topY - TOOLTIP_GAP_PX - TOOLTIP_CARET_HEIGHT_PX - tooltipHeight;

    if (aboveTopY >= TOOLTIP_MARGIN_PX || canvasHeight - (belowTopY + tooltipHeight) < aboveTopY) {
      flipped = true;
      bubbleTopY = Math.max(TOOLTIP_MARGIN_PX, aboveTopY);
    } else {
      bubbleTopY = Math.max(
        TOOLTIP_MARGIN_PX,
        Math.min(canvasHeight - TOOLTIP_MARGIN_PX - tooltipHeight, belowTopY)
      );
    }
  }

  const halfW = tooltipWidth / 2;
  const minCenterX = Math.min(canvasWidth / 2, TOOLTIP_MARGIN_PX + halfW);
  const maxCenterX = Math.max(canvasWidth / 2, canvasWidth - TOOLTIP_MARGIN_PX - halfW);
  const bubbleCenterX = Math.max(minCenterX, Math.min(maxCenterX, screenX));
  const bubbleLeftX = bubbleCenterX - halfW;

  const minCaretX = Math.min(halfW, 12);
  const maxCaretX = Math.max(halfW, tooltipWidth - 12);
  const caretOffsetX = Math.max(minCaretX, Math.min(maxCaretX, screenX - bubbleLeftX));

  if (
    !lastTip.visible ||
    lastTip.flipped !== flipped ||
    Math.abs(lastTip.x - bubbleLeftX) > 0.25 ||
    Math.abs(lastTip.y - bubbleTopY) > 0.25 ||
    Math.abs(lastTip.arrowX - caretOffsetX) > 0.25
  ) {
    tooltipEl.style.transform = `translate3d(${bubbleLeftX}px, ${bubbleTopY}px, 0)`;
    tooltipEl.style.opacity = '1';
    arrowEl.style.left = `${caretOffsetX}px`;

    if (flipped) {
      arrowEl.style.top = '';
      arrowEl.style.bottom = '-5.5px';
      arrowEl.style.borderTopWidth = '0px';
      arrowEl.style.borderLeftWidth = '0px';
      arrowEl.style.borderBottomWidth = '1px';
      arrowEl.style.borderRightWidth = '1px';
    } else {
      arrowEl.style.bottom = '';
      arrowEl.style.top = '-5.5px';
      arrowEl.style.borderBottomWidth = '0px';
      arrowEl.style.borderRightWidth = '0px';
      arrowEl.style.borderTopWidth = '1px';
      arrowEl.style.borderLeftWidth = '1px';
    }

    lastTip.visible = true;
    lastTip.flipped = flipped;
    lastTip.x = bubbleLeftX;
    lastTip.y = bubbleTopY;
    lastTip.arrowX = caretOffsetX;
  }
}
