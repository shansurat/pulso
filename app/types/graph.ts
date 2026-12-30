export interface GraphNode {
  id: string;
  name: string;
  val: number;
  group?: string;
  hometown?: string | null;
  total_views?: number | null;
  avatar_url?: string | null;
  bio?: string | null;
  x?: number;
  y?: number;
  z?: number;
  /** Converged equilibrium coordinates preserved separately while animating unfurl/morph transitions. */
  targetX?: number;
  targetY?: number;
  targetZ?: number;
  battleCount?: number;
  primaryLeague?: string | null;
  memberIds?: string[];
  event_name?: string | null;
  year?: number | null;
  match_format?: string | null;
  match_type?: string | null;
  leagues?: string[] | null;
}

export interface GraphLink {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  source: string | any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  target: string | any;
  type: string;
  year?: number | null;
  match_type?: string | null;
  match_format?: string | null;
  battle_name?: string | null;
  view_count?: number | null;
  event_name?: string | null;
  battle_id?: string | null;
  winner?: string[] | null;
  leagues?: string[] | null;
}

export interface GraphData {
  nodes: GraphNode[];
  links: GraphLink[];
}

export interface LeagueOption {
  name: string;
  count: number;
}

export interface NodeStats {
  wins: number;
  losses: number;
  draws: number;
  total: number;
  winRate: number;
}
