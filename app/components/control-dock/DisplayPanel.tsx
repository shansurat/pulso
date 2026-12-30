'use client';

import React from 'react';
import type {
  GraphConfig,
  LinkColorMode,
  NodeColorMode,
  NodeSizeBasis,
} from '../../hooks/useGraphConfig';
import {
  PresetSlider,
  SegmentedGrid,
  ToggleSwitch,
} from '../ui/OverlayControls';

const SIZE_BASIS_OPTIONS: readonly { value: NodeSizeBasis; label: string }[] = [
  { value: 'battles', label: 'Total Battles' },
  { value: 'views', label: 'Total Views' },
];

const NODE_COLOR_OPTIONS: readonly {
  value: NodeColorMode;
  label: string;
  fullWidth?: boolean;
}[] = [
  { value: 'league', label: 'League', fullWidth: true },
  { value: 'winRate', label: 'Win Rate' },
  { value: 'group', label: 'Group' },
  { value: 'views', label: 'Views' },
  { value: 'battles', label: 'Battles' },
];

const LINK_COLOR_OPTIONS: readonly { value: LinkColorMode; label: string }[] = [
  { value: 'relation', label: 'Relation' },
  { value: 'battle_type', label: 'Battle Type' },
  { value: 'format', label: 'Format' },
  { value: 'league', label: 'League' },
];

const THICKNESS_PRESETS = [
  { label: 'Thin', value: 0.4 },
  { label: 'Default', value: 1.0 },
  { label: 'Bold', value: 2.0 },
] as const;

const SENSITIVITY_PRESETS = [
  { label: 'Slow', value: 0.6 },
  { label: 'Default', value: 1.0 },
  { label: 'Fast', value: 1.6 },
] as const;

interface DisplayPanelProps {
  config: GraphConfig;
  onUpdateConfig: (partial: Partial<GraphConfig>) => void;
}

export function DisplayPanel({ config, onUpdateConfig }: DisplayPanelProps) {
  return (
    <div className="flex flex-col gap-3.5">
      {/* NODES SECTION */}
      <div className="flex flex-col gap-2.5">
        <span className="text-[9px] uppercase tracking-widest text-neutral-400 font-bold">
          Nodes
        </span>

        <div>
          <span className="block text-[9px] uppercase tracking-wider text-neutral-500 mb-1.5 font-semibold">
            Sizing Basis
          </span>
          <SegmentedGrid
            options={SIZE_BASIS_OPTIONS}
            value={config.sizeBasis}
            onChange={(sizeBasis) => onUpdateConfig({ sizeBasis })}
            cols={2}
            ariaLabel="Node Sizing Basis"
          />
        </div>

        <div>
          <span className="block text-[9px] uppercase tracking-wider text-neutral-500 mb-1.5 font-semibold">
            Color Mode
          </span>
          <SegmentedGrid
            options={NODE_COLOR_OPTIONS}
            value={config.colorMode}
            onChange={(colorMode) => onUpdateConfig({ colorMode })}
            cols={2}
            ariaLabel="Node Color Mode"
          />
        </div>
      </div>

      {/* LINKS SECTION */}
      <div className="flex flex-col gap-2.5 border-t border-neutral-900 pt-3">
        <span className="text-[9px] uppercase tracking-widest text-neutral-400 font-bold">
          Links
        </span>

        <div>
          <span className="block text-[9px] uppercase tracking-wider text-neutral-500 mb-1.5 font-semibold">
            Color Mode
          </span>
          <SegmentedGrid
            options={LINK_COLOR_OPTIONS}
            value={config.linkColorMode}
            onChange={(linkColorMode) => onUpdateConfig({ linkColorMode })}
            cols={2}
            ariaLabel="Link Color Mode"
          />
        </div>

        <PresetSlider
          label="Thickness"
          value={config.linkThickness}
          min={0.2}
          max={3.0}
          step={0.1}
          formattedValue={<>{config.linkThickness.toFixed(1)}&times;</>}
          onChange={(linkThickness) => onUpdateConfig({ linkThickness })}
          presets={THICKNESS_PRESETS}
        />

        <ToggleSwitch
          label="Adaptive Thickness"
          sublabel="Thinner on dense hubs, bolder on sparse nodes"
          checked={config.adaptiveLinkThickness}
          onChange={(adaptiveLinkThickness) => onUpdateConfig({ adaptiveLinkThickness })}
          ariaLabel="Toggle Adaptive Link Thickness"
        />

        <PresetSlider
          label="Opacity"
          value={config.linkOpacity}
          min={0.2}
          max={1.0}
          step={0.05}
          formattedValue={`${Math.round(config.linkOpacity * 100)}%`}
          onChange={(linkOpacity) => onUpdateConfig({ linkOpacity })}
          className="pt-0.5"
        />

        <ToggleSwitch
          label="Background Links"
          sublabel="Show dimmed links while inspecting"
          checked={config.showBackgroundLinks}
          onChange={(showBackgroundLinks) => onUpdateConfig({ showBackgroundLinks })}
          ariaLabel="Toggle Background Links"
        />
      </div>

      {/* LABELS SECTION */}
      <div className="flex flex-col gap-2.5 border-t border-neutral-900 pt-3">
        <span className="text-[9px] uppercase tracking-widest text-neutral-400 font-bold">
          Labels
        </span>

        <ToggleSwitch
          label="League Labels"
          sublabel="Show 3D cluster titles when viewing multiple leagues"
          checked={config.showLeagueLabels}
          onChange={(showLeagueLabels) => onUpdateConfig({ showLeagueLabels })}
          ariaLabel="Toggle Show 3D League Labels"
        />
        <ToggleSwitch
          label="Node Labels"
          checked={config.showLabels}
          onChange={(showLabels) => onUpdateConfig({ showLabels })}
          ariaLabel="Toggle Show Node Labels"
        />
        <ToggleSwitch
          label="Neighbor Labels"
          sublabel="Show connected names when inspecting"
          checked={config.showNeighborLabels}
          onChange={(showNeighborLabels) => onUpdateConfig({ showNeighborLabels })}
          disabled={!config.showLabels}
          ariaLabel="Toggle Show Neighbor Labels"
        />
      </div>

      {/* CAMERA & MOTION SECTION */}
      <div className="flex flex-col gap-2.5 border-t border-neutral-900 pt-3">
        <span className="text-[9px] uppercase tracking-widest text-neutral-400 font-bold">
          Camera &amp; Motion
        </span>

        <PresetSlider
          label="Movement Sensitivity"
          value={config.cameraSensitivity}
          min={0.3}
          max={2.5}
          step={0.1}
          formattedValue={<>{config.cameraSensitivity.toFixed(1)}&times;</>}
          onChange={(cameraSensitivity) => onUpdateConfig({ cameraSensitivity })}
          presets={SENSITIVITY_PRESETS}
        />

        <div className="pointer-coarse:hidden">
          <ToggleSwitch
            label="Cursor Parallax"
            checked={config.cursorParallax}
            onChange={(cursorParallax) => onUpdateConfig({ cursorParallax })}
            ariaLabel="Toggle Cursor Parallax"
          />
        </div>

        <ToggleSwitch
          label="Idle Orbit"
          checked={config.ambientDrift}
          onChange={(ambientDrift) => onUpdateConfig({ ambientDrift })}
          ariaLabel="Toggle Idle Orbit"
        />
      </div>
    </div>
  );
}
