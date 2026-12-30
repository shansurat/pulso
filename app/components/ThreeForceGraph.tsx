import React, { useRef, useEffect, useCallback, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import * as THREE from 'three';
import {
  INITIAL_CLUSTER_CAMERA_DIR,
  computeClusterCameraTarget,
} from '../utils/clusterFraming';
import { buildNodeMap } from '../utils/graph';
import type { GraphLink, GraphNode, NodeStats } from '../types/graph';
import {
  buildLinkDegreeScaleMap,
  buildLinkOpacityScaleMap,
  resolveLinkColor,
} from './graph/nodeStyling';
import {
  clearNodeRegistry,
  createNodeEntry,
  createNodeRegistry,
  registerNodeEntry,
} from './graph/nodeFactory';
import { formatLinkTooltipHtml } from './graph/linkTooltipHtml';
import {
  applyEntranceGlidePose,
  stepCameraMotion,
  syncLinksFrame,
  syncNodesAndSpritesFrame,
  updateTooltipPosition,
} from './graph/frameSync';
import {
  type ConstellationTransitionState,
  createConstellationTransitionState,
  initMorphTransition,
  initUnfurlTransition,
  stepConstellationTransition,
} from './graph/constellationMotion';
import {
  type LeagueLabelRegistry,
  clearLeagueLabels,
  createLeagueLabelRegistry,
  ensureLeagueLabelsBuilt,
  syncLeagueLabelsFrame,
} from './graph/leagueLabels';
import {
  createInitialCameraMotionState,
  useGraphCameraControls,
} from './graph/useGraphCameraControls';
import { HoverTooltip } from './graph/HoverTooltip';
import type {
  CameraMotionState,
  ForceGraphInstance,
  GraphFrameState,
  NodeRegistry,
  TooltipRenderState,
} from './graph/types';

const ForceGraph3D = dynamic(() => import('react-force-graph-3d'), {
  ssr: false,
  loading: () => <div className="absolute inset-0 bg-black" />,
});

const EMPTY_NODE_LABEL = () => '';

interface ThreeForceGraphProps {
  fgRef: React.RefObject<ForceGraphInstance | null>;
  dimensions: { width: number; height: number };
  displayData: { nodes: GraphNode[]; links: GraphLink[] };
  selectedNodeId: string | null;
  selectedLink: GraphLink | null;
  showLabels: boolean;
  showNeighborLabels: boolean;
  showLeagueLabels: boolean;
  sizeBasis: 'battles' | 'views';
  colorMode: 'league' | 'group' | 'winRate' | 'views' | 'battles';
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
  nodeStats: Record<string, NodeStats>;
  highlightNodes: Set<string>;
  highlightLinks: Set<GraphLink>;
  isCameraLocked: boolean;
  showBackgroundLinks: boolean;
  handleSearchSelect: (node: GraphNode) => void;
  setSelectedNodeId: (id: string | null) => void;
  setSelectedLink: (link: GraphLink | null) => void;
}

function ThreeForceGraphComponent({
  fgRef,
  dimensions,
  displayData,
  selectedNodeId,
  selectedLink,
  showLabels,
  showNeighborLabels,
  showLeagueLabels,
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

  // Memoize node lookup map once per displayData change (eliminates per-frame Map rebuilds)
  const nodeById = useMemo(() => buildNodeMap(displayData.nodes), [displayData.nodes]);

  // Pre-calculate top anchor nodes (legends/veterans) for Level of Detail (LOD) label rendering
  const topAnchorNodeIds = useMemo(() => {
    const emcees = displayData.nodes.filter((n) => n.group === 'Emcee');
    emcees.sort((a, b) => (b.battleCount ?? 0) - (a.battleCount ?? 0));
    return new Set(emcees.slice(0, 30).map((n) => n.id));
  }, [displayData.nodes]);

  // Derive active hovered node in O(1) for the anchored single-line tooltip
  const hoveredNode = useMemo(() => {
    if (!hoveredNodeId) return null;
    return nodeById.get(hoveredNodeId) ?? null;
  }, [hoveredNodeId, nodeById]);

  const linkDegreeScaleMap = useMemo(
    () => buildLinkDegreeScaleMap(displayData.links),
    [displayData.links]
  );

  const linkOpacityScaleMap = useMemo(
    () => buildLinkOpacityScaleMap(displayData.links, nodeById),
    [displayData.links, nodeById]
  );

  // Live state snapshot ref consumed by the 60fps rAF loop & stable ForceGraph3D handlers
  const graphStateRef = useRef<GraphFrameState>({
    selectedNodeId,
    selectedLink,
    hoveredNodeId,
    hoveredLink,
    highlightNodes,
    highlightLinks,
    showLabels,
    showNeighborLabels,
    showLeagueLabels,
    sizeBasis,
    colorMode,
    linkColorMode,
    linkThickness,
    adaptiveLinkThickness,
    linkDegreeScaleMap,
    linkOpacityScaleMap,
    linkOpacity,
    cameraSensitivity,
    cursorParallax,
    ambientDrift,
    nodeStats,
    displayData,
    nodeById,
    dimensions,
    isCameraLocked,
    showBackgroundLinks,
  });

  useEffect(() => {
    graphStateRef.current = {
      selectedNodeId,
      selectedLink,
      hoveredNodeId,
      hoveredLink,
      highlightNodes,
      highlightLinks,
      showLabels,
      showNeighborLabels,
      showLeagueLabels,
      sizeBasis,
      colorMode,
      linkColorMode,
      linkThickness,
      adaptiveLinkThickness,
      linkDegreeScaleMap,
      linkOpacityScaleMap,
      linkOpacity,
      cameraSensitivity,
      cursorParallax,
      ambientDrift,
      nodeStats,
      displayData,
      nodeById,
      dimensions,
      isCameraLocked,
      showBackgroundLinks,
    };
  }, [
    selectedNodeId,
    selectedLink,
    hoveredNodeId,
    hoveredLink,
    highlightNodes,
    highlightLinks,
    showLabels,
    showNeighborLabels,
    showLeagueLabels,
    sizeBasis,
    colorMode,
    linkColorMode,
    linkThickness,
    adaptiveLinkThickness,
    linkDegreeScaleMap,
    linkOpacityScaleMap,
    linkOpacity,
    cameraSensitivity,
    cursorParallax,
    ambientDrift,
    nodeStats,
    displayData,
    nodeById,
    dimensions,
    isCameraLocked,
    showBackgroundLinks,
  ]);

  const callbacksRef = useRef({
    onSceneReady,
    onEngineSettled,
    handleSearchSelect,
    setSelectedNodeId,
    setSelectedLink,
    setHoveredNodeId,
    setHoveredLink,
  });
  useEffect(() => {
    callbacksRef.current = {
      onSceneReady,
      onEngineSettled,
      handleSearchSelect,
      setSelectedNodeId,
      setSelectedLink,
      setHoveredNodeId,
      setHoveredLink,
    };
  }, [
    onSceneReady,
    onEngineSettled,
    handleSearchSelect,
    setSelectedNodeId,
    setSelectedLink,
    setHoveredNodeId,
    setHoveredLink,
  ]);

  const hasNotifiedReadyRef = useRef(false);
  const pendingReadyRafRef = useRef<number>(0);
  const pendingSettledRafRef = useRef<number>(0);
  const frameRafIdRef = useRef<number>(0);
  const isLoopRunningRef = useRef(false);

  const motionRef = useRef<CameraMotionState>(createInitialCameraMotionState());
  const nodeRegistryRef = useRef<NodeRegistry>(createNodeRegistry());
  const leagueLabelRegistryRef = useRef<LeagueLabelRegistry | null>(null);
  const transitionRef = useRef<ConstellationTransitionState>(
    createConstellationTransitionState()
  );

  const tooltipRef = useRef<HTMLDivElement>(null);
  const tooltipArrowRef = useRef<HTMLDivElement>(null);
  const lastTooltipStateRef = useRef<TooltipRenderState>({
    visible: false,
    x: -9999,
    y: -9999,
    arrowX: -9999,
    flipped: false,
  });

  const lastCameraStateRef = useRef({
    position: new THREE.Vector3(),
    quaternion: new THREE.Quaternion(),
  });

  const triggerUpdate = useCallback(() => {
    if (isLoopRunningRef.current) return;
    isLoopRunningRef.current = true;

    const clearHover = () => {
      const state = graphStateRef.current;
      if (state.hoveredNodeId) callbacksRef.current.setHoveredNodeId(null);
      if (state.hoveredLink) callbacksRef.current.setHoveredLink(null);
    };

    const runFrame = () => {
      frameRafIdRef.current = 0;
      const fg = fgRef.current;
      const camera = fg?.camera?.();
      const scene = fg?.scene?.();
      if (!camera || !scene) {
        isLoopRunningRef.current = false;
        return;
      }

      const state = graphStateRef.current;
      const motion = motionRef.current;
      const registry = nodeRegistryRef.current;
      const transition = transitionRef.current;
      const now = performance.now();
      const camPos = camera.position;
      const camQuat = camera.quaternion;

      let needsNextFrame = false;

      // Advance choreographed constellation unfurl or filter morph (< 1ms, zero GC)
      if (stepConstellationTransition(transition, state.displayData.links, registry, now)) {
        needsNextFrame = true;
      }

      // Detect camera motion (zoom, pan, rotate)
      const distSq = lastCameraStateRef.current.position.distanceToSquared(camPos);
      const angle = lastCameraStateRef.current.quaternion.angleTo(camQuat);
      if (distSq > 0.00001 || angle > 0.0001) {
        lastCameraStateRef.current.position.copy(camPos);
        lastCameraStateRef.current.quaternion.copy(camQuat);
        needsNextFrame = true;
      }

      const controls = fg?.controls?.();
      if (controls) {
        if (
          stepCameraMotion(
            camera,
            controls,
            state,
            motion,
            registry,
            transitionUntilRef.current ?? 0,
            now,
            clearHover
          )
        ) {
          needsNextFrame = true;
        }
      }

      if (syncLinksFrame(state, transition.linkRevealAlpha)) {
        needsNextFrame = true;
      }

      if (syncNodesAndSpritesFrame(camera, state, registry, transition)) {
        needsNextFrame = true;
      }

      if (!leagueLabelRegistryRef.current) {
        leagueLabelRegistryRef.current = createLeagueLabelRegistry();
      }
      ensureLeagueLabelsBuilt(scene, state.displayData.nodes, leagueLabelRegistryRef.current);
      if (syncLeagueLabelsFrame(camera, state, leagueLabelRegistryRef.current, transition)) {
        needsNextFrame = true;
      }

      updateTooltipPosition(
        camera,
        state,
        motion,
        registry,
        tooltipRef.current,
        tooltipArrowRef.current,
        lastTooltipStateRef.current
      );

      if (needsNextFrame) {
        frameRafIdRef.current = window.requestAnimationFrame(runFrame);
      } else {
        isLoopRunningRef.current = false;
      }
    };

    frameRafIdRef.current = window.requestAnimationFrame(runFrame);
  }, [fgRef, transitionUntilRef]);

  // Wire pointer listeners, idle orbit timer, and TrackballControls damping/sensitivity
  useGraphCameraControls({
    fgRef,
    transitionUntilRef,
    graphStateRef,
    motionRef,
    cameraSensitivity,
    cursorParallax,
    ambientDrift,
    triggerUpdate,
  });

  // Cancel all pending animation frames & clear registry references on unmount
  useEffect(() => {
    const registry = nodeRegistryRef.current;
    return () => {
      if (frameRafIdRef.current) {
        window.cancelAnimationFrame(frameRafIdRef.current);
        frameRafIdRef.current = 0;
      }
      if (pendingReadyRafRef.current) {
        window.cancelAnimationFrame(pendingReadyRafRef.current);
        pendingReadyRafRef.current = 0;
      }
      if (pendingSettledRafRef.current) {
        window.cancelAnimationFrame(pendingSettledRafRef.current);
        pendingSettledRafRef.current = 0;
      }
      isLoopRunningRef.current = false;
      clearNodeRegistry(registry);
      if (leagueLabelRegistryRef.current) {
        clearLeagueLabels(leagueLabelRegistryRef.current);
      }
    };
  }, []);

  // Wake up render loop when visual props or highlight state change,
  // including a short follow-up after Kapsule's 1ms debounced digest.
  useEffect(() => {
    triggerUpdate();
    const timer = window.setTimeout(triggerUpdate, 30);
    return () => window.clearTimeout(timer);
  }, [
    selectedNodeId,
    selectedLink,
    hoveredNodeId,
    hoveredLink,
    showLabels,
    showNeighborLabels,
    showLeagueLabels,
    sizeBasis,
    colorMode,
    linkColorMode,
    linkThickness,
    adaptiveLinkThickness,
    linkDegreeScaleMap,
    linkOpacityScaleMap,
    linkOpacity,
    cameraSensitivity,
    cursorParallax,
    ambientDrift,
    highlightNodes,
    highlightLinks,
    dimensions,
    isCameraLocked,
    showBackgroundLinks,
    triggerUpdate,
  ]);

  // Snapshot last rendered node positions before resetting registry on filter changes
  useEffect(() => {
    const prevEntries = nodeRegistryRef.current.entries;
    const lastRendered = transitionRef.current.lastRenderedById;
    for (let i = 0; i < prevEntries.length; i++) {
      const entry = prevEntries[i];
      const pos = entry.group.position;
      if (Number.isFinite(pos.x) && Number.isFinite(pos.y) && Number.isFinite(pos.z)) {
        lastRendered.set(entry.id, { x: pos.x, y: pos.y, z: pos.z });
      }
    }
    transitionRef.current.active = false;
    clearNodeRegistry(nodeRegistryRef.current);
    triggerUpdate();
    const timer = window.setTimeout(triggerUpdate, 30);
    return () => window.clearTimeout(timer);
  }, [displayData, triggerUpdate]);

  // Seed choreographed first-load unfurl + curved camera glide, or smooth filter morphs
  const handleEngineStop = useCallback(() => {
    const fg = fgRef.current;
    const scene = fg?.scene?.();
    const camera = fg?.camera?.();
    const controls = fg?.controls?.();
    const state = graphStateRef.current;
    const motion = motionRef.current;
    const registry = nodeRegistryRef.current;
    const transition = transitionRef.current;

    if (!hasNotifiedReadyRef.current) {
      const reducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      motion.reducedMotion = reducedMotion;

      // 1. Seed compressed radial-helical start pose while ConstellationLoader is still opaque
      initUnfurlTransition(
        transition,
        state.displayData.nodes,
        state.displayData.links,
        registry,
        reducedMotion
      );

      // 2. Compute final equilibrium camera vantage & set curved spherical entrance start pose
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

      if (target) {
        if (!reducedMotion) {
          const glide = {
            active: true,
            startTime: performance.now(),
            durationMs: 2150,
            lookAt: target.lookAt,
            endDir: target.dir,
            startDistance: target.distance * 1.45,
            endDistance: target.distance,
            startYawOffset: -0.28, // ~-16° gentle sweep matching the constellation uncoil
            startPitchOffset: 0.08, // ~+4.6° soft elevation settle
          };
          motion.entranceGlide = glide;
          if (camera && controls) {
            applyEntranceGlidePose(camera, controls, glide, 0);
          } else if (fg?.cameraPosition) {
            fg.cameraPosition(
              {
                x: target.lookAt.x + target.dir.x * glide.startDistance,
                y: target.lookAt.y + target.dir.y * glide.startDistance,
                z: target.lookAt.z + target.dir.z * glide.startDistance,
              },
              target.lookAt,
              0
            );
          }
        } else {
          motion.entranceGlide = null;
          fg?.cameraPosition?.(target.position, target.lookAt, 0);
        }
      }

      // Sync Frame 0 scales, link opacities & 3D league labels under the black veil so reveal has zero pop
      syncLinksFrame(state, transition.linkRevealAlpha);
      if (camera) {
        syncNodesAndSpritesFrame(camera, state, registry, transition);
      }
      if (scene && camera) {
        if (!leagueLabelRegistryRef.current) {
          leagueLabelRegistryRef.current = createLeagueLabelRegistry();
        }
        ensureLeagueLabelsBuilt(scene, state.displayData.nodes, leagueLabelRegistryRef.current);
        syncLeagueLabelsFrame(camera, state, leagueLabelRegistryRef.current, transition);
      }
      scene?.updateMatrixWorld?.(true);

      if (pendingReadyRafRef.current) {
        window.cancelAnimationFrame(pendingReadyRafRef.current);
      }
      pendingReadyRafRef.current = window.requestAnimationFrame(() => {
        pendingReadyRafRef.current = 0;
        if (hasNotifiedReadyRef.current) return;
        hasNotifiedReadyRef.current = true;

        // Start animation clocks cleanly on the exact frame the loader veil lifts
        const revealNow = performance.now();
        transition.startTime = revealNow;
        if (motion.entranceGlide) {
          motion.entranceGlide.startTime = revealNow;
        }
        callbacksRef.current.onSceneReady?.();
        triggerUpdate();
      });
      return;
    }

    // Subsequent filter changes: smoothly morph surviving nodes & bloom newly visible ones
    initMorphTransition(
      transition,
      state.displayData.nodes,
      state.displayData.links,
      registry,
      motion.reducedMotion
    );
    triggerUpdate();

    if (pendingSettledRafRef.current) {
      window.cancelAnimationFrame(pendingSettledRafRef.current);
    }
    pendingSettledRafRef.current = window.requestAnimationFrame(() => {
      pendingSettledRafRef.current = 0;
      callbacksRef.current.onEngineSettled?.();
    });
  }, [fgRef, triggerUpdate]);

  // Safety fallback so ConstellationLoader can never hang (e.g., empty filtered graph)
  useEffect(() => {
    const fallbackTimer = window.setTimeout(() => {
      if (!hasNotifiedReadyRef.current) {
        hasNotifiedReadyRef.current = true;
        callbacksRef.current.onSceneReady?.();
      }
    }, 2000);
    return () => {
      window.clearTimeout(fallbackTimer);
    };
  }, []);

  const handleNodeThreeObject = useCallback(
    (rawNode: object) => {
      const node = rawNode as GraphNode;
      const entry = createNodeEntry(node, topAnchorNodeIds.has(node.id));
      registerNodeEntry(nodeRegistryRef.current, entry);
      return entry.group;
    },
    [topAnchorNodeIds]
  );

  // Stable callbacks reading live refs so node hovers never trigger Kapsule prop-diff churn
  const handleLinkLabel = useCallback((rawLink: object) => {
    const link = rawLink as GraphLink;
    const motion = motionRef.current;
    const state = graphStateRef.current;
    if (!motion.finePointer || motion.isIdleOrbiting) return '';
    if ((state.selectedNodeId || state.selectedLink) && !state.highlightLinks.has(link)) return '';
    return formatLinkTooltipHtml(link);
  }, []);

  const handleNodeClick = useCallback((rawNode: object) => {
    const node = rawNode as GraphNode;
    const motion = motionRef.current;
    const state = graphStateRef.current;
    motion.isIdleOrbiting = false;
    motion.lastInteractionAt = performance.now();
    if (
      (state.selectedNodeId || state.selectedLink) &&
      !state.highlightNodes.has(node.id) &&
      state.selectedNodeId !== node.id
    ) {
      return;
    }
    callbacksRef.current.handleSearchSelect(node);
  }, []);

  const handleNodeHover = useCallback((rawNode: object | null) => {
    const node = rawNode as GraphNode | null;
    const motion = motionRef.current;
    const state = graphStateRef.current;
    if (!motion.finePointer || motion.isIdleOrbiting) {
      if (node) callbacksRef.current.setHoveredNodeId(null);
      return;
    }
    if (
      node &&
      (state.selectedNodeId || state.selectedLink) &&
      !state.highlightNodes.has(node.id) &&
      state.selectedNodeId !== node.id
    ) {
      callbacksRef.current.setHoveredNodeId(null);
      return;
    }
    callbacksRef.current.setHoveredNodeId(node ? node.id : null);
  }, []);

  const handleLinkHover = useCallback((rawLink: object | null) => {
    const link = rawLink as GraphLink | null;
    const motion = motionRef.current;
    const state = graphStateRef.current;
    if (!motion.finePointer || motion.isIdleOrbiting) {
      if (link) callbacksRef.current.setHoveredLink(null);
      return;
    }
    if (link && (state.selectedNodeId || state.selectedLink) && !state.highlightLinks.has(link)) {
      callbacksRef.current.setHoveredLink(null);
      return;
    }
    callbacksRef.current.setHoveredLink(link);
  }, []);

  const handleBackgroundClick = useCallback(() => {
    callbacksRef.current.setSelectedNodeId(null);
    callbacksRef.current.setSelectedLink(null);
  }, []);

  const handleLinkClick = useCallback((rawLink: object) => {
    const link = rawLink as GraphLink;
    const motion = motionRef.current;
    const state = graphStateRef.current;
    motion.isIdleOrbiting = false;
    motion.lastInteractionAt = performance.now();
    if ((state.selectedNodeId || state.selectedLink) && !state.highlightLinks.has(link)) {
      return;
    }
    callbacksRef.current.setSelectedLink(link);
    callbacksRef.current.setSelectedNodeId(null);
  }, []);

  const handleLinkColor = useCallback(
    (rawLink: object) =>
      resolveLinkColor(rawLink as GraphLink, {
        selectedNodeId,
        selectedLink,
        highlightLinks,
        showBackgroundLinks,
        linkColorMode,
      }),
    [selectedNodeId, selectedLink, highlightLinks, showBackgroundLinks, linkColorMode]
  );

  const handleLinkDirectionalParticles = useCallback(
    (rawLink: object) => {
      const link = rawLink as GraphLink;
      const isHovered = hoveredLink === link;
      if ((selectedNodeId || selectedLink) && highlightLinks.has(link)) {
        return link.type === 'MEMBER_OF' ? 2 : 4;
      }
      if (isHovered) return 4;
      return 0;
    },
    [hoveredLink, selectedNodeId, selectedLink, highlightLinks]
  );

  const handleLinkDirectionalParticleSpeed = useCallback(
    (rawLink: object) => {
      const link = rawLink as GraphLink;
      const isHovered = hoveredLink === link;
      if ((selectedNodeId || selectedLink) && highlightLinks.has(link)) {
        return link.type === 'MEMBER_OF' ? 0.005 : -0.003;
      }
      if (isHovered) return link.type === 'MEMBER_OF' ? 0.008 : -0.006;
      return 0;
    },
    [hoveredLink, selectedNodeId, selectedLink, highlightLinks]
  );

  return (
    <>
      <ForceGraph3D
        // @ts-expect-error react-force-graph-3d dynamic wrapper widens ref to generic ForceGraphMethods
        ref={fgRef}
        width={dimensions.width}
        height={dimensions.height}
        graphData={displayData}
        backgroundColor="#000000"
        warmupTicks={0}
        cooldownTicks={0}
        onEngineTick={triggerUpdate}
        onEngineStop={handleEngineStop}
        nodeLabel={EMPTY_NODE_LABEL}
        linkLabel={handleLinkLabel}
        onNodeClick={handleNodeClick}
        onNodeHover={handleNodeHover}
        onLinkHover={handleLinkHover}
        onBackgroundClick={handleBackgroundClick}
        onLinkClick={handleLinkClick}
        nodeThreeObject={handleNodeThreeObject}
        linkColor={handleLinkColor}
        linkWidth={1.2}
        linkDirectionalArrowLength={0}
        linkDirectionalArrowRelPos={1}
        linkDirectionalParticles={handleLinkDirectionalParticles}
        linkDirectionalParticleSpeed={handleLinkDirectionalParticleSpeed}
      />

      <HoverTooltip
        tooltipRef={tooltipRef}
        arrowRef={tooltipArrowRef}
        hoveredNode={hoveredNode}
      />
    </>
  );
}

export const ThreeForceGraph = React.memo(ThreeForceGraphComponent);
