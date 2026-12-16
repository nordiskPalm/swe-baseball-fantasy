import { BattingStat, PitchingStat } from './scoring';

/**
 * A player's raw stats in one game, without points. The stats that score have the same
 * names as in `config/scoring`.
 */
export interface StatLine {
  playerId: string;
  batting: Record<BattingStat | 'atBat', number>;
  /** `out` = outs recorded: 5⅓ innings = 16. */
  pitching: Record<PitchingStat, number>;
}
