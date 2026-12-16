/**
 * `config/scoring`: the point value of each stat, shared by all leagues.
 * Set by the platform admin; the same shape is checked in firestore.rules.
 */
export const BATTING_STATS = [
  'single',
  'double',
  'triple',
  'homeRun',
  'run',
  'rbi',
  'walk',
  'stolenBase',
  'strikeout',
] as const;

/** `out` = points per out recorded (3 outs = 1 inning). */
export const PITCHING_STATS = ['out', 'strikeout', 'earnedRun', 'win', 'save'] as const;

export type BattingStat = (typeof BATTING_STATS)[number];
export type PitchingStat = (typeof PITCHING_STATS)[number];

export interface Scoring {
  batting: Record<BattingStat, number>;
  pitching: Record<PitchingStat, number>;
  /** Only a player's first N games in a round count; null = off. */
  gamesCapPerRound: number | null;
}
