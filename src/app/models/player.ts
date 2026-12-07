/** `players/{playerId}`. The id is `{clubId}-{slug of name}`, so re-imports update in place. */
export interface Player {
  id: string;
  name: string;
  clubId: string;
  /** Fielding positions such as `P` or `SS`. Display and filters only, never limits picks. */
  positions: string[];
  jersey: number | null;
  /** Players are never deleted, only deactivated, because stats reference them. */
  active: boolean;
}

/** The role a user picks a player for on a fantasy roster: pitching or batting stats. */
export type FantasyRole = 'P' | 'B';
