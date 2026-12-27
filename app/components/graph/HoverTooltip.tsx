'use client';

import React from 'react';
import { renderStyledName } from '../../utils/helpers';
import type { GraphNode } from '../../types/graph';

interface HoverTooltipProps {
  tooltipRef: React.RefObject<HTMLDivElement | null>;
  arrowRef: React.RefObject<HTMLDivElement | null>;
  hoveredNode: GraphNode | null;
}

export function HoverTooltip({ tooltipRef, arrowRef, hoveredNode }: HoverTooltipProps) {
  return (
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
          ref={arrowRef}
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
  );
}
