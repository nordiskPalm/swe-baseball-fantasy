import { BATTING_STATS, PITCHING_STATS, Scoring } from '../models/scoring';
import { StatLine } from '../models/stats';

/** Pure calculation of points from raw stats. No Firebase here. */

/** Points by role: a fantasy team only gets the ones for the role it plays the player in. */
export interface RolePoints {
  batting: number;
  pitching: number;
}

/** Removes floating point noise such as 0.30000000000000004. */
export function tidy(points: number): number {
  return Math.round(points * 1000) / 1000 || 0; // `|| 0` also turns -0 into 0.
}

/** One player's points in one game. */
export function statPoints(line: Pick<StatLine, 'batting' | 'pitching'>, s: Scoring): RolePoints {
  return {
    batting: tidy(BATTING_STATS.reduce((sum, k) => sum + line.batting[k] * s.batting[k], 0)),
    pitching: tidy(PITCHING_STATS.reduce((sum, k) => sum + line.pitching[k] * s.pitching[k], 0)),
  };
}
