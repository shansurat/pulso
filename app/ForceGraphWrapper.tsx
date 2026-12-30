'use client';

import { useRef, useState, useCallback } from 'react';
import { Scan, TriangleExclamationPoint } from 'lucide-react';
import { useGraphData } from './hooks/useGraphData';
import { useGraphConfig } from './hooks/useGraphConfig';
import { useGraphFilters } from './hooks/useGraphFilters';
import { useGraphCamera } from './hooks/useGraphCamera';
import { useElementSize } from './hooks/useElementSize';
import type { GraphData, GraphLink, GraphNode } from './types/graph';
import { ConstellationLoader } from './components/ConstellationLoader';
import { ControlDock, DockTab } from './components/ControlDock';
import { DetailOverlay } from './components/DetailOverlay';
import { Legend } from './components/Legend';
import { SearchBar } from './components/SearchBar';
import { ThreeForceGraph } from './components/ThreeForceGraph';

export default function GraphClient({ graphData }: { graphData: GraphData }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const dimensions = useElementSize(containerRef);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedLink, setSelectedLink] = useState<GraphLink | null>(null);
  const [isCameraLocked, setIsCameraLocked] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [isSceneReady, setIsSceneReady] = useState<boolean>(false);

  // Coordinated overlay sheet state (ensures at most one mobile sheet/overlay is open at once)
  const [activeDockTab, setActiveDockTab] = useState<DockTab | null>(null);
  const [isMobileSearchOpen, setIsMobileSearchOpen] = useState<boolean>(false);
  const [isMobileLegendOpen, setIsMobileLegendOpen] = useState<boolean>(false);

  const { config, updateConfig, resetConfig, isModified } = useGraphConfig();

  const closeTransientSheets = useCallback(() => {
    setActiveDockTab(null);
    setIsMobileSearchOpen(false);
    setIsMobileLegendOpen(false);
  }, []);

  const handleChangeDockTab = useCallback((tab: DockTab | null) => {
    setActiveDockTab(tab);
    if (tab !== null) {
      setIsMobileSearchOpen(false);
      setIsMobileLegendOpen(false);
    }
  }, []);

  const handleOpenMobileSearch = useCallback(() => {
    setActiveDockTab(null);
    setIsMobileLegendOpen(false);
    setIsMobileSearchOpen(true);
  }, []);

  const handleCloseMobileSearch = useCallback(() => {
    setIsMobileSearchOpen(false);
  }, []);

  const handleMobileLegendOpenChange = useCallback((open: boolean) => {
    setIsMobileLegendOpen(open);
    if (open) {
      setActiveDockTab(null);
      setIsMobileSearchOpen(false);
    }
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedNodeId(null);
    setSelectedLink(null);
    setIsCameraLocked(true);
    setSearchQuery('');
  }, []);

  const { filters, actions: filterActions } = useGraphFilters(clearSelection);

  const {
    availableLeagues,
    availableYears,
    availableMatchTypes,
    displayData,
    nodeById,
    nodeStats,
    filteredEmceesList,
    visibleStats,
    selectedNode,
    battleParticipants,
    highlightNodes,
    highlightLinks,
  } = useGraphData({
    graphData,
    selectedLeagues: filters.selectedLeagues,
    selectedFormats: filters.selectedFormats,
    selectedYear: filters.selectedYear,
    selectedMatchType: filters.selectedMatchType,
    officialOnly: filters.officialOnly,
    searchQuery,
    sortBy: 'name',
    selectedNodeId,
    selectedLink,
  });

  const markSceneReady = useCallback(() => setIsSceneReady(true), []);

  const {
    fgRef,
    transitionUntilRef,
    handleSceneReady,
    handleEngineSettled,
    fitView,
    focusNode,
  } = useGraphCamera({
    containerRef,
    displayData,
    selectedLeagues: filters.selectedLeagues,
    onSceneReadyState: markSceneReady,
  });

  const handleFitView = useCallback(() => {
    setSelectedNodeId(null);
    setSelectedLink(null);
    setIsCameraLocked(true);
    closeTransientSheets();
    fitView();
  }, [fitView, closeTransientSheets]);

  const handleSetSelectedLink = useCallback(
    (link: GraphLink | null) => {
      setSelectedLink(link);
      if (link) {
        closeTransientSheets();
      }
    },
    [closeTransientSheets]
  );

  const handleSearchSelect = useCallback(
    (node: GraphNode) => {
      setSearchQuery('');
      closeTransientSheets();

      if (selectedNodeId === node.id) {
        setSelectedNodeId(null);
        setIsCameraLocked(true);
      } else {
        setSelectedNodeId(node.id);
        setSelectedLink(null);
        setIsCameraLocked(true);
        focusNode(node, nodeById, displayData.links);
      }
    },
    [selectedNodeId, nodeById, displayData.links, focusNode, closeTransientSheets]
  );

  const hasActiveDetailSheet = Boolean(selectedNode || selectedLink);

  // Connection offline overlay
  if (!graphData || !graphData.nodes || graphData.nodes.length === 0) {
    return (
      <div className="w-full h-full relative bg-black font-sans">
        <div className="absolute top-6 left-6 max-md:top-[max(1rem,env(safe-area-inset-top))] max-md:left-4 z-55 select-none">
          <h1 className="text-lg font-bold text-[#EFEFEF] tracking-widest uppercase leading-none opacity-75">
            pulso
          </h1>
        </div>
        <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-neutral-400 font-mono text-xs select-none">
          <TriangleExclamationPoint className="w-6 h-6 text-red-500 mb-2" strokeWidth={1.75} aria-hidden="true" />
          <div className="tracking-widest uppercase text-neutral-200 mb-1 font-bold text-center">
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
      <div className="absolute top-6 left-6 max-md:top-[max(1rem,env(safe-area-inset-top))] max-md:left-4 z-55 pointer-events-none select-none max-md:max-w-[calc(100vw-11rem)]">
        <h1 className="text-lg max-md:text-base font-bold text-[#EFEFEF] tracking-widest uppercase leading-none opacity-80">
          pulso
        </h1>
        <p className="mt-1.5 max-md:mt-1 text-[10px] font-mono tabular-nums text-neutral-500 tracking-wide truncate">
          {visibleStats.emceeCount.toLocaleString()} emcees &middot;{' '}
          {visibleStats.battleCount.toLocaleString()} battles
        </p>
      </div>

      {/* Top-Center Desktop Search Bar + Mobile Expandable Search Overlay */}
      <SearchBar
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        results={filteredEmceesList}
        onSelect={handleSearchSelect}
        isMobileOpen={isMobileSearchOpen}
        onCloseMobile={handleCloseMobileSearch}
      />

      {/* Top-Right Unified Collapsible Control Dock (Desktop Dropdown + Mobile Bottom Sheet) */}
      <ControlDock
        activeTab={activeDockTab}
        onChangeTab={handleChangeDockTab}
        onOpenMobileSearch={handleOpenMobileSearch}
        filters={filters}
        filterActions={filterActions}
        availableLeagues={availableLeagues}
        availableYears={availableYears}
        availableMatchTypes={availableMatchTypes}
        config={config}
        isConfigModified={isModified}
        onUpdateConfig={updateConfig}
        onResetConfig={resetConfig}
      />

      {/* Node & Link Details Overlay (Desktop Flip Card + Mobile Peek/Expanded Bottom Sheet) */}
      <DetailOverlay
        selectedNode={selectedNode}
        selectedLink={selectedLink}
        setSelectedNodeId={setSelectedNodeId}
        setSelectedLink={handleSetSelectedLink}
        onSelectNode={handleSearchSelect}
        nodeStats={nodeStats}
        battleParticipants={battleParticipants}
        displayData={displayData}
        nodeById={nodeById}
        isCameraLocked={isCameraLocked}
        setIsCameraLocked={setIsCameraLocked}
      />

      {/* Bottom-Left Collapsible Map Legend (Desktop Panel + Mobile Bottom Tray) */}
      <Legend
        selectedFormats={filters.selectedFormats}
        selectedLeagues={filters.selectedLeagues}
        availableLeagues={availableLeagues}
        colorMode={config.colorMode}
        linkColorMode={config.linkColorMode}
        isMobileOpen={isMobileLegendOpen}
        onMobileOpenChange={handleMobileLegendOpenChange}
        hideMobileTrigger={hasActiveDetailSheet}
      />

      {/* Bottom-Right Fit View / Re-center Control (hidden on mobile while detail sheet is open) */}
      <div
        className={`absolute bottom-6 right-6 max-md:bottom-[max(1rem,env(safe-area-inset-bottom))] max-md:right-4 z-55 pointer-events-auto ${
          hasActiveDetailSheet ? 'max-md:hidden' : ''
        }`}
      >
        <button
          type="button"
          onClick={handleFitView}
          title="Reset camera to default main cluster view"
          aria-label="Reset camera to default main cluster view"
          className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 max-md:w-9 max-md:h-9 max-md:p-0 bg-[#0d0d0d]/85 backdrop-blur-sm border border-neutral-800/90 text-[10px] uppercase tracking-wider font-semibold text-neutral-400 hover:text-white hover:border-neutral-700 shadow-2xl rounded-none transition-colors cursor-pointer focus-visible:outline focus-visible:outline-neutral-500"
        >
          <Scan className="w-3.5 h-3.5 max-md:w-4 max-md:h-4 shrink-0" strokeWidth={2} aria-hidden="true" />
          <span className="max-md:hidden">Fit View</span>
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
        showLabels={config.showLabels}
        showNeighborLabels={config.showNeighborLabels}
        showLeagueLabels={config.showLeagueLabels}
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
        onEngineSettled={handleEngineSettled}
        nodeStats={nodeStats}
        highlightNodes={highlightNodes}
        highlightLinks={highlightLinks}
        isCameraLocked={isCameraLocked}
        showBackgroundLinks={config.showBackgroundLinks}
        handleSearchSelect={handleSearchSelect}
        setSelectedNodeId={setSelectedNodeId}
        setSelectedLink={handleSetSelectedLink}
      />
    </div>
  );
}
