'use client';

import React, { useCallback, useRef, useState } from 'react';
import { getTeamNodeColor } from '../utils/graphPalette';
import { useDismissableOverlay } from '../hooks/useDismissableOverlay';
import { useMediaQuery } from '../hooks/useMediaQuery';
import type { GraphLink, GraphNode, NodeStats } from '../types/graph';
import { useNodeProfile } from './detail-overlay/useNodeProfile';
import { BattleDetailView } from './detail-overlay/BattleDetailView';
import { LinkDetailView } from './detail-overlay/LinkDetailView';
import { NodeDetailView } from './detail-overlay/NodeDetailView';

interface DetailOverlayProps {
  selectedNode: GraphNode | null;
  selectedLink: GraphLink | null;
  setSelectedNodeId: (id: string | null) => void;
  setSelectedLink: (link: GraphLink | null) => void;
  onSelectNode: (node: GraphNode) => void;
  nodeStats: Record<string, NodeStats>;
  battleParticipants: GraphNode[];
  displayData: { nodes: GraphNode[]; links: GraphLink[] };
  nodeById?: Map<string, GraphNode>;
  isCameraLocked: boolean;
  setIsCameraLocked: (locked: boolean) => void;
}

function DetailOverlayComponent({
  selectedNode,
  selectedLink,
  setSelectedNodeId,
  setSelectedLink,
  onSelectNode,
  nodeStats,
  battleParticipants,
  displayData,
  nodeById,
  isCameraLocked,
  setIsCameraLocked,
}: DetailOverlayProps) {
  // Keyed by selectedNode.id so switching nodes automatically resets without setState in useEffect
  const [failedAvatarId, setFailedAvatarId] = useState<string | null>(null);
  const [flippedNodeId, setFlippedNodeId] = useState<string | null>(null);
  const [expandedBioNodeId, setExpandedBioNodeId] = useState<string | null>(null);
  const [expandedMobileNodeId, setExpandedMobileNodeId] = useState<string | null>(null);
  const touchStartYRef = useRef<number | null>(null);

  const isDesktop = useMediaQuery('(min-width: 768px)', true);

  const handleDismissAll = useCallback(() => {
    setSelectedNodeId(null);
    setSelectedLink(null);
    setIsCameraLocked(true);
  }, [setSelectedNodeId, setSelectedLink, setIsCameraLocked]);

  useDismissableOverlay({
    isOpen: Boolean(selectedNode || selectedLink),
    onDismiss: handleDismissAll,
    dismissOnEscape: true,
  });

  const hasHeroPortrait = Boolean(
    selectedNode &&
      selectedNode.group === 'Emcee' &&
      selectedNode.avatar_url &&
      failedAvatarId !== selectedNode.id
  );

  const {
    teamMembers,
    nodeProfile,
    linkEndpoints,
    battleWinnerId,
    cleanBio,
    hasBackContent,
    backTriggerLabel,
    subtitleParts,
  } = useNodeProfile({
    selectedNode,
    selectedLink,
    displayData,
    nodeById,
    hasHeroPortrait,
  });

  const handleCloseNode = useCallback(() => {
    setSelectedNodeId(null);
    setIsCameraLocked(true);
  }, [setSelectedNodeId, setIsCameraLocked]);

  const handleCloseLink = useCallback(() => {
    setSelectedLink(null);
  }, [setSelectedLink]);

  const handleToggleLock = useCallback(() => {
    setIsCameraLocked(!isCameraLocked);
  }, [isCameraLocked, setIsCameraLocked]);

  const handleSelectBattleLink = useCallback(
    (link: GraphLink) => {
      setSelectedLink(link);
      setSelectedNodeId(null);
    },
    [setSelectedLink, setSelectedNodeId]
  );

  const handleTouchStart = useCallback((ev: React.TouchEvent) => {
    touchStartYRef.current = ev.touches[0]?.clientY ?? null;
  }, []);

  const handleDismissableTouchEnd = useCallback(
    (ev: React.TouchEvent, onDismiss: () => void) => {
      const startY = touchStartYRef.current;
      touchStartYRef.current = null;
      if (startY === null) return;
      const endY = ev.changedTouches[0]?.clientY ?? startY;
      if (endY - startY > 40) onDismiss();
    },
    []
  );

  if (selectedLink) {
    return (
      <LinkDetailView
        link={selectedLink}
        sourceNode={linkEndpoints.sourceNode}
        targetNode={linkEndpoints.targetNode}
        participants={battleParticipants}
        winnerId={battleWinnerId}
        isDesktop={isDesktop}
        onClose={handleCloseLink}
        onSelectNode={onSelectNode}
        onTouchStart={handleTouchStart}
        onTouchEnd={(ev) => handleDismissableTouchEnd(ev, handleCloseLink)}
      />
    );
  }

  if (!selectedNode) return null;

  if (selectedNode.group === 'Battle') {
    return (
      <BattleDetailView
        battleNode={selectedNode}
        participants={battleParticipants}
        winnerId={battleWinnerId}
        isDesktop={isDesktop}
        isCameraLocked={isCameraLocked}
        onToggleLock={handleToggleLock}
        onClose={handleCloseNode}
        onSelectNode={onSelectNode}
        onTouchStart={handleTouchStart}
        onTouchEnd={(ev) => handleDismissableTouchEnd(ev, handleCloseNode)}
      />
    );
  }

  const activeStats = nodeStats[selectedNode.id];
  const teamMemberCount = selectedNode.group === 'Team' ? (selectedNode.memberIds?.length ?? 0) : 0;
  const teamColor = selectedNode.group === 'Team' ? getTeamNodeColor(teamMemberCount) : null;
  const isBioExpanded = expandedBioNodeId === selectedNode.id;
  const isFlipped = hasBackContent && flippedNodeId === selectedNode.id;
  const isMobileExpandable = Boolean(hasBackContent || hasHeroPortrait);
  const isMobileExpanded = isMobileExpandable && expandedMobileNodeId === selectedNode.id;

  const handleNodeSheetTouchEnd = (ev: React.TouchEvent) => {
    const startY = touchStartYRef.current;
    touchStartYRef.current = null;
    if (startY === null) return;
    const endY = ev.changedTouches[0]?.clientY ?? startY;
    const deltaY = endY - startY;

    if (deltaY < -36 && isMobileExpandable && !isMobileExpanded) {
      setExpandedMobileNodeId(selectedNode.id);
    } else if (deltaY > 40) {
      if (isMobileExpanded) {
        setExpandedMobileNodeId(null);
      } else {
        handleCloseNode();
      }
    }
  };

  return (
    <NodeDetailView
      node={selectedNode}
      activeStats={activeStats}
      teamMemberCount={teamMemberCount}
      teamColor={teamColor}
      hasHeroPortrait={hasHeroPortrait}
      subtitleParts={subtitleParts}
      cleanBio={cleanBio}
      isBioExpanded={isBioExpanded}
      onToggleBio={() => setExpandedBioNodeId(isBioExpanded ? null : selectedNode.id)}
      nodeProfile={nodeProfile}
      teamMembers={teamMembers}
      hasBackContent={hasBackContent}
      backTriggerLabel={backTriggerLabel}
      isDesktop={isDesktop}
      isFlipped={isFlipped}
      onFlip={(flipped) => setFlippedNodeId(flipped ? selectedNode.id : null)}
      isMobileExpandable={isMobileExpandable}
      isMobileExpanded={isMobileExpanded}
      onMobileExpandedChange={(expanded) =>
        setExpandedMobileNodeId(expanded ? selectedNode.id : null)
      }
      isCameraLocked={isCameraLocked}
      onToggleLock={handleToggleLock}
      onClose={handleCloseNode}
      onAvatarError={() => setFailedAvatarId(selectedNode.id)}
      onSelectNode={onSelectNode}
      onSelectLink={handleSelectBattleLink}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleNodeSheetTouchEnd}
    />
  );
}

export const DetailOverlay = React.memo(DetailOverlayComponent);
