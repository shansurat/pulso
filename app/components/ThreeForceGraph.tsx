import React, { useRef, useEffect, useCallback, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import * as THREE from 'three';
import SpriteText from 'three-spritetext';
import {
  MATCH_FORMAT_LABELS,
  formatSeparators,
  formatViews,
  renderStyledName,
} from '../utils/helpers';
import { getLeagueColor, hexToRgba } from '../utils/leagues';
import { getTeamNodeColor } from '../utils/graphPalette';
import {
  DUO_HALF_SEPARATION,
  DUO_LOBE_RADIUS,
  PENTAMER_LOBE_CENTERS,
  PENTAMER_LOBE_RADIUS,
  TRIO_LOBE_CENTERS,
  TRIO_LOBE_RADIUS,
  getDuoMoleculeGeometry,
  getPentamerMoleculeGeometry,
  getSharedDodecahedronGeometry,
  getSharedOctahedronGeometry,
  getSharedSphereGeometry,
  getTrioMoleculeGeometry,
} from '../utils/geometries';
import {
  INITIAL_CLUSTER_CAMERA_DIR,
  computeClusterCameraTarget,
} from '../utils/clusterFraming';
import { GraphNode, GraphLink } from '../types/graph';

const ForceGraph3D = dynamic(() => import('react-force-graph-3d'), {
  ssr: false,
  loading: () => <div className="absolute inset-0 bg-black" />,
});

const BATTLE_NODE_COLOR = '#eab308';
const BATTLE_NODE_EMISSIVE = '#713f12';
const BATTLE_NODE_EMISSIVE_INTENSITY = 0.35;
const BATTLE_SCALE_3WAY = 4.5;
const BATTLE_SCALE_RUMBLE = 5.2;
const BATTLE_VIEWS_SCALE_MIN = 4.0;
const BATTLE_VIEWS_SCALE_SPAN = 3.5;
const BATTLE_VIEWS_SCALE_MAX = 7.5;
const BATTLE_VIEWS_REF = 6_000_000;

const NOOP_RAYCAST = () => {};

const UNIT_X = new THREE.Vector3(1, 0, 0);
const DUO_FALLBACK_AXIS = new THREE.Vector3(0.85, 0.40, 0.34).normalize();
const DUO_DIR = new THREE.Vector3();
const DUO_WORLD_AXIS = new THREE.Vector3();
const TRIO_FALLBACK_QUAT = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.35, 0.45, 0.2));
const TRIO_TARGET_QUAT = new THREE.Quaternion();
const TRIO_BASIS = new THREE.Matrix4();
const TRIO_CENTROID = new THREE.Vector3();
const TRIO_U = new THREE.Vector3();
const TRIO_V = new THREE.Vector3();
const TRIO_W = new THREE.Vector3();
const TRIO_AB = new THREE.Vector3();
const TRIO_AC = new THREE.Vector3();
const INV_QUAT = new THREE.Quaternion();
const LOCAL_DIR = new THREE.Vector3();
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
const PARALLAX_BASE_MAX_ANGLE = 0.14; // ~±8.0° across viewport (pronounced 3D depth parallax)
const IDLE_ORBIT_DELAY_MS = 1200;
const IDLE_ORBIT_RAD_PER_SEC = 0.12; // ~6.9°/s gentle continuous orbit

const ADAPTIVE_DEGREE_PIVOT = 10;
const ADAPTIVE_DEGREE_EXPONENT = 0.42;
const ADAPTIVE_THICKNESS_MIN = 0.42;
const ADAPTIVE_THICKNESS_MAX = 1.75;

const TOOLTIP_WORLD_CENTER = new THREE.Vector3();
const TOOLTIP_CAM_UP = new THREE.Vector3();
const TOOLTIP_EDGE_POS = new THREE.Vector3();
const TOOLTIP_NDC = new THREE.Vector3();
const TOOLTIP_GAP_PX = 8;
const TOOLTIP_CARET_HEIGHT_PX = 7;
const TOOLTIP_MARGIN_PX = 12;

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

