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
  'hitByPitch',
  'stolenBase',
  'caughtStealing',
  'strikeout',
  'groundedIntoDoublePlay',
] as const;

/** `out` = points per out recorded (3 outs = 1 inning). */
export const PITCHING_STATS = [
  'out',
  'strikeout',
  'win',
  'save',
  'loss',
  'earnedRun',
  'hitAllowed',
  'walkIssued',
  'hitBatter',
] as const;

export type BattingStat = (typeof BATTING_STATS)[number];
export type PitchingStat = (typeof PITCHING_STATS)[number];

export interface Scoring {
  batting: Record<BattingStat, number>;
  pitching: Record<PitchingStat, number>;
  /** Only a player's first N games in a round count; null = off. */
  gamesCapPerRound: number | null;
}

/** The cheat sheet on the scoring page: suggested values, also in docs/rules.md. */
export const DEFAULT_SCORING: Pick<Scoring, 'batting' | 'pitching'> = {
  batting: {
    single: 1,
    double: 2,
    triple: 3,
    homeRun: 4,
    run: 1,
    rbi: 1,
    walk: 1,
    hitByPitch: 1,
    stolenBase: 1,
    caughtStealing: -1,
    strikeout: -1,
    groundedIntoDoublePlay: -1,
  },
  pitching: {
    out: 1,
    strikeout: 1,
    win: 4,
    save: 3,
    loss: -2,
    earnedRun: -2,
    hitAllowed: -1,
    walkIssued: -1,
    hitBatter: -1,
  },
};
