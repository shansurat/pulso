'use client';

import { useCallback, useEffect, useRef } from 'react';
import {
  INITIAL_CLUSTER_CAMERA_DIR,
  computeClusterCameraTarget,
} from '../utils/clusterFraming';
import { collectNodeNeighborhood } from '../utils/graph';
import type { ForceGraphInstance } from '../components/graph/types';
import type { GraphData, GraphLink, GraphNode } from '../types/graph';

interface UseGraphCameraParams {
  containerRef: React.RefObject<HTMLDivElement | null>;
  displayData: GraphData;
  selectedLeagues: string[] | null;
  onSceneReadyState: () => void;
}

export function useGraphCamera({
  containerRef,
  displayData,
  selectedLeagues,
  onSceneReadyState,
}: UseGraphCameraParams) {
  const fgRef = useRef<ForceGraphInstance | null>(null);
  const transitionUntilRef = useRef<number>(0);
  const hasInitiallyZoomedRef = useRef<boolean>(false);
  const hasMountedLeagueFilterRef = useRef<boolean>(false);
  const pendingLeagueReframeRef = useRef<boolean>(false);
  const cameraUpResetRafRef = useRef<number>(0);
  const displayDataRef = useRef<GraphData>(displayData);

  useEffect(() => {
    displayDataRef.current = displayData;
  }, [displayData]);

  useEffect(() => {
    return () => {
      if (cameraUpResetRafRef.current) {
        window.cancelAnimationFrame(cameraUpResetRafRef.current);
        cameraUpResetRafRef.current = 0;
      }
    };
  }, []);

  const markCameraTransition = useCallback((durationMs: number) => {
    transitionUntilRef.current = performance.now() + durationMs;
  }, []);

  // Smoothly roll TrackballControls' camera.up back to world-up (0, 1, 0) in sync with cameraPosition
  const animateCameraUpToWorldUp = useCallback((durationMs: number) => {
    if (cameraUpResetRafRef.current) {
      window.cancelAnimationFrame(cameraUpResetRafRef.current);
      cameraUpResetRafRef.current = 0;
    }

    const camera = fgRef.current?.camera?.();
    if (!camera?.up) return;

    if (durationMs <= 0) {
      camera.up.set(0, 1, 0);
      return;
    }

    let startX = camera.up.x;
    const startY = camera.up.y;
    const startZ = camera.up.z;

    if (Math.hypot(startX, startY - 1, startZ) < 1e-4) {
      camera.up.set(0, 1, 0);
      return;
    }

    // Avoid zero-vector singularity if camera was flipped straight upside-down (0, -1, 0)
    if (startY < -0.999 && Math.hypot(startX, startZ) < 0.001) {
      startX = 0.001;
    }

    const startTime = performance.now();
    const step = () => {
      const now = performance.now();
      // Abort immediately if user drag/scroll cancelled the active transition
      if (now >= transitionUntilRef.current) {
        cameraUpResetRafRef.current = 0;
        return;
      }

      const rawT = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - (1 - rawT) * (1 - rawT); // Matches three-render-objects Quadratic.Out

      const nextX = startX + (0 - startX) * eased;
      const nextY = startY + (1 - startY) * eased;
      const nextZ = startZ + (0 - startZ) * eased;
      const len = Math.hypot(nextX, nextY, nextZ);

      if (len > 1e-5) {
        camera.up.set(nextX / len, nextY / len, nextZ / len);
      }

      if (rawT < 1) {
        cameraUpResetRafRef.current = window.requestAnimationFrame(step);
      } else {
        camera.up.set(0, 1, 0);
        cameraUpResetRafRef.current = 0;
      }
    };

    cameraUpResetRafRef.current = window.requestAnimationFrame(step);
  }, []);

  // Frame camera smoothly onto the main connected cluster core
  const frameMainCluster = useCallback(
    (durationMs: number, useInitialAngle = false) => {
      const fg = fgRef.current;
      if (!fg) return;

      const el = containerRef.current;
      const w = el?.clientWidth ?? (typeof window !== 'undefined' ? window.innerWidth : 1024);
      const h = el?.clientHeight ?? (typeof window !== 'undefined' ? window.innerHeight : 768);
      const isMobile = w < 768;

      const camera = fg.camera?.();
      const controls = fg.controls?.();
      const fovDeg = typeof camera?.fov === 'number' ? camera.fov : 60;
      const aspect =
        typeof camera?.aspect === 'number' && camera.aspect > 0 ? camera.aspect : w / Math.max(1, h);

      let preferredDir = INITIAL_CLUSTER_CAMERA_DIR;
      if (!useInitialAngle && camera?.position) {
        const tx = controls?.target?.x ?? 0;
        const ty = controls?.target?.y ?? 0;
        const tz = controls?.target?.z ?? 0;
        const dx = camera.position.x - tx;
        const dy = camera.position.y - ty;
        const dz = camera.position.z - tz;
        if (Math.hypot(dx, dy, dz) > 1e-3) {
          preferredDir = { x: dx, y: dy, z: dz };
        }
      }

      const { nodes, links } = displayDataRef.current;
      const target = computeClusterCameraTarget(nodes, links, {
        mode: 'core',
        aspect,
        fovDeg,
        isMobile,
        preferredDir,
      });

      markCameraTransition(durationMs + 80);
      if (useInitialAngle) {
        animateCameraUpToWorldUp(durationMs);
      }
      if (target && fg.cameraPosition) {
        fg.cameraPosition(target.position, target.lookAt, durationMs);
      } else {
        fg.zoomToFit?.(durationMs, isMobile ? 36 : 140);
      }
    },
    [containerRef, markCameraTransition, animateCameraUpToWorldUp]
  );

  // Reframe camera onto the active league's main cluster once physics settles
  const handleEngineSettled = useCallback(() => {
    if (!pendingLeagueReframeRef.current) return;
    pendingLeagueReframeRef.current = false;
    frameMainCluster(600, false);
  }, [frameMainCluster]);

  useEffect(() => {
    if (!hasMountedLeagueFilterRef.current) {
      hasMountedLeagueFilterRef.current = true;
      return;
    }
    pendingLeagueReframeRef.current = true;
    const fallbackTimer = window.setTimeout(() => {
      if (pendingLeagueReframeRef.current) {
        pendingLeagueReframeRef.current = false;
        frameMainCluster(600, false);
      }
    }, 350);
    return () => window.clearTimeout(fallbackTimer);
  }, [selectedLeagues, frameMainCluster]);

  // Smoothly reveal veil and glide camera down the optical axis into the settled main cluster
  const handleSceneReady = useCallback(() => {
    onSceneReadyState();
    if (!hasInitiallyZoomedRef.current && fgRef.current) {
      hasInitiallyZoomedRef.current = true;
      const reducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (!reducedMotion) {
        frameMainCluster(1100, true);
      }
    }
  }, [frameMainCluster, onSceneReadyState]);

  const fitView = useCallback(() => {
    if (!fgRef.current) return;
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    frameMainCluster(reducedMotion ? 0 : 700, true);
  }, [frameMainCluster]);

  const focusNode = useCallback(
    (node: GraphNode, nodeById: Map<string, GraphNode>, links: GraphLink[]) => {
      const fg = fgRef.current;
      if (
        !fg?.cameraPosition ||
        node.x === undefined ||
        node.y === undefined ||
        node.z === undefined
      ) {
        return;
      }

      const { neighborIds } = collectNodeNeighborhood(node.id, nodeById, links);
      const targetX = node.x;
      const targetY = node.y;
      const targetZ = node.z;

      let maxDistSq = 0;
      neighborIds.forEach((id) => {
        const n = nodeById.get(id);
        if (n && n.x !== undefined && n.y !== undefined && n.z !== undefined) {
          const dx = n.x - targetX;
          const dy = n.y - targetY;
          const dz = n.z - targetZ;
          const distSq = dx * dx + dy * dy + dz * dz;
          if (distSq > maxDistSq) maxDistSq = distSq;
        }
      });

      const isCompactViewport = (containerRef.current?.clientWidth ?? 1024) < 768;
      const radius = Math.sqrt(maxDistSq);
      const distance = Math.max(
        isCompactViewport ? 210 : 250,
        radius * (isCompactViewport ? 1.75 : 1.9)
      );

      // Vector from origin to selected node so camera approaches from the outside
      const len = Math.hypot(targetX, targetY, targetZ);
      let dx = 0;
      let dy = 0;
      let dz = 1;
      if (len > 0) {
        dx = targetX / len;
        dy = targetY / len;
        dz = targetZ / len;
      }

      markCameraTransition(1580);
      fg.cameraPosition(
        {
          x: targetX + dx * distance,
          y: targetY + dy * distance,
          z: targetZ + dz * distance,
        },
        { x: targetX, y: targetY, z: targetZ },
        1500
      );
    },
    [containerRef, markCameraTransition]
  );

  return {
    fgRef,
    transitionUntilRef,
    handleSceneReady,
    handleEngineSettled,
    fitView,
    focusNode,
  };
}
