'use client';

import { useCallback, useSyncExternalStore } from 'react';

const STORAGE_KEY = 'pulso:graph_config_v3';
const LEGACY_V2_STORAGE_KEY = 'pulso:graph_config_v2';
const LEGACY_V1_STORAGE_KEY = 'pulso:graph_config_v1';
const CONFIG_EVENT = 'pulso:graph_config_change';

export type NodeSizeBasis = 'battles' | 'views';
export type NodeColorMode = 'group' | 'winRate' | 'views' | 'battles';
export type LinkColorMode = 'relation' | 'battle_type' | 'format' | 'league';

export interface GraphConfig {
  sizeBasis: NodeSizeBasis;
  colorMode: NodeColorMode;
  linkColorMode: LinkColorMode;
  linkThickness: number;
  adaptiveLinkThickness: boolean;
  linkOpacity: number;
  showLabels: boolean;
  showNeighborLabels: boolean;
  showBackgroundLinks: boolean;
  cameraSensitivity: number;
  cursorParallax: boolean;
  ambientDrift: boolean;
}

export const DEFAULT_GRAPH_CONFIG: GraphConfig = {
  sizeBasis: 'battles',
  colorMode: 'winRate',
  linkColorMode: 'relation',
  linkThickness: 1.0,
  adaptiveLinkThickness: true,
  linkOpacity: 1.0,
  showLabels: true,
  showNeighborLabels: true,
  showBackgroundLinks: true,
  cameraSensitivity: 1.0,
  cursorParallax: true,
  ambientDrift: true,
};

const VALID_SIZE_BASIS: readonly NodeSizeBasis[] = ['battles', 'views'];
const VALID_COLOR_MODES: readonly NodeColorMode[] = ['group', 'winRate', 'views', 'battles'];
const VALID_LINK_COLOR_MODES: readonly LinkColorMode[] = ['relation', 'battle_type', 'format', 'league'];

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function sanitizeConfig(raw: Partial<GraphConfig> | null | undefined): GraphConfig {
  const sizeBasis =
    raw?.sizeBasis && VALID_SIZE_BASIS.includes(raw.sizeBasis)
      ? raw.sizeBasis
      : DEFAULT_GRAPH_CONFIG.sizeBasis;

  const colorMode =
    raw?.colorMode && VALID_COLOR_MODES.includes(raw.colorMode)
      ? raw.colorMode
      : DEFAULT_GRAPH_CONFIG.colorMode;

  const linkColorMode =
    raw?.linkColorMode && VALID_LINK_COLOR_MODES.includes(raw.linkColorMode)
      ? raw.linkColorMode
      : DEFAULT_GRAPH_CONFIG.linkColorMode;

  const linkThickness =
    typeof raw?.linkThickness === 'number' && !Number.isNaN(raw.linkThickness)
      ? Math.round(clamp(raw.linkThickness, 0.2, 3.0) * 10) / 10
      : DEFAULT_GRAPH_CONFIG.linkThickness;

  const adaptiveLinkThickness =
    typeof raw?.adaptiveLinkThickness === 'boolean'
      ? raw.adaptiveLinkThickness
      : DEFAULT_GRAPH_CONFIG.adaptiveLinkThickness;

  const linkOpacity =
    typeof raw?.linkOpacity === 'number' && !Number.isNaN(raw.linkOpacity)
      ? Math.round(clamp(raw.linkOpacity, 0.2, 1.0) * 20) / 20
      : DEFAULT_GRAPH_CONFIG.linkOpacity;

  const showLabels =
    typeof raw?.showLabels === 'boolean'
      ? raw.showLabels
      : DEFAULT_GRAPH_CONFIG.showLabels;

  const showNeighborLabels =
    typeof raw?.showNeighborLabels === 'boolean'
      ? raw.showNeighborLabels
      : DEFAULT_GRAPH_CONFIG.showNeighborLabels;

  const showBackgroundLinks =
    typeof raw?.showBackgroundLinks === 'boolean'
      ? raw.showBackgroundLinks
      : DEFAULT_GRAPH_CONFIG.showBackgroundLinks;

  const cameraSensitivity =
    typeof raw?.cameraSensitivity === 'number' && !Number.isNaN(raw.cameraSensitivity)
      ? Math.round(clamp(raw.cameraSensitivity, 0.3, 2.5) * 10) / 10
      : DEFAULT_GRAPH_CONFIG.cameraSensitivity;

  const cursorParallax =
    typeof raw?.cursorParallax === 'boolean'
      ? raw.cursorParallax
      : DEFAULT_GRAPH_CONFIG.cursorParallax;

  const ambientDrift =
    typeof raw?.ambientDrift === 'boolean'
      ? raw.ambientDrift
      : DEFAULT_GRAPH_CONFIG.ambientDrift;

  return {
    sizeBasis,
    colorMode,
    linkColorMode,
    linkThickness,
    adaptiveLinkThickness,
    linkOpacity,
    showLabels,
    showNeighborLabels,
    showBackgroundLinks,
    cameraSensitivity,
    cursorParallax,
    ambientDrift,
  };
}

