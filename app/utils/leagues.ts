export const UNASSIGNED_LEAGUE = 'Unassigned';

const KNOWN_LEAGUE_COLORS: Record<string, string> = {
  'FlipTop Battle League': '#eab308',
  'Kuwagagohan Battle League': '#10b981',
  'Motus Battle League': '#38bdf8',
  'Accents Battle League': '#ec4899',
  'Sunugan': '#f97316',
  'RAPOLLO': '#a855f7',
  'ID-IO Collective': '#06b6d4',
  [UNASSIGNED_LEAGUE]: '#6b7280',
};

const FALLBACK_PALETTE = ['#84cc16', '#f43f5e', '#14b8a6', '#8b5cf6', '#f59e0b'];

export function getLeagueColor(leagueName?: string | null): string {
  const normalized = leagueName?.trim() || UNASSIGNED_LEAGUE;
  if (KNOWN_LEAGUE_COLORS[normalized]) {
    return KNOWN_LEAGUE_COLORS[normalized];
  }

  let hash = 0;
  for (let i = 0; i < normalized.length; i++) {
    hash = (hash * 31 + normalized.charCodeAt(i)) >>> 0;
  }
  return FALLBACK_PALETTE[hash % FALLBACK_PALETTE.length];
}

export function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
