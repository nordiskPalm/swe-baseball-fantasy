/**
 * `players/{playerId}`. The id is the stats site's `player_id`, the same on all its pages, so
 * imports update in place. Names are not unique: never match players by name.
 */
export interface Player {
  id: string;
  /** First and last name, for lists and search. */
  name: string;
  firstName: string;
  lastName: string;
  clubId: string;
  /** Fielding positions such as `P` or `SS`. Display and filters only, never limits picks. */
  positions: string[];
  jersey: number | null;
  /** Players are never deleted, only deactivated, because stats reference them. */
  active: boolean;
  /** `S` = both sides. */
  bats: 'R' | 'L' | 'S';
  throws: 'R' | 'L';
  /** The player's page on the stats site. */
  sourceUrl: string;
}

/** The role a user picks a player for on a fantasy roster: pitching or batting stats. */
export type FantasyRole = 'P' | 'B';
