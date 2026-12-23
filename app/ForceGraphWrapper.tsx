'use client';

import { useRef, useEffect, useState, useCallback } from 'react';
import { Scan, TriangleExclamationPoint } from 'lucide-react';
import { useGraphData, GraphData, GraphNode } from './hooks/useGraphData';
import { useGraphConfig } from './hooks/useGraphConfig';
import { ALL_MATCH_FORMATS } from './utils/helpers';
import { ConstellationLoader } from './components/ConstellationLoader';
import { ControlDock } from './components/ControlDock';
import { DetailOverlay } from './components/DetailOverlay';
import { Legend } from './components/Legend';
import { SearchBar } from './components/SearchBar';
import { ThreeForceGraph } from './components/ThreeForceGraph';

export default function GraphClient({ graphData }: { graphData: GraphData }) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const fgRef = useRef<any>(null);
  const hasInitiallyZoomed = useRef<boolean>(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const hasMountedLeagueFilter = useRef<boolean>(false);

  const [dimensions, setDimensions] = useState({ width: 800, height: 600 });
  const [selectedLeagues, setSelectedLeagues] = useState<string[] | null>(null);
  const [selectedFormats, setSelectedFormats] = useState<string[]>([...ALL_MATCH_FORMATS]);
  const [selectedYear, setSelectedYear] = useState<string>('All');
  const [selectedMatchType, setSelectedMatchType] = useState<string>('All');
  const [officialOnly, setOfficialOnly] = useState<boolean>(false);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [selectedLink, setSelectedLink] = useState<any | null>(null);
  const [isCameraLocked, setIsCameraLocked] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [hoveredLink, setHoveredLink] = useState<any | null>(null);
  const [isSceneReady, setIsSceneReady] = useState<boolean>(false);

  const transitionUntilRef = useRef<number>(0);
  const markCameraTransition = useCallback((durationMs: number) => {
    transitionUntilRef.current = performance.now() + durationMs;
  }, []);

  const { config, updateConfig, resetConfig, isModified } = useGraphConfig();

  const clearSelection = useCallback(() => {
    setHoveredNodeId(null);
    setHoveredLink(null);
    setSelectedNodeId(null);
    setSelectedLink(null);
    setIsCameraLocked(true);
    setSearchQuery('');
  }, []);

  const handleSetSelectedLeagues = useCallback(
    (leagues: string[] | null) => {
      clearSelection();
      setSelectedLeagues(leagues);
    },
    [clearSelection]
  );

  const handleSetSelectedFormats = useCallback(
    (formats: string[]) => {
      clearSelection();
      setSelectedFormats(formats);
    },
    [clearSelection]
  );

  const handleSetSelectedYear = useCallback(
    (year: string) => {
      clearSelection();
      setSelectedYear(year);
    },
    [clearSelection]
  );

  const handleSetSelectedMatchType = useCallback(
    (type: string) => {
      clearSelection();
      setSelectedMatchType(type);
    },
    [clearSelection]
  );

  const handleSetOfficialOnly = useCallback(
    (official: boolean) => {
      clearSelection();
      setOfficialOnly(official);
    },
    [clearSelection]
  );

  const handleResetFilters = useCallback(() => {
    clearSelection();
    setSelectedLeagues(null);
    setSelectedFormats([...ALL_MATCH_FORMATS]);
    setSelectedYear('All');
    setSelectedMatchType('All');
    setOfficialOnly(false);
  }, [clearSelection]);

  // Reframe camera when league filter changes
  useEffect(() => {
    if (!hasMountedLeagueFilter.current) {
      hasMountedLeagueFilter.current = true;
      return;
    }
    const timer = setTimeout(() => {
      if (fgRef.current) {
        markCameraTransition(680);
        fgRef.current.zoomToFit(600, 120);
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [selectedLeagues, markCameraTransition]);

  // Compute graph data
  const {
    availableLeagues,
    availableYears,
    availableMatchTypes,
    displayData,
    nodeStats,
    filteredEmceesList,
    visibleStats,
    selectedNode,
    battleParticipants,
    highlightNodes,
    highlightLinks,
  } = useGraphData({
    graphData,
    selectedLeagues,
    selectedFormats,
    selectedYear,
    selectedMatchType,
    officialOnly,
    searchQuery,
    sortBy: 'name',
    selectedNodeId,
    selectedLink,
  });

  // Handle window resizing
  useEffect(() => {
    if (containerRef.current) {
      const updateDimensions = () =>
        setDimensions({
          width: containerRef.current?.clientWidth || 800,
          height: containerRef.current?.clientHeight || 600,
        });
      updateDimensions();
      window.addEventListener('resize', updateDimensions);
      return () => window.removeEventListener('resize', updateDimensions);
    }
  }, []);

  // Smoothly reveal veil and glide camera into fitted graph as soon as first WebGL frame paints
  const handleSceneReady = useCallback(() => {
    setIsSceneReady(true);
    if (!hasInitiallyZoomed.current && fgRef.current) {
      hasInitiallyZoomed.current = true;
      const reducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const duration = reducedMotion ? 0 : 1100;
      markCameraTransition(duration + 80);
      fgRef.current.zoomToFit(duration, 140);
    }
  }, [markCameraTransition]);

  // Fit entire visible graph into view & clear active selection
  const handleFitView = useCallback(() => {
    setSelectedNodeId(null);
    setSelectedLink(null);
    setIsCameraLocked(true);
    if (fgRef.current) {
      const reducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const duration = reducedMotion ? 0 : 700;
      markCameraTransition(duration + 80);
      fgRef.current.zoomToFit(duration, 140);
    }
  }, [markCameraTransition]);

  // Focus and zoom in on selected node and its neighbors
  const handleSearchSelect = useCallback(
    (node: GraphNode) => {
      setSearchQuery('');
      if (selectedNodeId === node.id) {
        setSelectedNodeId(null);
        setIsCameraLocked(true);
      } else {
        setSelectedNodeId(node.id);
        setSelectedLink(null);
        setIsCameraLocked(true);
        if (fgRef.current && node.x !== undefined && node.y !== undefined && node.z !== undefined) {
          // Find all neighbor nodes
          const directNeighbors = new Set<string>();
          const battleHubs = new Set<string>();
          const teamIds = new Set<string>();

          // First pass: find direct neighbors
          displayData.links.forEach((l) => {
            const sId = typeof l.source === 'object' ? l.source.id : l.source;
            const tId = typeof l.target === 'object' ? l.target.id : l.target;

            if (sId === node.id) {
              directNeighbors.add(tId);
              const targetGroup = displayData.nodes.find((n) => n.id === tId)?.group;
              if (targetGroup === 'Battle') battleHubs.add(tId);
              if (targetGroup === 'Team' && l.type === 'MEMBER_OF') teamIds.add(tId);
            } else if (tId === node.id) {
              directNeighbors.add(sId);
              const sourceGroup = displayData.nodes.find((n) => n.id === sId)?.group;
              if (sourceGroup === 'Battle') battleHubs.add(sId);
              if (sourceGroup === 'Team' && l.type === 'MEMBER_OF') teamIds.add(tId);
            }
          });

          // Second pass: if the selected node belongs to Teams, add the Teams' battles and opponent nodes
          if (teamIds.size > 0) {
            displayData.links.forEach((l) => {
              if (l.type === 'MEMBER_OF') return;

              const sId = typeof l.source === 'object' ? l.source.id : l.source;
              const tId = typeof l.target === 'object' ? l.target.id : l.target;

              if (teamIds.has(sId)) {
                directNeighbors.add(tId);
                if (displayData.nodes.find((n) => n.id === tId)?.group === 'Battle') battleHubs.add(tId);
              } else if (teamIds.has(tId)) {
                directNeighbors.add(sId);
                if (displayData.nodes.find((n) => n.id === sId)?.group === 'Battle') battleHubs.add(sId);
              }
            });
          }

          // Third pass: find participants of the Battle Hubs
          if (battleHubs.size > 0) {
            displayData.links.forEach((l) => {
              const sId = typeof l.source === 'object' ? l.source.id : l.source;
              const tId = typeof l.target === 'object' ? l.target.id : l.target;

              if (battleHubs.has(sId)) directNeighbors.add(tId);
              else if (battleHubs.has(tId)) directNeighbors.add(sId);
            });
          }

          const neighbors = Array.from(directNeighbors)
            .map((id) => displayData.nodes.find((n) => n.id === id))
            .filter((n): n is GraphNode => Boolean(n));

          const targetX = node.x;
          const targetY = node.y;
          const targetZ = node.z;

          let maxDistSq = 0;
          neighbors.forEach((n) => {
            if (n.x !== undefined && n.y !== undefined && n.z !== undefined) {
              const dx = n.x - targetX;
              const dy = n.y - targetY;
              const dz = n.z - targetZ;
              const distSq = dx * dx + dy * dy + dz * dz;
              if (distSq > maxDistSq) maxDistSq = distSq;
            }
          });

          const radius = Math.sqrt(maxDistSq);
          const distance = Math.max(250, radius * 1.9);

          // Vector from origin to selected node so camera approaches from the outside
          const len = Math.hypot(targetX, targetY, targetZ);
          let dx = 0,
            dy = 0,
            dz = 1;
          if (len > 0) {
            dx = targetX / len;
            dy = targetY / len;
            dz = targetZ / len;
          }

          const camX = targetX + dx * distance;
          const camY = targetY + dy * distance;
          const camZ = targetZ + dz * distance;

          markCameraTransition(1580);
          fgRef.current.cameraPosition(
            { x: camX, y: camY, z: camZ },
            { x: targetX, y: targetY, z: targetZ },
            1500
          );
        }
      }
    },
    [selectedNodeId, displayData, markCameraTransition]
  );

  // Connection offline overlay
  if (!graphData || !graphData.nodes || graphData.nodes.length === 0) {
    return (
      <div className="w-full h-full relative bg-black font-sans">
        <div className="absolute top-6 left-6 max-md:top-4 max-md:left-4 z-[55] select-none">
          <h1 className="text-lg font-bold text-[#EFEFEF] tracking-widest uppercase leading-none opacity-75">
            pulso
          </h1>
        </div>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-neutral-400 font-mono text-xs select-none">
          <TriangleExclamationPoint className="w-6 h-6 text-red-500 mb-2" strokeWidth={1.75} aria-hidden="true" />
          <div className="tracking-widest uppercase text-neutral-200 mb-1 font-bold">
            Database Connection Offline
          </div>
          <div className="text-neutral-600 max-w-xs text-center leading-relaxed">
            The visualization engine was unable to establish a secure link to the graph network. Please verify that the Neo4j database is active and reload the page.
          </div>
        </div>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="w-full h-full relative group font-sans">
      {/* Top-Left Brand Wordmark & Live Filtered Telemetry */}
      <div className="absolute top-6 left-6 max-md:top-4 max-md:left-4 z-[55] pointer-events-none select-none">
        <h1 className="text-lg font-bold text-[#EFEFEF] tracking-widest uppercase leading-none opacity-80">
          pulso
        </h1>
        <p className="mt-1.5 text-[10px] font-mono tabular-nums text-neutral-500 tracking-wide">
          {visibleStats.emceeCount.toLocaleString()} emcees &middot;{' '}
          {visibleStats.battleCount.toLocaleString()} battles
        </p>
      </div>

      {/* Top-Center Command Search Bar */}
      <SearchBar
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        results={filteredEmceesList}
        onSelect={handleSearchSelect}
      />

      {/* Top-Right Unified Collapsible Control Dock (Filters + Display & Camera) */}
      <ControlDock
        selectedLeagues={selectedLeagues}
        setSelectedLeagues={handleSetSelectedLeagues}
        availableLeagues={availableLeagues}
        selectedFormats={selectedFormats}
        setSelectedFormats={handleSetSelectedFormats}
        selectedYear={selectedYear}
        setSelectedYear={handleSetSelectedYear}
        selectedMatchType={selectedMatchType}
        setSelectedMatchType={handleSetSelectedMatchType}
        availableYears={availableYears}
        availableMatchTypes={availableMatchTypes}
        officialOnly={officialOnly}
        setOfficialOnly={handleSetOfficialOnly}
        onResetFilters={handleResetFilters}
        config={config}
        isConfigModified={isModified}
        onUpdateConfig={updateConfig}
        onResetConfig={resetConfig}
      />

      {/* Left-Side Node & Link Details Overlay */}
      <DetailOverlay
        selectedNode={selectedNode}
        selectedLink={selectedLink}
        setSelectedNodeId={setSelectedNodeId}
        setSelectedLink={setSelectedLink}
        onSelectNode={handleSearchSelect}
        nodeStats={nodeStats}
        battleParticipants={battleParticipants}
        displayData={displayData}
        isCameraLocked={isCameraLocked}
        setIsCameraLocked={setIsCameraLocked}
      />

      {/* Bottom-Left Collapsible Map Legend */}
      <Legend
        selectedFormats={selectedFormats}
        selectedLeagues={selectedLeagues}
        availableLeagues={availableLeagues}
        colorMode={config.colorMode}
        linkColorMode={config.linkColorMode}
      />

      {/* Bottom-Right Fit View / Re-center Control */}
      <div className="absolute bottom-6 right-6 max-md:bottom-4 max-md:right-4 z-[55] pointer-events-auto">
        <button
          type="button"
          onClick={handleFitView}
          title="Fit entire graph into view"
          aria-label="Fit entire graph into view"
          className="flex items-center gap-1.5 px-2.5 py-1.5 bg-[#0d0d0d]/85 backdrop-blur-sm border border-neutral-800/90 text-[10px] uppercase tracking-wider font-semibold text-neutral-400 hover:text-white hover:border-neutral-700 shadow-2xl rounded-none transition-colors cursor-pointer focus-visible:outline focus-visible:outline-1 focus-visible:outline-neutral-500"
        >
          <Scan className="w-3.5 h-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
          <span className="max-sm:hidden">Fit View</span>
        </button>
      </div>

      {/* Cross-fading WebGL Readiness Veil */}
      <ConstellationLoader visible={!isSceneReady} />

      {/* WebGL Scene Graph */}
      <ThreeForceGraph
        fgRef={fgRef}
        dimensions={dimensions}
        displayData={displayData}
        selectedNodeId={selectedNodeId}
        selectedLink={selectedLink}
        hoveredNodeId={hoveredNodeId}
        hoveredLink={hoveredLink}
        showLabels={config.showLabels}
        showNeighborLabels={config.showNeighborLabels}
        sizeBasis={config.sizeBasis}
        colorMode={config.colorMode}
        linkColorMode={config.linkColorMode}
        linkThickness={config.linkThickness}
        adaptiveLinkThickness={config.adaptiveLinkThickness}
        linkOpacity={config.linkOpacity}
        cameraSensitivity={config.cameraSensitivity}
        cursorParallax={config.cursorParallax}
        ambientDrift={config.ambientDrift}
        transitionUntilRef={transitionUntilRef}
        onSceneReady={handleSceneReady}
        nodeStats={nodeStats}
        highlightNodes={highlightNodes}
        highlightLinks={highlightLinks}
        isCameraLocked={isCameraLocked}
        showBackgroundLinks={config.showBackgroundLinks}
        handleSearchSelect={handleSearchSelect}
        setHoveredNodeId={setHoveredNodeId}
        setHoveredLink={setHoveredLink}
        setSelectedNodeId={setSelectedNodeId}
        setSelectedLink={setSelectedLink}
      />
    </div>
  );
}
