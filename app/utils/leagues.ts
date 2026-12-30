export const UNASSIGNED_LEAGUE = 'Unassigned';

/**
 * Bright "starlight" foreground palette for league-colored NODES.
 * High luminance + saturation so spheres glow cleanly on pure black.
 */
const KNOWN_LEAGUE_COLORS: Record<string, string> = {
  'FlipTop Battle League': '#facc15',
  'Motus Battle League': '#38bdf8',
  'Kuwagagohan Battle League': '#34d399',
  'Bahay Katay Entertainment': '#fb923c',
  'Accents Battle League': '#f472b6',
  'Floodway Rap Battle League': '#bef264',
  'Word War': '#fb7185',
  'PULO Rap Battle League': '#2dd4bf',
  'Sunugan': '#fdba74',
  'RAPOLLO': '#c084fc',
  'ID-IO Collective': '#22d3ee',
  [UNASSIGNED_LEAGUE]: '#9ca3af',
};

/**
 * Deep, hue-shifted "mineral" background palette for league-colored LINKS.
 * Each entry is shifted in hue (~20-30deg), luminance, and chroma away from both its
 * node color and the Win Rate scale so spheres always pop in front of the filaments.
 */
const KNOWN_LEAGUE_LINK_COLORS: Record<string, string> = {
  'FlipTop Battle League': '#7a5532',
  'Motus Battle League': '#34539a',
  'Kuwagagohan Battle League': '#1a6670',
  'Bahay Katay Entertainment': '#843442',
  'Accents Battle League': '#653284',
  'Floodway Rap Battle League': '#326846',
  'Word War': '#752a52',
  'PULO Rap Battle League': '#215a7c',
  'Sunugan': '#7d4630',
  'RAPOLLO': '#4f3a88',
  'ID-IO Collective': '#225a72',
  [UNASSIGNED_LEAGUE]: '#46536a',
};

const SHORT_LEAGUE_LABELS: Record<string, string> = {
  'FlipTop Battle League': 'FLIPTOP',
  'Motus Battle League': 'MOTUS',
  'Kuwagagohan Battle League': 'KUWAGAGOHAN',
  'Bahay Katay Entertainment': 'BAHAY KATAY',
  'Accents Battle League': 'ACCENTS',
  'Floodway Rap Battle League': 'FLOODWAY',
  'PULO Rap Battle League': 'PULO',
  'Word War': 'WORD WAR',
  'RAPOLLO': 'RAPOLLO',
  'ID-IO Collective': 'ID-IO',
  'Sunugan': 'SUNUGAN',
};

/** Paired fallback palettes (same index = same league) for future leagues. */
const FALLBACK_PALETTE = [
  '#a3e635', '#f87171', '#5eead4', '#a78bfa', '#fbbf24',
  '#e879f9', '#7dd3fc', '#fda4af', '#86efac', '#fcd34d',
];
const FALLBACK_LINK_PALETTE = [
  '#46672a', '#7c3434', '#1f6b66', '#4c3f86', '#7a5a22',
  '#6e2f78', '#2c5a80', '#7a3a4c', '#2d6a44', '#76602a',
];

function fallbackIndex(normalized: string): number {
  let hash = 0;
  for (let i = 0; i < normalized.length; i++) {
    hash = (hash * 31 + normalized.charCodeAt(i)) >>> 0;
  }
  return hash % FALLBACK_PALETTE.length;
}

/** Bright node color for a league. */
export function getLeagueColor(leagueName?: string | null): string {
  const normalized = leagueName?.trim() || UNASSIGNED_LEAGUE;
  return KNOWN_LEAGUE_COLORS[normalized] ?? FALLBACK_PALETTE[fallbackIndex(normalized)];
}

/** Deep, hue-shifted link color for a league (separated from node colors). */
export function getLeagueLinkColor(leagueName?: string | null): string {
  const normalized = leagueName?.trim() || UNASSIGNED_LEAGUE;
  return (
    KNOWN_LEAGUE_LINK_COLORS[normalized] ?? FALLBACK_LINK_PALETTE[fallbackIndex(normalized)]
  );
}

export function formatShortLeagueLabel(leagueName?: string | null): string {
  const normalized = leagueName?.trim();
  if (!normalized || normalized === UNASSIGNED_LEAGUE) return '';
  if (SHORT_LEAGUE_LABELS[normalized]) {
    return SHORT_LEAGUE_LABELS[normalized];
  }
  return normalized
    .replace(/\s+(?:rap\s+)?battle\s+league$/i, '')
    .replace(/\s+entertainment$/i, '')
    .replace(/\s+collective$/i, '')
    .trim()
    .toUpperCase();
}

export function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
