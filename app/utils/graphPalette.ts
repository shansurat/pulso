export const TEAM_NODE_COLORS = {
  duo: '#38bdf8',   // 2v2 (Sky Cyan)
  trio: '#a855f7',  // 3v3 (Purple)
  squad: '#f472b6', // 5v5 / 4+ (Pink / Magenta)
} as const;

/**
 * Ambient (unselected) link palette: deep, desaturated "architectural" register
 * deliberately kept away from every vivid node hue (league, win rate, team, battle).
 */
export const LINK_PALETTE = {
  memberOf: '#4f6b8a',
  won: '#2f7059',
  lost: '#843f4b',
  judged: '#6b648f',
  promo: '#8a4a6e',
  tryout: '#3d6e7d',
  neutral: '#4b5869',
  format2v2: '#5f5291',
  formatRoyalRumble: '#7d5f3b',
  format3way: '#824669',
  formatTeam: '#376182',
  formatHandicap: '#326b62',
} as const;

/** Vivid feedback palette for links inside an active selection (background is dimmed). */
export const SELECTED_LINK_PALETTE = {
  memberOf: '#38bdf8',
  won: '#4ade80',
  lost: '#f87171',
  neutral: '#ffffff',
} as const;

export function getTeamNodeColor(memberCount: number): string {
  if (memberCount === 3) return TEAM_NODE_COLORS.trio;
  if (memberCount >= 4) return TEAM_NODE_COLORS.squad;
  return TEAM_NODE_COLORS.duo;
}
