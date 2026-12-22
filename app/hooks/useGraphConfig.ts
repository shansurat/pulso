'use client';

import { useCallback, useSyncExternalStore } from 'react';

const STORAGE_KEY = 'pulso:graph_config_v2';
const LEGACY_STORAGE_KEY = 'pulso:graph_config_v1';
const CONFIG_EVENT = 'pulso:graph_config_change';

export interface GraphConfig {
  linkThickness: number;
  adaptiveLinkThickness: boolean;
  linkOpacity: number;
  cameraSensitivity: number;
  cursorParallax: boolean;
  ambientDrift: boolean;
}

export const DEFAULT_GRAPH_CONFIG: GraphConfig = {
  linkThickness: 1.0,
  adaptiveLinkThickness: true,
  linkOpacity: 1.0,
  cameraSensitivity: 1.0,
  cursorParallax: true,
  ambientDrift: true,
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function sanitizeConfig(raw: Partial<GraphConfig> | null | undefined): GraphConfig {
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
    linkThickness,
    adaptiveLinkThickness,
    linkOpacity,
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
      const legacyRaw = window.localStorage.getItem(LEGACY_STORAGE_KEY);
      if (legacyRaw) {
        const legacyParsed = JSON.parse(legacyRaw) as Partial<GraphConfig>;
        // Carry over user's saved link/sensitivity settings while adopting v2's default ambientDrift: true
        const migrated = sanitizeConfig({ ...legacyParsed, ambientDrift: true });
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
    config.linkThickness !== DEFAULT_GRAPH_CONFIG.linkThickness ||
    config.adaptiveLinkThickness !== DEFAULT_GRAPH_CONFIG.adaptiveLinkThickness ||
    config.linkOpacity !== DEFAULT_GRAPH_CONFIG.linkOpacity ||
    config.cameraSensitivity !== DEFAULT_GRAPH_CONFIG.cameraSensitivity ||
    config.cursorParallax !== DEFAULT_GRAPH_CONFIG.cursorParallax ||
    config.ambientDrift !== DEFAULT_GRAPH_CONFIG.ambientDrift;

  return { config, updateConfig, resetConfig, isModified };
}
