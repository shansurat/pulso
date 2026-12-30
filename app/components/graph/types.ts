import type * as THREE from 'three';
import type SpriteText from 'three-spritetext';
import type { GraphLink, GraphNode, NodeStats } from '../../types/graph';

export type NodeShape = 'duo' | 'trio' | 'pentamer' | 'octahedron';

export interface TrackballControlsLike {
  target: THREE.Vector3;
  staticMoving?: boolean;
  dynamicDampingFactor?: number;
  enableDamping?: boolean;
  dampingFactor?: number;
  rotateSpeed?: number;
  zoomSpeed?: number;
  panSpeed?: number;
  addEventListener: (type: string, listener: () => void) => void;
  removeEventListener: (type: string, listener: () => void) => void;
}

export interface ForceGraphInstance {
  camera?: () => (THREE.Camera & { fov?: number; aspect?: number }) | undefined;
  controls?: () => TrackballControlsLike | undefined;
  scene?: () => THREE.Scene | undefined;
  renderer?: () => THREE.WebGLRenderer | undefined;
  cameraPosition?: (
    pos: { x: number; y: number; z: number },
    lookAt?: { x: number; y: number; z: number },
    ms?: number
  ) => void;
  zoomToFit?: (ms?: number, padding?: number) => void;
}

export interface ThreeLinkObject extends GraphLink {
  __lineObj?: THREE.Object3D & {
    __data?: GraphLink;
    userData: Record<string, unknown>;
  };
}

export interface NodeSceneEntry {
  id: string;
  group: THREE.Group;
  mesh: THREE.Mesh;
  sprite: SpriteText | null;
  node: GraphNode;
  nodeShape: NodeShape | undefined;
  isAnchor: boolean;
  currentColor: string;
  lastAxisX: number;
  lastAxisY: number;
  lastAxisZ: number;
  spriteBaseScaleX: number;
  spriteBaseScaleY: number;
  spriteCurrentY: number | undefined;
  originalGroupRaycast: THREE.Object3D['raycast'];
  originalMeshRaycast: THREE.Object3D['raycast'];
  originalSpriteRaycast: THREE.Object3D['raycast'] | null;
}

export interface NodeRegistry {
  entries: NodeSceneEntry[];
  byId: Map<string, NodeSceneEntry>;
}

export interface CameraEntranceGlide {
  active: boolean;
  startTime: number;
  durationMs: number;
  lookAt: { x: number; y: number; z: number };
  endDir: { x: number; y: number; z: number };
  startDistance: number;
  endDistance: number;
  startYawOffset: number;
  startPitchOffset: number;
}

export interface CameraMotionState {
  isDragging: boolean;
  isIdleOrbiting: boolean;
  finePointer: boolean;
  reducedMotion: boolean;
  lastInteractionAt: number;
  lastOrbitFrameAt: number;
  /** Smooth 0..1 velocity ramp for ambient idle orbit so drift eases in softly. */
  orbitRamp: number;
  /** Active curved spherical entrance glide on first load (aborts on any user input). */
  entranceGlide: CameraEntranceGlide | null;
  lastPointerClient: { x: number; y: number } | null;
  pointerNorm: { x: number; y: number };
  parallaxAnchor: { nx: number; ny: number };
  parallaxCurrent: { yaw: number; pitch: number };
}

export interface TooltipRenderState {
  visible: boolean;
  x: number;
  y: number;
  arrowX: number;
  flipped: boolean;
}

export interface GraphFrameState {
  selectedNodeId: string | null;
  selectedLink: GraphLink | null;
  hoveredNodeId: string | null;
  hoveredLink: GraphLink | null;
  highlightNodes: Set<string>;
  highlightLinks: Set<GraphLink>;
  showLabels: boolean;
  showNeighborLabels: boolean;
  showLeagueLabels: boolean;
  sizeBasis: 'battles' | 'views';
  colorMode: 'league' | 'group' | 'winRate' | 'views' | 'battles';
  linkColorMode: 'relation' | 'battle_type' | 'format' | 'league';
  linkThickness: number;
  adaptiveLinkThickness: boolean;
  linkDegreeScaleMap: Map<GraphLink, number>;
  linkOpacityScaleMap: Map<GraphLink, number>;
  linkOpacity: number;
  cameraSensitivity: number;
  cursorParallax: boolean;
  ambientDrift: boolean;
  nodeStats: Record<string, NodeStats>;
  displayData: { nodes: GraphNode[]; links: GraphLink[] };
  nodeById: Map<string, GraphNode>;
  dimensions: { width: number; height: number };
  isCameraLocked: boolean;
  showBackgroundLinks: boolean;
}
