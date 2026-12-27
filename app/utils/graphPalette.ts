export const TEAM_NODE_COLORS = {
  duo: '#38bdf8',   // 2v2 (Sky Cyan)
  trio: '#a855f7',  // 3v3 (Purple)
  squad: '#f472b6', // 5v5 / 4+ (Pink / Magenta)
} as const;

export const LINK_PALETTE = {
  memberOf: '#0ea5e9',
  won: '#4ade80',
  lost: '#f87171',
  judged: '#eab308',
  promo: '#ec4899',
  tryout: '#3b82f6',
  neutral: '#6b7280',
  format2v2: '#a855f7',
  formatRoyalRumble: '#eab308',
  format3way: '#ec4899',
  formatTeam: '#3b82f6',
  formatHandicap: '#10b981',
} as const;

export function getTeamNodeColor(memberCount: number): string {
  if (memberCount === 3) return TEAM_NODE_COLORS.trio;
  if (memberCount >= 4) return TEAM_NODE_COLORS.squad;
  return TEAM_NODE_COLORS.duo;
}
