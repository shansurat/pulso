export const TEAM_NODE_COLORS = {
  duo: '#38bdf8',   // 2v2 (Sky Cyan)
  trio: '#a855f7',  // 3v3 (Purple)
  squad: '#f472b6', // 5v5 / 4+ (Pink / Magenta)
} as const;

export function getTeamNodeColor(memberCount: number): string {
  if (memberCount === 3) return TEAM_NODE_COLORS.trio;
  if (memberCount >= 4) return TEAM_NODE_COLORS.squad;
  return TEAM_NODE_COLORS.duo;
}