function computeNodeTargetScale(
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

function getNodeDirectionalExtent(
  mesh: THREE.Mesh,
  worldDir: THREE.Vector3,
  scaleOverride?: number
): number {
  const scale = scaleOverride ?? (mesh.scale.x || 1);
  const shape = mesh.userData.nodeShape as 'duo' | 'trio' | 'pentamer' | 'octahedron' | undefined;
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

interface ThreeLinkObject {
  __lineObj?: THREE.Object3D & {
    __data?: GraphLink;
    userData: Record<string, unknown>;
  };
}

const interpolateHex = (hex1: string, hex2: string, t: number) => {
  const r1 = parseInt(hex1.slice(1, 3), 16), g1 = parseInt(hex1.slice(3, 5), 16), b1 = parseInt(hex1.slice(5, 7), 16);
  const r2 = parseInt(hex2.slice(1, 3), 16), g2 = parseInt(hex2.slice(3, 5), 16), b2 = parseInt(hex2.slice(5, 7), 16);
  const r = Math.round(r1 + (r2 - r1) * t);
  const g = Math.round(g1 + (g2 - g1) * t);
  const b = Math.round(b1 + (b2 - b1) * t);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
};

const getViewsColor = (views: number) => {
  // Use a power curve to spread out the colors better since views are heavily right-skewed
  const t = Math.min(1, Math.pow(views / 150000000, 0.4));
  if (t < 0.5) {
    return interpolateHex('#38bdf8', '#eab308', t * 2);
  } else {
    return interpolateHex('#eab308', '#f43f5e', (t - 0.5) * 2);
  }
};

const getBattlesColor = (battles: number) => {
  // Map 0 to 40 battles smoothly using the same power curve
  const t = Math.min(1, Math.pow(battles / 40, 0.6));
  if (t < 0.5) {
    return interpolateHex('#38bdf8', '#eab308', t * 2);
  } else {
    return interpolateHex('#eab308', '#f43f5e', (t - 0.5) * 2);
  }
};

const getWinRateColor = (rate: number) => {
  let h, s, l;
  if (rate < 0.5) {
    const t = rate / 0.5; // 0 to 1
    h = t * 40;           // 0 to 40
    s = 75;
    l = 60 - t * 5;       // 60 to 55
  } else {
    const t = (rate - 0.5) / 0.5; // 0 to 1
    h = 40 + t * 105;             // 40 to 145
    s = 75 - t * 10;              // 75 to 65
    l = 55;
  }
  return `hsl(${Math.round(h)}, ${Math.round(s)}%, ${Math.round(l)}%)`;
};

interface ThreeForceGraphProps {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  fgRef: React.RefObject<any>;
  dimensions: { width: number; height: number };
  displayData: { nodes: GraphNode[]; links: GraphLink[] };
  selectedNodeId: string | null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  selectedLink: any | null;
  showLabels: boolean;
  showNeighborLabels: boolean;
  sizeBasis: 'battles' | 'views';
  colorMode: 'group' | 'winRate' | 'views' | 'battles';
  linkColorMode: 'relation' | 'battle_type' | 'format' | 'league';
  linkThickness: number;
  adaptiveLinkThickness: boolean;
  linkOpacity: number;
  cameraSensitivity: number;
  cursorParallax: boolean;
  ambientDrift: boolean;
  transitionUntilRef: React.RefObject<number>;
  onSceneReady?: () => void;
  onEngineSettled?: () => void;
  nodeStats: Record<string, { wins: number; losses: number; draws: number; total: number; winRate: number }>;
  highlightNodes: Set<string>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  highlightLinks: Set<any>;
  isCameraLocked: boolean;
  showBackgroundLinks: boolean;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  handleSearchSelect: (node: any) => void;
  setSelectedNodeId: (id: string | null) => void;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  setSelectedLink: (link: any | null) => void;
}

function ThreeForceGraphComponent({
  fgRef,
  dimensions,
  displayData,
  selectedNodeId,
  selectedLink,
  showLabels,
  showNeighborLabels,
  sizeBasis,
  colorMode,
  linkColorMode,
  linkThickness,
  adaptiveLinkThickness,
  linkOpacity,
  cameraSensitivity,
  cursorParallax,
  ambientDrift,
  transitionUntilRef,
  onSceneReady,
  onEngineSettled,
  nodeStats,
  highlightNodes,
  highlightLinks,
  isCameraLocked,
  showBackgroundLinks,
  handleSearchSelect,
  setSelectedNodeId,
  setSelectedLink,
}: ThreeForceGraphProps) {
  // Scope hover state to the current displayData instance so filter changes auto-reset without setState in useEffect
  const [hoveredNodeState, setHoveredNodeState] = useState<{
    data: typeof displayData;
    id: string;
  } | null>(null);
  const [hoveredLinkState, setHoveredLinkState] = useState<{
    data: typeof displayData;
    link: GraphLink;
  } | null>(null);

  const hoveredNodeId = hoveredNodeState?.data === displayData ? hoveredNodeState.id : null;
  const hoveredLink = hoveredLinkState?.data === displayData ? hoveredLinkState.link : null;

  const setHoveredNodeId = useCallback(
    (id: string | null) => {
      setHoveredNodeState((prev) => {
        if (id === null) return null;
        if (prev && prev.data === displayData && prev.id === id) return prev;
        return { data: displayData, id };
      });
    },
    [displayData]
  );

  const setHoveredLink = useCallback(
    (link: GraphLink | null) => {
      setHoveredLinkState((prev) => {
        if (link === null) return null;
        if (prev && prev.data === displayData && prev.link === link) return prev;
        return { data: displayData, link };
      });
    },
    [displayData]
  );

  // Pre-calculate top anchor nodes (legends/veterans) for Level of Detail (LOD) label rendering
  const topAnchorNodeIds = useMemo(() => {
    const emcees = displayData.nodes.filter(n => n.group === 'Emcee');
    emcees.sort((a, b) => (b.battleCount ?? 0) - (a.battleCount ?? 0));
    return new Set(emcees.slice(0, 30).map(n => n.id));
  }, [displayData.nodes]);

  // Derive active hovered node for the anchored single-line tooltip
  const hoveredNode = useMemo(() => {
    if (!hoveredNodeId) return null;
    return displayData.nodes.find((n) => n.id === hoveredNodeId) ?? null;
  }, [hoveredNodeId, displayData.nodes]);

  // Pre-compute inverse-degree thickness multipliers per visible link (O(E) once per filter change):
  // sparse outer nodes get thicker connectors (up to 1.75x) while dense veteran hubs thin out (down to 0.42x).
  const linkDegreeScaleMap = useMemo(() => {
    const degreeById = new Map<string, number>();
    for (let i = 0; i < displayData.links.length; i++) {
      const l = displayData.links[i];
      const sId = typeof l.source === 'object' ? l.source.id : l.source;
      const tId = typeof l.target === 'object' ? l.target.id : l.target;
      if (sId) degreeById.set(sId, (degreeById.get(sId) ?? 0) + 1);
      if (tId) degreeById.set(tId, (degreeById.get(tId) ?? 0) + 1);
    }

    const scaleByLink = new Map<GraphLink, number>();
    for (let i = 0; i < displayData.links.length; i++) {
      const l = displayData.links[i];
      const sId = typeof l.source === 'object' ? l.source.id : l.source;
      const tId = typeof l.target === 'object' ? l.target.id : l.target;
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
  }, [displayData.links]);

  // --- LIVE STATE REF ---
  const graphState = useRef({ selectedNodeId, selectedLink, highlightNodes, highlightLinks, showLabels, showNeighborLabels, sizeBasis, colorMode, linkColorMode, linkThickness, adaptiveLinkThickness, linkDegreeScaleMap, linkOpacity, cameraSensitivity, cursorParallax, ambientDrift, nodeStats, hoveredNodeId, hoveredLink, displayData, dimensions, isCameraLocked, showBackgroundLinks });
  useEffect(() => {
    graphState.current = { selectedNodeId, selectedLink, highlightNodes, highlightLinks, showLabels, showNeighborLabels, sizeBasis, colorMode, linkColorMode, linkThickness, adaptiveLinkThickness, linkDegreeScaleMap, linkOpacity, cameraSensitivity, cursorParallax, ambientDrift, nodeStats, hoveredNodeId, hoveredLink, displayData, dimensions, isCameraLocked, showBackgroundLinks };
  }, [selectedNodeId, selectedLink, highlightNodes, highlightLinks, showLabels, showNeighborLabels, sizeBasis, colorMode, linkColorMode, linkThickness, adaptiveLinkThickness, linkDegreeScaleMap, linkOpacity, cameraSensitivity, cursorParallax, ambientDrift, nodeStats, hoveredNodeId, hoveredLink, displayData, dimensions, isCameraLocked, showBackgroundLinks]);

  const onSceneReadyRef = useRef(onSceneReady);
  useEffect(() => {
    onSceneReadyRef.current = onSceneReady;
  }, [onSceneReady]);

  const onEngineSettledRef = useRef(onEngineSettled);
  useEffect(() => {
    onEngineSettledRef.current = onEngineSettled;
  }, [onEngineSettled]);

  const pendingReadyRafRef = useRef<number>(0);

  const cancelActiveCameraTransition = useCallback(() => {
    if (performance.now() >= (transitionUntilRef.current ?? 0)) return;
    transitionUntilRef.current = 0;
    const fg = fgRef.current;
    const camera = fg?.camera?.();
    const controls = fg?.controls?.();
    if (fg && camera?.position && controls?.target) {
      fg.cameraPosition(
        { x: camera.position.x, y: camera.position.y, z: camera.position.z },
        { x: controls.target.x, y: controls.target.y, z: controls.target.z },
        0
      );
    }
  }, [fgRef, transitionUntilRef]);

  const hoverSettersRef = useRef({ setHoveredNodeId, setHoveredLink });
  useEffect(() => {
    hoverSettersRef.current = { setHoveredNodeId, setHoveredLink };
  }, [setHoveredNodeId, setHoveredLink]);

  // Camera movement, parallax, and idle-orbit tracking refs
  const hasNotifiedReadyRef = useRef(false);
  const isDraggingRef = useRef(false);
  const isIdleOrbitingRef = useRef(false);
  const finePointerRef = useRef(false);
  const reducedMotionRef = useRef(false);
  const lastInteractionAtRef = useRef(0);
  const lastOrbitFrameAtRef = useRef(0);
  const lastPointerClientRef = useRef<{ x: number; y: number } | null>(null);
  const pointerNormRef = useRef({ x: 0, y: 0 });
  const parallaxAnchorRef = useRef({ nx: 0, ny: 0 });
  const parallaxCurrentRef = useRef({ yaw: 0, pitch: 0 });

  // Flat array of active node groups to avoid full scene traversal
  const nodeGroupsRef = useRef<THREE.Group[]>([]);

  // Refs for direct DOM positioning of the anchored node hover tooltip (no per-frame React renders)
  const tooltipRef = useRef<HTMLDivElement>(null);
  const tooltipArrowRef = useRef<HTMLDivElement>(null);
  const lastTooltipStateRef = useRef({
    visible: false,
    x: -9999,
    y: -9999,
    arrowX: -9999,
    flipped: false,
  });

  // Track camera state to detect motion and pause/resume animation frames
  const lastCameraState = useRef({
    position: new THREE.Vector3(),
    quaternion: new THREE.Quaternion(),
  });

  const isLoopRunning = useRef(false);

  const triggerUpdate = useCallback(() => {
    if (isLoopRunning.current) return;
    isLoopRunning.current = true;

    let frameId: number;

    const updateSpritePositions = () => {
      const camera = fgRef.current?.camera();
      const scene = fgRef.current?.scene();
      if (!camera || !scene) {
        isLoopRunning.current = false;
        return;
      }

      const state = graphState.current;
      const camPos = camera.position;
      const camQuat = camera.quaternion;

      let needsNextFrame = false;

      // Detect if camera moved (zoom, pan, rotate)
      const distSq = lastCameraState.current.position.distanceToSquared(camPos);
      const angle = lastCameraState.current.quaternion.angleTo(camQuat);
      const cameraChanged = distSq > 0.00001 || angle > 0.0001;

      if (cameraChanged) {
        lastCameraState.current.position.copy(camPos);
        lastCameraState.current.quaternion.copy(camQuat);
        needsNextFrame = true;
      }

      // Handle Camera Lock, Idle Auto-Orbit & Differential 3D Rotational Cursor Parallax
      const controls = fgRef.current?.controls?.();
      const now = performance.now();
      const isTransitioning = now < (transitionUntilRef.current ?? 0);
      const isHoveringTarget = Boolean(state.hoveredNodeId || state.hoveredLink);
      const isLocked = Boolean(state.isCameraLocked && state.selectedNodeId);

      if (controls) {
        // Keep orbit pivot locked onto the selected node once camera fly-in finishes
        if (isLocked && !isTransitioning) {
          const selectedObj = nodeGroupsRef.current.find(obj => obj.userData?.node?.id === state.selectedNodeId);
          if (selectedObj && selectedObj.parent) {
            selectedObj.getWorldPosition(LOCK_WORLD_POS);
            if (controls.target.distanceToSquared(LOCK_WORLD_POS) > 1e-4) {
              controls.target.lerp(LOCK_WORLD_POS, 0.15);
              camera.lookAt(controls.target);
              camera.updateMatrixWorld();
              needsNextFrame = true;
            }
          }
        }

        // NOTE: react-force-graph-3d defaults to Three.js TrackballControls (which has no built-in
        // `.autoRotate` property and does not lock `camera.up` to world Y). Drive both Idle Orbit
        // and 3D Cursor Parallax directly via camera-local quaternions so they work at any 360° angle.
        // Do NOT gate on `isHoveringTarget` so parked pointers (or nodes/links sweeping behind a
        // motionless cursor) never stall Idle Orbit. Also applies while a node is selected (orbiting
        // smoothly around the locked node).
        const shouldAutoRotate = Boolean(
          !reducedMotionRef.current &&
          state.ambientDrift &&
          !isDraggingRef.current &&
          !isTransitioning &&
          !state.selectedLink &&
          now - lastInteractionAtRef.current > IDLE_ORBIT_DELAY_MS
        );
        isIdleOrbitingRef.current = shouldAutoRotate;

        if (shouldAutoRotate) {
          if (state.hoveredNodeId) hoverSettersRef.current.setHoveredNodeId(null);
          if (state.hoveredLink) hoverSettersRef.current.setHoveredLink(null);

          const dt =
            lastOrbitFrameAtRef.current > 0
              ? Math.min(0.05, (now - lastOrbitFrameAtRef.current) / 1000)
              : 0.016;
          lastOrbitFrameAtRef.current = now;

          PARALLAX_OFFSET.copy(camPos).sub(controls.target);
          if (PARALLAX_OFFSET.lengthSq() > 1e-3) {
            ORBIT_AXIS.copy(camera.up).normalize();
            ORBIT_QUAT.setFromAxisAngle(ORBIT_AXIS, IDLE_ORBIT_RAD_PER_SEC * dt);
            PARALLAX_OFFSET.applyQuaternion(ORBIT_QUAT);
            camPos.copy(controls.target).add(PARALLAX_OFFSET);
            camera.lookAt(controls.target);
            camera.updateMatrixWorld();
          }
          needsNextFrame = true;
        } else {
          lastOrbitFrameAtRef.current = 0;
        }

        if (!reducedMotionRef.current && finePointerRef.current && state.cursorParallax) {
          const maxAngle =
            PARALLAX_BASE_MAX_ANGLE * Math.max(0.5, Math.min(2.0, state.cameraSensitivity));
          const cur = parallaxCurrentRef.current;
          const anchor = parallaxAnchorRef.current;
          const ptr = pointerNormRef.current;

          let targetYaw = cur.yaw;
          let targetPitch = cur.pitch;

          if (isTransitioning) {
            // Zero residual parallax across camera transitions / Fit View so parallax resumes symmetrically
            cur.yaw = 0;
            cur.pitch = 0;
            targetYaw = 0;
            targetPitch = 0;
            anchor.nx = ptr.x;
            anchor.ny = ptr.y;
          } else if (isDraggingRef.current || isHoveringTarget || isLocked) {
            // Freeze parallax while aiming/clicking/dragging & slide anchor so unfreezing never jumps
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
      }

      // Subgraph Foregrounding & Dynamic Thickness for Links
      let missingLinkMeshes = false;
      state.displayData.links.forEach((rawLink) => {
        const link = rawLink as GraphLink & ThreeLinkObject;
        const lineContainer = link.__lineObj;
        if (!lineContainer) {
          missingLinkMeshes = true;
          return;
        }

        const hasSelection = Boolean(state.selectedNodeId || state.selectedLink);
        const isHighlighted = hasSelection ? state.highlightLinks.has(link) : false;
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
          const isHoveredLink = state.hoveredLink === link;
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
            const baseOpacity = typeof mat.userData?.baseOpacity === 'number' ? mat.userData.baseOpacity : 0.2;
            const targetOpacity = hasSelection && !isHighlighted
              ? (state.showBackgroundLinks ? 0.06 * state.linkOpacity : 0.0)
              : isHighlighted
                ? Math.min(1, Math.max(baseOpacity, 0.35) * state.linkOpacity)
                : baseOpacity * state.linkOpacity;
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
      });

      if (missingLinkMeshes) {
        needsNextFrame = true;
      }

      // Build a map of fresh node references from displayData to avoid O(N^2) search
      const nodeMap = new Map<string, any>();
      state.displayData.nodes.forEach((n: any) => nodeMap.set(n.id, n));

      // Compute camera up-vector once per frame for SpriteText offsets and duo support heights
      SPRITE_CAM_UP.setFromMatrixColumn(camera.matrixWorld, 1).normalize();

      nodeGroupsRef.current.forEach((obj) => {
        if (obj.parent === null) return; // Skip unattached nodes, three-forcegraph will attach them shortly

        const sprite = obj.getObjectByName('node-label') as SpriteText | undefined;
        const mesh = obj.getObjectByName('node-mesh') as THREE.Mesh | undefined;
        const initialNode = obj.userData.node;

        if (!mesh || !initialNode) return;

        // Retrieve fresh node properties (e.g. updated battleCount)
        const node = nodeMap.get(initialNode.id) || initialNode;

        const isCenter = state.selectedNodeId === node.id;
        const isHighlighted = state.highlightNodes.has(node.id);

        // Handle Render Order for Subgraph Foregrounding
        let targetRenderOrder = 0;
        let targetDepthWrite = true;
        if (state.selectedNodeId || state.selectedLink) {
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
          if (sprite) sprite.renderOrder = 30; // Sprites always render on top
          needsNextFrame = true;
        }

        if (!obj.userData.originalRaycast) {
          obj.userData.originalRaycast = obj.raycast;
          mesh.userData.originalRaycast = mesh.raycast;
          if (sprite) sprite.userData.originalRaycast = sprite.raycast;
        }

        if (state.selectedNodeId || state.selectedLink) {
          if (!isCenter && !isHighlighted) {
            obj.raycast = NOOP_RAYCAST; // Disable all interaction
            mesh.raycast = NOOP_RAYCAST;
            if (sprite) sprite.raycast = NOOP_RAYCAST;
          } else {
            obj.raycast = obj.userData.originalRaycast;
            mesh.raycast = mesh.userData.originalRaycast;
            if (sprite) sprite.raycast = sprite.userData.originalRaycast;
          }
        } else {
          obj.raycast = obj.userData.originalRaycast;
          mesh.raycast = mesh.userData.originalRaycast;
          if (sprite) sprite.raycast = sprite.userData.originalRaycast;
        }

        if (mesh.material) {
          const activeMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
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
            if (state.selectedNodeId || state.selectedLink) {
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
        }

        if (sprite && sprite.material) {
          if (sprite.material.depthTest !== false) {
            sprite.material.depthTest = false;
            sprite.material.needsUpdate = true;
            needsNextFrame = true;
          }
        }

        // Scale node geometry
        const targetScale = computeNodeTargetScale(node, state.sizeBasis);



        const currentScale = mesh.scale.x;
        if (Math.abs(currentScale - targetScale) > 0.01) {
          const nextScale = currentScale + (targetScale - currentScale) * 0.15;
          mesh.scale.setScalar(nextScale);
          needsNextFrame = true;
        }

        // Node styling colors
        let targetColorStr = '#ffffff';
        if (state.selectedNodeId || state.selectedLink) {
          if (!isCenter && !isHighlighted) targetColorStr = '#333333';
          else if (node.group === 'Battle') targetColorStr = '#eab308';
          else if (node.group === 'Team') targetColorStr = getTeamNodeColor(node.memberIds?.length ?? 0);
          else if (state.colorMode === 'views') targetColorStr = getViewsColor(node.total_views ?? 0);
          else if (state.colorMode === 'battles') targetColorStr = getBattlesColor(node.battleCount ?? 0);
          else targetColorStr = state.colorMode === 'winRate' ? getWinRateColor(state.nodeStats[node.id]?.winRate ?? 0.5) : '#a3a3a3';
        } else {
          if (node.group === 'Battle') targetColorStr = '#eab308';
          else if (node.group === 'Team') targetColorStr = getTeamNodeColor(node.memberIds?.length ?? 0);
          else if (state.colorMode === 'views') targetColorStr = getViewsColor(node.total_views ?? 0);
          else if (state.colorMode === 'battles') targetColorStr = getBattlesColor(node.battleCount ?? 0);
          else targetColorStr = state.colorMode === 'winRate' ? getWinRateColor(state.nodeStats[node.id]?.winRate ?? 0.5) : '#a3a3a3';
        }

        // Update per-node Lambert material color (and Battle emissive floor when dimmed/active)
        if (mesh.userData.currentColor !== targetColorStr) {
          const lambertMat = mesh.material as THREE.MeshLambertMaterial;
          lambertMat.color.set(targetColorStr);
          if (node.group === 'Battle') {
            const isDimmed = targetColorStr === '#333333';
            lambertMat.emissive.set(isDimmed ? '#000000' : BATTLE_NODE_EMISSIVE);
            lambertMat.emissiveIntensity = isDimmed ? 0 : BATTLE_NODE_EMISSIVE_INTENSITY;
          }
          mesh.userData.currentColor = targetColorStr;
          needsNextFrame = true;
        }

        // Orient 2-member Team O2 molecules along the live 3D vector between their two member emcees
        if (mesh.userData.nodeShape === 'duo') {
          const memberIds: string[] | undefined = node.memberIds;
          const nodeA = memberIds && memberIds.length === 2 ? nodeMap.get(memberIds[0]) : undefined;
          const nodeB = memberIds && memberIds.length === 2 ? nodeMap.get(memberIds[1]) : undefined;

          if (
            nodeA && nodeB &&
            typeof nodeA.x === 'number' && typeof nodeA.y === 'number' && typeof nodeA.z === 'number' &&
            typeof nodeB.x === 'number' && typeof nodeB.y === 'number' && typeof nodeB.z === 'number'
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
            Math.abs((mesh.userData.lastAxisX ?? 1) - DUO_DIR.x) > 0.001 ||
            Math.abs((mesh.userData.lastAxisY ?? 0) - DUO_DIR.y) > 0.001 ||
            Math.abs((mesh.userData.lastAxisZ ?? 0) - DUO_DIR.z) > 0.001
          ) {
            mesh.quaternion.setFromUnitVectors(UNIT_X, DUO_DIR);
            mesh.userData.lastAxisX = DUO_DIR.x;
            mesh.userData.lastAxisY = DUO_DIR.y;
            mesh.userData.lastAxisZ = DUO_DIR.z;
            needsNextFrame = true;
          }
        } else if (mesh.userData.nodeShape === 'trio' || mesh.userData.nodeShape === 'pentamer') {
          // Orient 3-member trimer & 5-member pentamer onto the live 3D plane defined by their first three member emcees
          const memberIds: string[] | undefined = node.memberIds;
          const nodeA = memberIds && memberIds.length >= 3 ? nodeMap.get(memberIds[0]) : undefined;
          const nodeB = memberIds && memberIds.length >= 3 ? nodeMap.get(memberIds[1]) : undefined;
          const nodeC = memberIds && memberIds.length >= 3 ? nodeMap.get(memberIds[2]) : undefined;

          let aligned = false;
          if (
            nodeA && nodeB && nodeC &&
            typeof nodeA.x === 'number' && typeof nodeA.y === 'number' && typeof nodeA.z === 'number' &&
            typeof nodeB.x === 'number' && typeof nodeB.y === 'number' && typeof nodeB.z === 'number' &&
            typeof nodeC.x === 'number' && typeof nodeC.y === 'number' && typeof nodeC.z === 'number'
          ) {
            TRIO_CENTROID.set(
              (nodeA.x + nodeB.x + nodeC.x) / 3,
              (nodeA.y + nodeB.y + nodeC.y) / 3,
              (nodeA.z + nodeB.z + nodeC.z) / 3
            );
            TRIO_AB.set(nodeB.x - nodeA.x, nodeB.y - nodeA.y, nodeB.z - nodeA.z);
            TRIO_AC.set(nodeC.x - nodeA.x, nodeC.y - nodeA.y, nodeC.z - nodeA.z);
            TRIO_W.crossVectors(TRIO_AB, TRIO_AC);
            TRIO_U.set(nodeA.x - TRIO_CENTROID.x, nodeA.y - TRIO_CENTROID.y, nodeA.z - TRIO_CENTROID.z);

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

          if (Math.abs(mesh.quaternion.dot(TRIO_TARGET_QUAT)) < 0.999998) {
            mesh.quaternion.copy(TRIO_TARGET_QUAT);
            needsNextFrame = true;
          }
        }

        // Text labels visibility (Battle hubs intentionally omit ambient 3D SpriteText)
        if (!sprite) return;
        if (!state.showLabels) {
          if (sprite.visible) {
            sprite.visible = false;
            needsNextFrame = true;
          }
          return;
        }

        const distance = Math.max(10, camPos.distanceTo(obj.position));
        const nodeHeight = getNodeDirectionalExtent(mesh, SPRITE_CAM_UP, targetScale);
        let targetVisible = false;
        let tgtHeight = 5.5;
        let targetY = nodeHeight + 3.5;
        let targetOpacity = 0.7;

        if (state.selectedNodeId || state.selectedLink) {
          // Linear scale for consistent screen size at any distance
          const constantScreenScale = distance / 400;

          if (isCenter) {
            // Center node fades out very late
            let distanceOpacity = 1.0;
            if (distance > 1500) distanceOpacity = Math.max(0, 1.0 - (distance - 1500) / 500);

            targetVisible = distanceOpacity > 0;
            tgtHeight = 8.0 * constantScreenScale;
            targetY = nodeHeight + (4.5 * constantScreenScale);
            targetOpacity = distanceOpacity;
          } else if (isHighlighted) {
            if (!state.showNeighborLabels && state.hoveredNodeId !== node.id) {
              targetVisible = false;
            } else {
              // Highlighted opponents fade out much sooner to prevent clutter
              // Start fading at 200, fully invisible at 450
              let distanceOpacity = 1.0;
              if (distance > 200) {
                distanceOpacity = Math.max(0, 1.0 - (distance - 200) / 250);
              }

              targetVisible = distanceOpacity > 0;
              tgtHeight = 5.5 * constantScreenScale;
              targetY = nodeHeight + (3.5 * constantScreenScale);
              targetOpacity = state.hoveredNodeId === node.id ? 1.0 : (0.85 * distanceOpacity);
            }
          }
        } else {
          const distSq = camPos.distanceToSquared(obj.position);
          const isAnchor = obj.userData.isAnchor;
          const maxDistSq = isAnchor ? (950 * 950) : (400 * 400);

          if (distSq < maxDistSq || state.hoveredNodeId === node.id) {
            targetVisible = true;
            if (state.hoveredNodeId === node.id) {
              targetOpacity = 1.0;
            } else if (isAnchor) {
              const dist = Math.sqrt(distSq);
              targetOpacity = 0.5 * Math.max(0, Math.min(1, (950 - dist) / 250));
            } else {
              const dist = Math.sqrt(distSq);
              targetOpacity = 0.6 * Math.max(0, Math.min(1, (400 - dist) / 100));
            }
          }
        }

        if (sprite.visible !== targetVisible) {
          sprite.visible = targetVisible;
          needsNextFrame = true;
        }

        if (targetVisible) {
          if (Math.abs(sprite.material.opacity - targetOpacity) > 0.02) {
            sprite.material.opacity = targetOpacity;
            needsNextFrame = true;
          }

          // Scale sprite on GPU without recreating canvas
          const scaleFactor = tgtHeight / 3.5;
          const baseScaleX = sprite.userData.baseScaleX || sprite.scale.x;
          const baseScaleY = sprite.userData.baseScaleY || sprite.scale.y;
          if (!sprite.userData.baseScaleX) {
            sprite.userData.baseScaleX = baseScaleX;
            sprite.userData.baseScaleY = baseScaleY;
          }
          if (Math.abs(sprite.scale.x - (baseScaleX * scaleFactor)) > 0.01) {
            sprite.scale.set(baseScaleX * scaleFactor, baseScaleY * scaleFactor, 1);
            needsNextFrame = true;
          }

          // Interpolate position relative to viewport up-vector
          if (sprite.userData.currentY === undefined) sprite.userData.currentY = targetY;
          const diff = targetY - sprite.userData.currentY;
          if (Math.abs(diff) > 0.01) {
            sprite.userData.currentY += diff * 0.15;
            needsNextFrame = true;
          }

          sprite.position.copy(SPRITE_CAM_UP).multiplyScalar(sprite.userData.currentY);
        }
      });

      // Position anchored node hover tooltip directly beneath (or above near bottom edge) the hovered 3D node
      const tooltipEl = tooltipRef.current;
      const arrowEl = tooltipArrowRef.current;
      if (tooltipEl && arrowEl) {
        const lastTip = lastTooltipStateRef.current;
        const activeHoverId = state.hoveredNodeId;
        const isHoverSelectable = Boolean(
          activeHoverId && (
            !(state.selectedNodeId || state.selectedLink) ||
            state.selectedNodeId === activeHoverId ||
            state.highlightNodes.has(activeHoverId)
          )
        );
        const hoveredGroup = isHoverSelectable
          ? nodeGroupsRef.current.find((g) => g.userData?.node?.id === activeHoverId && g.parent !== null)
          : undefined;
        const hoveredMesh = hoveredGroup?.getObjectByName('node-mesh') as THREE.Mesh | undefined;
        const hoveredData = hoveredGroup?.userData?.node;

        if (!finePointerRef.current || isIdleOrbitingRef.current || !hoveredGroup || !hoveredMesh || !hoveredData) {
          if (lastTip.visible) {
            tooltipEl.style.opacity = '0';
            lastTip.visible = false;
          }
        } else {
          const canvasWidth = state.dimensions.width;
          const canvasHeight = state.dimensions.height;
          const tooltipWidth = tooltipEl.offsetWidth;
          const tooltipHeight = tooltipEl.offsetHeight;

          hoveredGroup.getWorldPosition(TOOLTIP_WORLD_CENTER);
          TOOLTIP_NDC.copy(TOOLTIP_WORLD_CENTER).project(camera);

          const inClipDepth = TOOLTIP_NDC.z >= -1 && TOOLTIP_NDC.z <= 1;
          const screenX = (TOOLTIP_NDC.x * 0.5 + 0.5) * canvasWidth;
          const centerScreenY = (-TOOLTIP_NDC.y * 0.5 + 0.5) * canvasHeight;

          TOOLTIP_CAM_UP.setFromMatrixColumn(camera.matrixWorld, 1).normalize();
          NEG_CAM_UP.copy(TOOLTIP_CAM_UP).negate();
          const bottomRadius = getNodeDirectionalExtent(hoveredMesh, NEG_CAM_UP);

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
          } else {
            const belowTopY = bottomY + TOOLTIP_GAP_PX + TOOLTIP_CARET_HEIGHT_PX;
            const fitsBelow = belowTopY + tooltipHeight + TOOLTIP_MARGIN_PX <= canvasHeight;

            let flipped = false;
            let bubbleTopY = belowTopY;

            if (!fitsBelow) {
              const topRadius = getNodeDirectionalExtent(hoveredMesh, TOOLTIP_CAM_UP);
              TOOLTIP_EDGE_POS.copy(TOOLTIP_WORLD_CENTER)
                .addScaledVector(TOOLTIP_CAM_UP, topRadius)
                .project(camera);
              const topY = Math.min(centerScreenY, (-TOOLTIP_EDGE_POS.y * 0.5 + 0.5) * canvasHeight);
              const aboveTopY = topY - TOOLTIP_GAP_PX - TOOLTIP_CARET_HEIGHT_PX - tooltipHeight;

              if (aboveTopY >= TOOLTIP_MARGIN_PX || (canvasHeight - (belowTopY + tooltipHeight) < aboveTopY)) {
                flipped = true;
                bubbleTopY = Math.max(TOOLTIP_MARGIN_PX, aboveTopY);
              } else {
                bubbleTopY = Math.max(TOOLTIP_MARGIN_PX, Math.min(canvasHeight - TOOLTIP_MARGIN_PX - tooltipHeight, belowTopY));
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
        }
      }

      if (needsNextFrame) {
        frameId = requestAnimationFrame(updateSpritePositions);
      } else {
        isLoopRunning.current = false;
      }
    };

    frameId = requestAnimationFrame(updateSpritePositions);
  }, [fgRef, transitionUntilRef]);

  // Detect pointer capabilities & track viewport cursor movement for 3D parallax and idle-orbit pause
  useEffect(() => {
    if (typeof window === 'undefined') return;
    finePointerRef.current = window.matchMedia('(pointer: fine)').matches;
    reducedMotionRef.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    lastInteractionAtRef.current = performance.now();

    const handlePointerMove = (ev: PointerEvent) => {
      const prev = lastPointerClientRef.current;
      if (prev) {
        const dx = ev.clientX - prev.x;
        const dy = ev.clientY - prev.y;
        // Ignore synthetic 0-1px pointermove events triggered by DOM/tooltip changes
        if (dx * dx + dy * dy < 4) return;
      }
      lastPointerClientRef.current = { x: ev.clientX, y: ev.clientY };
      lastInteractionAtRef.current = performance.now();
      isIdleOrbitingRef.current = false;
      const w = window.innerWidth || 1;
      const h = window.innerHeight || 1;
      pointerNormRef.current.x = (ev.clientX / w) * 2 - 1;
      pointerNormRef.current.y = (ev.clientY / h) * 2 - 1;
      if (graphState.current.cursorParallax || graphState.current.ambientDrift) {
        triggerUpdate();
      }
    };

    const handleWheel = () => {
      cancelActiveCameraTransition();
      lastInteractionAtRef.current = performance.now();
      isIdleOrbitingRef.current = false;
      lastOrbitFrameAtRef.current = 0;
    };

    const handlePointerDown = () => {
      lastInteractionAtRef.current = performance.now();
      isIdleOrbitingRef.current = false;
      lastOrbitFrameAtRef.current = 0;
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerdown', handlePointerDown, { passive: true });
    window.addEventListener('wheel', handleWheel, { passive: true });
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('wheel', handleWheel);
    };
  }, [triggerUpdate, cancelActiveCameraTransition]);

  // Periodically check idle threshold when Idle Orbit is enabled so rotation engages after stillness
  useEffect(() => {
    if (!ambientDrift) {
      lastOrbitFrameAtRef.current = 0;
      return;
    }
    const idleInterval = window.setInterval(() => {
      if (performance.now() - lastInteractionAtRef.current >= IDLE_ORBIT_DELAY_MS) {
        triggerUpdate();
      }
    }, 350);
    return () => window.clearInterval(idleInterval);
  }, [ambientDrift, triggerUpdate]);

  // Hook up TrackballControls / OrbitControls damping, sensitivity, drag state & change listener
  useEffect(() => {
    let timer: any;
    let controls: any;

    const handleStart = () => {
      cancelActiveCameraTransition();
      isDraggingRef.current = true;
      isIdleOrbitingRef.current = false;
      lastInteractionAtRef.current = performance.now();
      lastOrbitFrameAtRef.current = 0;
    };

    const handleEnd = () => {
      isDraggingRef.current = false;
      isIdleOrbitingRef.current = false;
      lastInteractionAtRef.current = performance.now();
      lastOrbitFrameAtRef.current = 0;
      parallaxAnchorRef.current.nx = pointerNormRef.current.x;
      parallaxAnchorRef.current.ny = pointerNormRef.current.y;
      parallaxCurrentRef.current.yaw = 0;
      parallaxCurrentRef.current.pitch = 0;
    };

    const setupControlsListener = () => {
      if (fgRef.current && fgRef.current.controls) {
        controls = fgRef.current.controls();
        if (controls) {
          // TrackballControls damping properties (+ OrbitControls fallback)
          controls.staticMoving = false;
          controls.dynamicDampingFactor = 0.11;
          controls.enableDamping = true;
          controls.dampingFactor = 0.075;

          const sens = graphState.current.cameraSensitivity;
          const isFine = finePointerRef.current;
          controls.rotateSpeed = (isFine ? 1.0 : 0.85) * sens;
          controls.zoomSpeed = (isFine ? 1.2 : 1.0) * sens;
          controls.panSpeed = 0.3 * sens;

          // Cap WebGL pixel ratio at 2x to prevent 3x OLED phones from burning 9x GPU fill-rate
          const renderer = fgRef.current.renderer?.();
          if (renderer && typeof renderer.setPixelRatio === 'function' && typeof window !== 'undefined') {
            renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
          }

          controls.addEventListener('change', triggerUpdate);
          controls.addEventListener('start', handleStart);
          controls.addEventListener('end', handleEnd);
          clearInterval(timer);
        }
      }
    };

    timer = setInterval(setupControlsListener, 100);

    return () => {
      clearInterval(timer);
      if (controls) {
        controls.removeEventListener('change', triggerUpdate);
        controls.removeEventListener('start', handleStart);
        controls.removeEventListener('end', handleEnd);
      }
    };
  }, [fgRef, triggerUpdate, cancelActiveCameraTransition]);

  // Dynamically sync TrackballControls speeds when Movement Sensitivity changes
  useEffect(() => {
    const controls = fgRef.current?.controls?.();
    if (controls) {
      const isFine = finePointerRef.current;
      controls.rotateSpeed = (isFine ? 1.0 : 0.85) * cameraSensitivity;
      controls.zoomSpeed = (isFine ? 1.2 : 1.0) * cameraSensitivity;
      controls.panSpeed = 0.3 * cameraSensitivity;
    }
    parallaxAnchorRef.current.nx = pointerNormRef.current.x;
    parallaxAnchorRef.current.ny = pointerNormRef.current.y;
    parallaxCurrentRef.current.yaw = 0;
    parallaxCurrentRef.current.pitch = 0;
    triggerUpdate();
  }, [cameraSensitivity, cursorParallax, fgRef, triggerUpdate]);

  // Wake up render loop when visual props or highlight state change,
  // including a short follow-up after Kapsule's 1ms debounced digest.
  useEffect(() => {
    triggerUpdate();
    const timer = window.setTimeout(triggerUpdate, 30);
    return () => window.clearTimeout(timer);
  }, [selectedNodeId, selectedLink, hoveredNodeId, hoveredLink, showLabels, showNeighborLabels, sizeBasis, colorMode, linkColorMode, linkThickness, adaptiveLinkThickness, linkDegreeScaleMap, linkOpacity, cameraSensitivity, cursorParallax, ambientDrift, highlightNodes, highlightLinks, dimensions, isCameraLocked, showBackgroundLinks, triggerUpdate]);

  // Reset local list of node groups and trigger frame request on new dataset
  useEffect(() => {
    nodeGroupsRef.current = [];
    triggerUpdate();
    const timer = window.setTimeout(triggerUpdate, 30);
    return () => window.clearTimeout(timer);
  }, [displayData, triggerUpdate]);

  // Synchronize initial coaxial vantage & subsequent filter reframing strictly with settled physics
  const handleEngineStop = useCallback(() => {
    triggerUpdate();

    if (!hasNotifiedReadyRef.current) {
      const fg = fgRef.current;
      const scene = fg?.scene?.();
      const camera = fg?.camera?.();
      scene?.updateMatrixWorld?.(true);

      const state = graphState.current;
      const w = state.dimensions.width || (typeof window !== 'undefined' ? window.innerWidth : 1024);
      const h = state.dimensions.height || (typeof window !== 'undefined' ? window.innerHeight : 768);
      const fovDeg = typeof camera?.fov === 'number' ? camera.fov : 60;
      const aspect =
        typeof camera?.aspect === 'number' && camera.aspect > 0 ? camera.aspect : w / Math.max(1, h);

      const target = computeClusterCameraTarget(state.displayData.nodes, state.displayData.links, {
        mode: 'core',
        aspect,
        fovDeg,
        isMobile: w < 768,
        preferredDir: INITIAL_CLUSTER_CAMERA_DIR,
      });

      if (fg && target) {
        if (!reducedMotionRef.current) {
          const approachDist = target.distance * 1.85;
          fg.cameraPosition(
            {
              x: target.lookAt.x + target.dir.x * approachDist,
              y: target.lookAt.y + target.dir.y * approachDist,
              z: target.lookAt.z + target.dir.z * approachDist,
            },
            target.lookAt,
            0
          );
        } else {
          fg.cameraPosition(target.position, target.lookAt, 0);
        }
      }

      if (pendingReadyRafRef.current) {
        window.cancelAnimationFrame(pendingReadyRafRef.current);
      }
      pendingReadyRafRef.current = window.requestAnimationFrame(() => {
        pendingReadyRafRef.current = 0;
        if (hasNotifiedReadyRef.current) return;
        hasNotifiedReadyRef.current = true;
        onSceneReadyRef.current?.();
      });
      return;
    }

    window.requestAnimationFrame(() => {
      onEngineSettledRef.current?.();
    });
  }, [fgRef, triggerUpdate]);

  // Safety fallback so ConstellationLoader can never hang (e.g., empty filtered graph)
  useEffect(() => {
    const fallbackTimer = window.setTimeout(() => {
      if (!hasNotifiedReadyRef.current) {
        hasNotifiedReadyRef.current = true;
        onSceneReadyRef.current?.();
      }
    }, 2000);
    return () => {
      window.clearTimeout(fallbackTimer);
      if (pendingReadyRafRef.current) {
        window.cancelAnimationFrame(pendingReadyRafRef.current);
        pendingReadyRafRef.current = 0;
      }
    };
  }, []);

  const handleNodeThreeObject = useCallback((node: any) => {
    const group = new THREE.Group();
    group.name = 'node-group';
    const isAnchor = topAnchorNodeIds.has(node.id);
    group.userData = { node, isAnchor };

    // Select material & geometry based on group (Battle hubs use faceted gold octahedron;
    // 2-member Teams use O2 duo, 3-member Teams use equilateral 3-sphere trimer, 5-member Teams
    // use 5-sphere trigonal bipyramid pentamer; every node gets its own MeshLambertMaterial so
    // selection dimming never leaks across instances)
    const memberCount = node.group === 'Team' ? (node.memberIds?.length ?? 0) : 0;
    const nodeShape: 'duo' | 'trio' | 'pentamer' | 'octahedron' | undefined =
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
    let material: THREE.Material;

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
    mesh.userData = {
      currentColor: color,
      nodeShape,
      lastAxisX: DUO_FALLBACK_AXIS.x,
      lastAxisY: DUO_FALLBACK_AXIS.y,
      lastAxisZ: DUO_FALLBACK_AXIS.z,
    };
    if (nodeShape === 'duo') {
      mesh.quaternion.setFromUnitVectors(UNIT_X, DUO_FALLBACK_AXIS);
    } else if (nodeShape === 'trio' || nodeShape === 'pentamer') {
      mesh.quaternion.copy(TRIO_FALLBACK_QUAT);
    }
    // Start scaled near zero so nodes organically bloom outward on initial mount via updateSpritePositions lerp
    mesh.scale.setScalar(0.01);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);

    // Avoid creating ambient 3D text sprites for Battle hubs (shown via hover tooltip & DetailOverlay)
    if (node.group !== 'Battle') {
      // Create text label
      const cleanLabel = node.name.replaceAll(' & ', ' / ');
      const sprite = new SpriteText(cleanLabel);
      sprite.name = 'node-label';
      sprite.fontFace = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
      sprite.textHeight = 3.5;
      sprite.color = '#ffffff';
      sprite.backgroundColor = 'rgba(0, 0, 0, 0)'; // Explicitly transparent
      sprite.material.depthWrite = false; // Fixes the WebGL depth clipping artifacts (black box background)
      sprite.renderOrder = 999; // Render labels on top of links and nodes
      sprite.visible = false; // Visibility and position handled dynamically by frame animation loop
      sprite.userData.baseScaleX = sprite.scale.x;
      sprite.userData.baseScaleY = sprite.scale.y;
      group.add(sprite);
    }

    // Register node group in flat array for fast loop updates
    nodeGroupsRef.current.push(group);

    return group;
  }, [topAnchorNodeIds]);

  const handleLinkLabel = useCallback((link: any) => {
    if (link.type === 'MEMBER_OF') {
      const sourceName = typeof link.source === 'object' ? link.source.name : link.source;
      const targetName = typeof link.target === 'object' ? link.target.name : link.target;
      return `
        <div style="
          background: rgba(13, 13, 13, 0.95);
          border: 1px solid #262626;
          padding: 8px 12px;
          color: #e5e5e5;
          font-family: ui-sans-serif, system-ui, sans-serif;
          font-size: 12px;
          border-radius: 0px;
        ">
          <div style="font-weight: 600; color: #ffffff;">
            ${formatSeparators(sourceName)} <span style="color: #737373; font-weight: 300; margin: 0 4px;">/</span> ${formatSeparators(targetName)}
          </div>
          <div style="font-size: 9px; margin-top: 4px; text-transform: uppercase; letter-spacing: 0.05em; color: #0ea5e9; font-weight: 700;">
            Member Of Team
          </div>
        </div>
      `;
    }

    const sourceName = typeof link.source === 'object' ? link.source.name : link.source;
    const targetName = typeof link.target === 'object' ? link.target.name : link.target;
    const battleName = link.battle_name || `${sourceName} vs ${targetName}`;
    const formattedName = formatSeparators(battleName);

    const details = [];
    if (Array.isArray(link.leagues) && link.leagues.length > 0) {
      details.push(link.leagues.join(' × '));
    }
    if (link.event_name) details.push(link.event_name);
    if (link.year) details.push(link.year);
    if (link.match_format) details.push(MATCH_FORMAT_LABELS[link.match_format] || link.match_format);

    const viewsText = link.view_count != null ? `${formatViews(link.view_count)} views` : '';
    const groupColor = link.type === 'BATTLED' ? '#a3a3a3' : '#b59210';

    return `
      <div style="
        background: rgba(13, 13, 13, 0.95);
        border: 1px solid #262626;
        padding: 8px 12px;
        color: #e5e5e5;
        font-family: ui-sans-serif, system-ui, sans-serif;
        font-size: 12px;
        border-radius: 0px;
      ">
        <div style="font-weight: 600; color: #ffffff;">${formattedName}</div>
        <div style="font-size: 9px; margin-top: 4px; text-transform: uppercase; letter-spacing: 0.05em; color: ${groupColor}; font-weight: 700;">
          ${link.type === 'DEFEATED' ? 'Battle (Defeat)' : link.type === 'BATTLED' ? 'Battle (Draw/Promo)' : 'Battle'}
        </div>
        ${details.length > 0 ? `<div style="font-size: 10px; color: #a3a3a3; margin-top: 2px;">${details.join(' • ')}</div>` : ''}
        ${viewsText ? `<div style="font-size: 10px; color: #737373; margin-top: 2px;">${viewsText}</div>` : ''}
      </div>
    `;
  }, []);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const handleLinkColor = useCallback((link: any) => {
    if (selectedNodeId || selectedLink) {
      if (highlightLinks.has(link)) {
        if (link.type === 'MEMBER_OF') return '#0ea5e9';
        if (link.type === 'WON') return '#4ade80';
        if (link.type === 'LOST') return '#f87171';
        if (link.type === 'DEFEATED') {
          const sourceId = typeof link.source === 'object' ? link.source.id : link.source;
          return sourceId === selectedNodeId ? '#4ade80' : '#f87171';
        }
        return '#FFFFFF';
      }
      return showBackgroundLinks ? 'rgba(255, 255, 255, 0.18)' : 'rgba(0,0,0,0)';
    }

    if (linkColorMode === 'battle_type') {
      if (link.match_type === 'tournament' || link.match_type === 'non_tournament_judged') return 'rgba(234, 179, 8, 0.6)';
      if (link.match_type === 'promo') return 'rgba(236, 72, 153, 0.6)';
      if (link.match_type === 'tryout') return 'rgba(59, 130, 246, 0.6)';
      return 'rgba(107, 114, 128, 0.4)';
    } else if (linkColorMode === 'format') {
      if (link.match_format === '2v2') return 'rgba(168, 85, 247, 0.6)';
      if (link.match_format === 'royal_rumble') return 'rgba(234, 179, 8, 0.6)';
      if (link.match_format === '3way') return 'rgba(236, 72, 153, 0.6)';
      if (link.match_format === '3v3' || link.match_format === '5v5') return 'rgba(59, 130, 246, 0.6)';
      if (link.match_format === 'handicap') return 'rgba(16, 185, 129, 0.6)';
      return 'rgba(107, 114, 128, 0.4)';
    } else if (linkColorMode === 'league') {
      if (link.type === 'MEMBER_OF') return 'rgba(14, 165, 233, 0.35)';
      const primaryLeague = Array.isArray(link.leagues) && link.leagues.length > 0 ? link.leagues[0] : null;
      return hexToRgba(getLeagueColor(primaryLeague), 0.65);
    } else {
      // relation (default)
      if (link.type === 'MEMBER_OF') return 'rgba(14, 165, 233, 0.3)';
      if (link.type === 'WON') return 'rgba(74, 222, 128, 0.6)';
      if (link.type === 'LOST') return 'rgba(248, 113, 113, 0.4)';
      if (link.match_type === 'tournament' || link.match_type === 'non_tournament_judged') return 'rgba(234, 179, 8, 0.4)';
      if (link.match_type === 'promo') return 'rgba(236, 72, 153, 0.4)';
      return '#6b7280';
    }
  }, [selectedNodeId, selectedLink, highlightLinks, showBackgroundLinks, linkColorMode]);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const handleLinkDirectionalParticles = useCallback((link: any) => {
    const isHovered = hoveredLink === link;
    if ((selectedNodeId || selectedLink) && highlightLinks.has(link)) return link.type === 'MEMBER_OF' ? 2 : 4;
    if (isHovered) return 4;
    return 0;
  }, [hoveredLink, selectedNodeId, selectedLink, highlightLinks]);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const handleLinkDirectionalParticleSpeed = useCallback((link: any) => {
    const isHovered = hoveredLink === link;
    if ((selectedNodeId || selectedLink) && highlightLinks.has(link)) {
      return link.type === 'MEMBER_OF' ? 0.005 : -0.003;
    }
    if (isHovered) return link.type === 'MEMBER_OF' ? 0.008 : -0.006;
    return 0;
  }, [hoveredLink, selectedNodeId, selectedLink, highlightLinks]);

  return (
    <>
      <ForceGraph3D
        ref={fgRef}
        width={dimensions.width}
        height={dimensions.height}
        graphData={displayData}
        backgroundColor="#000000"
        warmupTicks={25}
        cooldownTicks={1}
        cooldownTime={1500}
        onEngineTick={triggerUpdate}
        onEngineStop={handleEngineStop}

        nodeLabel={() => ''}
        linkLabel={(link: any) => {
          if (!finePointerRef.current || isIdleOrbitingRef.current) return '';
          if ((selectedNodeId || selectedLink) && !highlightLinks.has(link)) return '';
          return handleLinkLabel(link);
        }}

        onNodeClick={(node: any) => {
          isIdleOrbitingRef.current = false;
          lastInteractionAtRef.current = performance.now();
          if ((selectedNodeId || selectedLink) && !highlightNodes.has(node.id) && selectedNodeId !== node.id) {
            // Do nothing, entirely non-interactive
            return;
          }
          handleSearchSelect(node);
        }}
        onNodeHover={(node: any) => {
          if (!finePointerRef.current || isIdleOrbitingRef.current) {
            if (node) setHoveredNodeId(null);
            return;
          }
          if (node && (selectedNodeId || selectedLink) && !highlightNodes.has(node.id) && selectedNodeId !== node.id) {
            setHoveredNodeId(null);
            return;
          }
          setHoveredNodeId(node ? node.id : null);
        }}
        onLinkHover={(link: any) => {
          if (!finePointerRef.current || isIdleOrbitingRef.current) {
            if (link) setHoveredLink(null);
            return;
          }
          if (link && (selectedNodeId || selectedLink) && !highlightLinks.has(link)) {
            setHoveredLink(null);
            return;
          }
          setHoveredLink(link);
        }}
        onBackgroundClick={() => {
          setSelectedNodeId(null);
          setSelectedLink(null);
        }}
        onLinkClick={(link: any) => {
          isIdleOrbitingRef.current = false;
          lastInteractionAtRef.current = performance.now();
          if ((selectedNodeId || selectedLink) && !highlightLinks.has(link)) {
            // Do nothing, entirely non-interactive
            return;
          }
          setSelectedLink(link);
          setSelectedNodeId(null);
        }}

        nodeThreeObject={handleNodeThreeObject}

        linkColor={handleLinkColor}
        linkWidth={1.5}

        linkDirectionalArrowLength={0}
        linkDirectionalArrowRelPos={1}
        linkDirectionalParticles={handleLinkDirectionalParticles}
        linkDirectionalParticleSpeed={handleLinkDirectionalParticleSpeed}
      />

      {/* Anchored single-line node hover tooltip (positioned directly via refs in rAF loop) */}
      <div
        ref={tooltipRef}
        role="tooltip"
        aria-hidden={!hoveredNode}
        className="absolute top-0 left-0 z-58 pointer-events-none select-none opacity-0 will-change-transform"
        style={{
          transform: 'translate3d(-9999px, -9999px, 0)',
          filter: 'drop-shadow(0 6px 14px rgba(0, 0, 0, 0.85)) drop-shadow(0 1px 2px rgba(0, 0, 0, 0.7))',
        }}
      >
        <div className="relative bg-neutral-800 border border-neutral-700 rounded-none px-2.5 py-1.5 font-sans text-[12px] font-semibold leading-none tracking-[0.01em] text-white whitespace-nowrap max-w-[min(360px,calc(100vw-24px))]">
          <div className="relative z-10 truncate">
            {hoveredNode ? renderStyledName(hoveredNode.name, 'text-neutral-400') : null}
          </div>
          <div
            ref={tooltipArrowRef}
            aria-hidden="true"
            className="absolute w-2.5 h-2.5 bg-neutral-800 border-solid border-neutral-700"
            style={{
              left: '50%',
              top: '-5.5px',
              transform: 'translateX(-50%) rotate(45deg)',
              borderTopWidth: '1px',
              borderLeftWidth: '1px',
              borderBottomWidth: '0px',
              borderRightWidth: '0px',
            }}
          />
        </div>
      </div>
    </>
  );
}

export const ThreeForceGraph = React.memo(ThreeForceGraphComponent);
