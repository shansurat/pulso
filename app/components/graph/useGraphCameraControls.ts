import { useCallback, useEffect } from 'react';
import { IDLE_ORBIT_DELAY_MS } from './frameSync';
import type {
  CameraMotionState,
  ForceGraphInstance,
  GraphFrameState,
  TrackballControlsLike,
} from './types';

export function createInitialCameraMotionState(): CameraMotionState {
  return {
    isDragging: false,
    isIdleOrbiting: false,
    finePointer: false,
    reducedMotion: false,
    lastInteractionAt: 0,
    lastOrbitFrameAt: 0,
    orbitRamp: 0,
    entranceGlide: null,
    lastPointerClient: null,
    pointerNorm: { x: 0, y: 0 },
    parallaxAnchor: { nx: 0, ny: 0 },
    parallaxCurrent: { yaw: 0, pitch: 0 },
  };
}

interface UseGraphCameraControlsParams {
  fgRef: React.RefObject<ForceGraphInstance | null>;
  transitionUntilRef: React.RefObject<number>;
  graphStateRef: React.RefObject<GraphFrameState>;
  motionRef: React.RefObject<CameraMotionState>;
  cameraSensitivity: number;
  cursorParallax: boolean;
  ambientDrift: boolean;
  triggerUpdate: () => void;
}

