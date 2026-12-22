'use client';

import React, { useEffect, useRef } from 'react';

interface ConstellationLoaderProps {
  visible?: boolean;
  label?: string;
}

/**
 * Pulso-themed interactive constellation loader & cross-fade veil.
 * Shared between Next.js route streaming (`app/loading.tsx`) and the WebGL readiness handoff.
 */
export function ConstellationLoader({
  visible = true,
  label = 'Initializing Constellation',
}: ConstellationLoaderProps) {
  const outerRingRef = useRef<HTMLDivElement>(null);
  const innerGraphRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    if (!visible || typeof window === 'undefined') return;

    const finePointer = window.matchMedia('(pointer: fine)').matches;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!finePointer || reducedMotion) return;

    let rafId = 0;
    let targetX = 0;
    let targetY = 0;
    let curX = 0;
    let curY = 0;
    let running = false;

    const step = () => {
      curX += (targetX - curX) * 0.1;
      curY += (targetY - curY) * 0.1;

      if (outerRingRef.current) {
        outerRingRef.current.style.transform = `translate3d(${(curX * 4).toFixed(2)}px, ${(curY * 4).toFixed(2)}px, 0)`;
      }
      if (innerGraphRef.current) {
        innerGraphRef.current.style.transform = `translate3d(${(curX * 10).toFixed(2)}px, ${(curY * 10).toFixed(2)}px, 0)`;
      }

      if (Math.abs(targetX - curX) > 0.002 || Math.abs(targetY - curY) > 0.002) {
        rafId = window.requestAnimationFrame(step);
      } else {
        running = false;
      }
    };

    const handlePointerMove = (ev: PointerEvent) => {
      const w = window.innerWidth || 1;
      const h = window.innerHeight || 1;
      targetX = (ev.clientX / w) * 2 - 1;
      targetY = (ev.clientY / h) * 2 - 1;
      if (!running) {
        running = true;
        rafId = window.requestAnimationFrame(step);
      }
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [visible]);

  return (
    <div
      role="status"
      aria-live="polite"
      aria-hidden={!visible}
      className={`absolute inset-0 z-[80] flex flex-col items-center justify-center bg-black select-none ${
        visible
          ? 'opacity-100 visible pointer-events-auto [transition:opacity_500ms_ease-out,visibility_0ms_linear_0ms]'
          : 'opacity-0 invisible pointer-events-none [transition:opacity_500ms_ease-out,visibility_0ms_linear_500ms]'
      }`}
    >
      {/* Pulsing Constellation Emblem */}
      <div className="relative w-28 h-28 flex items-center justify-center mb-5">
        {/* Outer subtle radar / pulse rings */}
        <div
          ref={outerRingRef}
          className="absolute inset-0 flex items-center justify-center will-change-transform"
        >
          <div className="absolute w-20 h-20 rounded-full border border-neutral-800/80 animate-ping [animation-duration:2.6s]" />
          <div className="absolute w-24 h-24 rounded-full border border-neutral-900" />
          <div className="absolute w-14 h-14 rounded-full border border-neutral-800/50" />
        </div>

        {/* Inner constellation nodes & filaments */}
        <svg
          ref={innerGraphRef}
          viewBox="0 0 100 100"
          className="w-24 h-24 relative z-10 will-change-transform"
          aria-hidden="true"
        >
          {/* Filaments */}
          <g stroke="#262626" strokeWidth="1">
            <line x1="50" y1="50" x2="24" y2="28" />
            <line x1="50" y1="50" x2="77" y2="26" />
            <line x1="50" y1="50" x2="80" y2="68" />
            <line x1="50" y1="50" x2="22" y2="70" />
            <line x1="50" y1="50" x2="50" y2="17" />
            <line x1="24" y1="28" x2="50" y2="17" strokeOpacity="0.6" />
            <line x1="77" y1="26" x2="80" y2="68" strokeOpacity="0.6" />
          </g>

          {/* Animated pulse edges */}
          <g stroke="#525252" strokeWidth="1" className="animate-pulse [animation-duration:1.8s]">
            <line x1="50" y1="50" x2="77" y2="26" />
            <line x1="50" y1="50" x2="22" y2="70" />
          </g>

          {/* Satellite: Solo Emcee nodes */}
          <circle cx="24" cy="28" r="2.6" fill="#a3a3a3" />
          <circle cx="50" cy="17" r="2.2" fill="#737373" />
          <circle cx="80" cy="68" r="2.8" fill="#d4d4d4" />

          {/* Satellite: 2v2 Duo O2 accent */}
          <g className="animate-pulse [animation-duration:2.2s]">
            <circle cx="75.2" cy="26" r="2.5" fill="#38bdf8" />
            <circle cx="78.8" cy="26" r="2.5" fill="#38bdf8" />
          </g>

          {/* Satellite: 3v3 Trio trimer accent */}
          <g className="animate-pulse [animation-duration:2.5s]">
            <circle cx="22" cy="68.1" r="2.1" fill="#a855f7" />
            <circle cx="20.3" cy="71.1" r="2.1" fill="#a855f7" />
            <circle cx="23.7" cy="71.1" r="2.1" fill="#a855f7" />
          </g>

          {/* Central Anchor Hub */}
          <circle cx="50" cy="50" r="6.5" fill="#eab308" fillOpacity="0.14" className="animate-pulse" />
          <circle cx="50" cy="50" r="3.6" fill="#efefef" />
        </svg>
      </div>

      {/* Monospace status label & minimal sweep bar */}
      <div className="flex flex-col items-center gap-2.5">
        <span className="font-mono text-[10px] tracking-[0.22em] uppercase text-neutral-400">
          {label}
        </span>
        <div className="w-32 h-px bg-neutral-900 overflow-hidden relative">
          <div className="w-12 h-full bg-neutral-400 animate-pulse mx-auto" />
        </div>
      </div>
    </div>
  );
}
