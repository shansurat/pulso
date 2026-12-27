import React from 'react';

export const formatViews = (views: number | null | undefined) => {
  if (!views) return '0';
  if (views >= 1000000) return `${(views / 1000000).toFixed(1)}M`;
  if (views >= 1000) return `${(views / 1000).toFixed(0)}K`;
  return views.toLocaleString();
};

export const MATCH_FORMAT_LABELS: Record<string, string> = {
  '1v1': '1v1',
  '2v2': '2v2',
  '3v3': '3v3',
  '5v5': '5v5',
  '3way': '3-Way',
  royal_rumble: 'Royal Rumble',
  handicap: 'Handicap',
};

export const ALL_MATCH_FORMATS = Object.keys(MATCH_FORMAT_LABELS);

export const MATCH_TYPE_LABELS: Record<string, string> = {
  regular: 'Regular Battle',
  tournament: 'Tournament',
  non_tournament_judged: 'Judged',
  promo: 'Promo',
  tryout: 'Tryout',
  other: 'Other',
};

export const formatMatchFormat = (format: string | null | undefined): string => {
  if (!format) return '';
  return MATCH_FORMAT_LABELS[format] ?? format.replaceAll('_', ' ');
};

export const formatMatchType = (type: string | null | undefined): string => {
  if (!type) return '';
  return MATCH_TYPE_LABELS[type] ?? type.replaceAll('_', ' ');
};

export const getTeamTierLabel = (memberCount: number): string => {
  if (memberCount === 2) return 'Duo';
  if (memberCount === 3) return 'Trio';
  if (memberCount >= 4) return 'Squad';
  return 'Team';
};

export const stripMarkdown = (text: string | null | undefined): string => {
  if (!text) return '';
  return text
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/(`{1,3})([^`]+)\1/g, '$2')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(\*|_)(.*?)\1/g, '$2')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s?/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
};

export const escapeHtml = (text: string): string =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

export const formatSeparators = (text: string) => {
  if (!text) return '';
  // Normalize " & " before HTML escaping so team separators stay "/" rather than "&amp;"
  const normalized = escapeHtml(text.replaceAll(' & ', ' / '));

  let formatted = normalized
    .split(' / ')
    .join(' <span style="color: #737373; font-weight: 300; margin: 0 4px;">/</span> ');

  formatted = formatted.replace(
    /\s+(?:vs|v\.?s\.?|versus)\s+/i,
    ' <span style="color: #737373; font-weight: 500; font-style: italic; text-transform: lowercase; margin: 0 4px;">vs</span> '
  );

  return formatted;
};

export const renderStyledName = (
  text: string,
  separatorClassName = 'text-neutral-500/60'
) => {
  if (!text) return null;
  // Replace " & " with " / "
  const cleanText = text.replaceAll(' & ', ' / ');
  
  // Split by " vs " or " vs. " (case-insensitive)
  const battleParts = cleanText.split(/\s+(?:vs|v\.?s\.?|versus)\s+/i);
  
  return (
    <>
      {battleParts.map((battlePart, bIdx) => {
        // Split each part by " / "
        const teamParts = battlePart.split(' / ');
        return (
          <span key={bIdx}>
            {teamParts.map((name, tIdx) => (
              <span key={tIdx}>
                <span className="whitespace-nowrap">{name}</span>
                {tIdx < teamParts.length - 1 && (
                  <span className={`${separatorClassName} font-light mx-1`}>/</span>
                )}
              </span>
            ))}
            {bIdx < battleParts.length - 1 && (
              <span className={`${separatorClassName} font-medium italic lowercase mx-1.5`}>vs</span>
            )}
          </span>
        );
      })}
    </>
  );
};