let lastRawSnapshot: string | null = null;
let lastParsedSnapshot: GraphConfig = DEFAULT_GRAPH_CONFIG;
let memoryFallbackRaw: string | null = null;
let storageUnavailable = false;

function getClientSnapshot(): GraphConfig {
  if (typeof window === 'undefined') return DEFAULT_GRAPH_CONFIG;
  try {
    let raw = storageUnavailable
      ? memoryFallbackRaw
      : window.localStorage.getItem(STORAGE_KEY);
    if (!raw && !storageUnavailable) {
      const legacyV2 = window.localStorage.getItem(LEGACY_V2_STORAGE_KEY);
      const legacyV1 = legacyV2 ? null : window.localStorage.getItem(LEGACY_V1_STORAGE_KEY);
      const legacyRaw = legacyV2 ?? legacyV1;
      if (legacyRaw) {
        const legacyParsed = JSON.parse(legacyRaw) as Partial<GraphConfig>;
        const migrated = sanitizeConfig(
          legacyV2 ? legacyParsed : { ...legacyParsed, ambientDrift: true }
        );
        raw = JSON.stringify(migrated);
        window.localStorage.setItem(STORAGE_KEY, raw);
      }
    }
    if (raw === lastRawSnapshot) {
      return lastParsedSnapshot;
    }
    lastRawSnapshot = raw;
    if (!raw) {
      lastParsedSnapshot = DEFAULT_GRAPH_CONFIG;
      return lastParsedSnapshot;
    }
    lastParsedSnapshot = sanitizeConfig(JSON.parse(raw));
    return lastParsedSnapshot;
  } catch {
    storageUnavailable = true;
    if (!memoryFallbackRaw) return DEFAULT_GRAPH_CONFIG;
    if (memoryFallbackRaw !== lastRawSnapshot) {
      lastRawSnapshot = memoryFallbackRaw;
      lastParsedSnapshot = sanitizeConfig(JSON.parse(memoryFallbackRaw));
    }
    return lastParsedSnapshot;
  }
}

function getServerSnapshot(): GraphConfig {
  return DEFAULT_GRAPH_CONFIG;
}

function subscribe(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handleStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === STORAGE_KEY) {
      callback();
    }
  };
  const handleCustom = () => callback();
  window.addEventListener('storage', handleStorage);
  window.addEventListener(CONFIG_EVENT, handleCustom);
  return () => {
    window.removeEventListener('storage', handleStorage);
    window.removeEventListener(CONFIG_EVENT, handleCustom);
  };
}

function persistConfig(next: GraphConfig) {
  if (typeof window === 'undefined') return;
  const normalized = sanitizeConfig(next);
  const serialized = JSON.stringify(normalized);
  memoryFallbackRaw = serialized;
  lastRawSnapshot = serialized;
  lastParsedSnapshot = normalized;
  try {
    window.localStorage.setItem(STORAGE_KEY, serialized);
    storageUnavailable = false;
  } catch {
    storageUnavailable = true;
  }
  window.dispatchEvent(new Event(CONFIG_EVENT));
}

export function useGraphConfig() {
  const config = useSyncExternalStore(subscribe, getClientSnapshot, getServerSnapshot);

  const updateConfig = useCallback((partial: Partial<GraphConfig>) => {
    persistConfig({ ...getClientSnapshot(), ...partial });
  }, []);

  const resetConfig = useCallback(() => {
    persistConfig(DEFAULT_GRAPH_CONFIG);
  }, []);

  const isModified =
    config.sizeBasis !== DEFAULT_GRAPH_CONFIG.sizeBasis ||
    config.colorMode !== DEFAULT_GRAPH_CONFIG.colorMode ||
    config.linkColorMode !== DEFAULT_GRAPH_CONFIG.linkColorMode ||
    config.linkThickness !== DEFAULT_GRAPH_CONFIG.linkThickness ||
    config.adaptiveLinkThickness !== DEFAULT_GRAPH_CONFIG.adaptiveLinkThickness ||
    config.linkOpacity !== DEFAULT_GRAPH_CONFIG.linkOpacity ||
    config.showLabels !== DEFAULT_GRAPH_CONFIG.showLabels ||
    config.showNeighborLabels !== DEFAULT_GRAPH_CONFIG.showNeighborLabels ||
    config.showBackgroundLinks !== DEFAULT_GRAPH_CONFIG.showBackgroundLinks ||
    config.cameraSensitivity !== DEFAULT_GRAPH_CONFIG.cameraSensitivity ||
    config.cursorParallax !== DEFAULT_GRAPH_CONFIG.cursorParallax ||
    config.ambientDrift !== DEFAULT_GRAPH_CONFIG.ambientDrift;

  return { config, updateConfig, resetConfig, isModified };
}