export function useGraphCameraControls({
  fgRef,
  transitionUntilRef,
  graphStateRef,
  motionRef,
  cameraSensitivity,
  cursorParallax,
  ambientDrift,
  triggerUpdate,
}: UseGraphCameraControlsParams) {
  const cancelActiveCameraTransition = useCallback(() => {
    const motion = motionRef.current;
    const hadGlide = Boolean(motion.entranceGlide?.active);
    motion.entranceGlide = null;
    motion.orbitRamp = 0;

    if (!hadGlide && performance.now() >= (transitionUntilRef.current ?? 0)) return;
    transitionUntilRef.current = 0;
    const fg = fgRef.current;
    const camera = fg?.camera?.();
    const controls = fg?.controls?.();
    if (fg?.cameraPosition && camera?.position && controls?.target) {
      fg.cameraPosition(
        { x: camera.position.x, y: camera.position.y, z: camera.position.z },
        { x: controls.target.x, y: controls.target.y, z: controls.target.z },
        0
      );
    }
  }, [fgRef, motionRef, transitionUntilRef]);

  // Detect pointer capabilities & track viewport cursor movement for 3D parallax and idle-orbit pause
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const motion = motionRef.current;
    motion.finePointer = window.matchMedia('(pointer: fine)').matches;
    motion.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    motion.lastInteractionAt = performance.now();

    const handlePointerMove = (ev: PointerEvent) => {
      const prev = motion.lastPointerClient;
      if (prev) {
        const dx = ev.clientX - prev.x;
        const dy = ev.clientY - prev.y;
        // Ignore synthetic 0-1px pointermove events triggered by DOM/tooltip changes
        if (dx * dx + dy * dy < 4) return;
      }
      motion.lastPointerClient = { x: ev.clientX, y: ev.clientY };
      motion.lastInteractionAt = performance.now();
      motion.isIdleOrbiting = false;
      const w = window.innerWidth || 1;
      const h = window.innerHeight || 1;
      motion.pointerNorm.x = (ev.clientX / w) * 2 - 1;
      motion.pointerNorm.y = (ev.clientY / h) * 2 - 1;
      if (graphStateRef.current.cursorParallax || graphStateRef.current.ambientDrift) {
        triggerUpdate();
      }
    };

    const handleWheel = () => {
      cancelActiveCameraTransition();
      motion.lastInteractionAt = performance.now();
      motion.isIdleOrbiting = false;
      motion.lastOrbitFrameAt = 0;
    };

    const handlePointerDown = () => {
      cancelActiveCameraTransition();
      motion.lastInteractionAt = performance.now();
      motion.isIdleOrbiting = false;
      motion.lastOrbitFrameAt = 0;
      motion.orbitRamp = 0;
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerdown', handlePointerDown, { passive: true });
    window.addEventListener('wheel', handleWheel, { passive: true });
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('wheel', handleWheel);
    };
  }, [graphStateRef, motionRef, triggerUpdate, cancelActiveCameraTransition]);

  // Periodically check idle threshold when Idle Orbit is enabled so rotation engages after stillness
  useEffect(() => {
    if (!ambientDrift) {
      motionRef.current.lastOrbitFrameAt = 0;
      return;
    }
    const idleInterval = window.setInterval(() => {
      if (performance.now() - motionRef.current.lastInteractionAt >= IDLE_ORBIT_DELAY_MS) {
        triggerUpdate();
      }
    }, 350);
    return () => window.clearInterval(idleInterval);
  }, [ambientDrift, motionRef, triggerUpdate]);

  // Hook up TrackballControls / OrbitControls damping, sensitivity, drag state & change listener
  useEffect(() => {
    let controls: TrackballControlsLike | undefined;

    const handleStart = () => {
      cancelActiveCameraTransition();
      const motion = motionRef.current;
      motion.isDragging = true;
      motion.isIdleOrbiting = false;
      motion.lastInteractionAt = performance.now();
      motion.lastOrbitFrameAt = 0;
    };

    const handleEnd = () => {
      const motion = motionRef.current;
      motion.isDragging = false;
      motion.isIdleOrbiting = false;
      motion.lastInteractionAt = performance.now();
      motion.lastOrbitFrameAt = 0;
      motion.parallaxAnchor.nx = motion.pointerNorm.x;
      motion.parallaxAnchor.ny = motion.pointerNorm.y;
      motion.parallaxCurrent.yaw = 0;
      motion.parallaxCurrent.pitch = 0;
    };

    const setupControlsListener = () => {
      const fg = fgRef.current;
      if (!fg?.controls) return;
      controls = fg.controls();
      if (!controls) return;

      // TrackballControls damping properties (+ OrbitControls fallback)
      controls.staticMoving = false;
      controls.dynamicDampingFactor = 0.11;
      controls.enableDamping = true;
      controls.dampingFactor = 0.075;

      const sens = graphStateRef.current.cameraSensitivity;
      const isFine = motionRef.current.finePointer;
      controls.rotateSpeed = (isFine ? 1.0 : 0.85) * sens;
      controls.zoomSpeed = (isFine ? 1.2 : 1.0) * sens;
      controls.panSpeed = 0.3 * sens;

      // Cap WebGL pixel ratio at 2x to prevent 3x OLED phones from burning 9x GPU fill-rate
      const renderer = fg.renderer?.();
      if (renderer && typeof renderer.setPixelRatio === 'function' && typeof window !== 'undefined') {
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      }

      controls.addEventListener('change', triggerUpdate);
      controls.addEventListener('start', handleStart);
      controls.addEventListener('end', handleEnd);
      window.clearInterval(timer);
    };

    const timer = window.setInterval(setupControlsListener, 100);

    return () => {
      window.clearInterval(timer);
      if (controls) {
        controls.removeEventListener('change', triggerUpdate);
        controls.removeEventListener('start', handleStart);
        controls.removeEventListener('end', handleEnd);
      }
    };
  }, [fgRef, graphStateRef, motionRef, triggerUpdate, cancelActiveCameraTransition]);

  // Dynamically sync TrackballControls speeds when Movement Sensitivity changes
  useEffect(() => {
    const controls = fgRef.current?.controls?.();
    const motion = motionRef.current;
    if (controls) {
      const isFine = motion.finePointer;
      controls.rotateSpeed = (isFine ? 1.0 : 0.85) * cameraSensitivity;
      controls.zoomSpeed = (isFine ? 1.2 : 1.0) * cameraSensitivity;
      controls.panSpeed = 0.3 * cameraSensitivity;
    }
    motion.parallaxAnchor.nx = motion.pointerNorm.x;
    motion.parallaxAnchor.ny = motion.pointerNorm.y;
    motion.parallaxCurrent.yaw = 0;
    motion.parallaxCurrent.pitch = 0;
    triggerUpdate();
  }, [cameraSensitivity, cursorParallax, fgRef, motionRef, triggerUpdate]);
}
