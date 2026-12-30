import { RolePoints } from '../core/points';
import { TeamLogo } from '../core/team-logo';
import { RosterEntry } from './fantasy-team';

/** A player's points in a round. `games` = the games that counted (see the games cap). */
export interface PlayerRoundPoints extends RolePoints {
  games: number;
}

/** `roundPoints/{roundId}`: every player's points in a round, shared by all leagues. */
export interface RoundPoints {
  season: number;
  number: number;
  players: Record<string, PlayerRoundPoints>;
}

/** `playerTotals/{season}`: every player's points in the season, shared by all leagues. */
export interface PlayerTotals {
  season: number;
  /** The round numbers included, in order. */
  rounds: number[];
  players: Record<string, PlayerRoundPoints>;
}

/** A player on the roster a team was scored with, with the points for that role. */
export interface ScoredEntry extends RosterEntry {
  points: number;
  games: number;
}

export interface TeamRoundScore {
  points: number;
  /** Games played by the team's players, added up. */
  games: number;
  /** Which of the team's rosters was used. */
  source: 'rosterV1' | 'rosterV2';
  /** The roster as it was when first published; empty = not drafted. */
  roster: ScoredEntry[];
}

/** `leagues/{id}/roundScores/{roundId}`: every team's score in a round. */
export interface RoundScores {
  season: number;
  number: number;
  /** By team id. */
  teams: Record<string, TeamRoundScore>;
}

/** What a player has given one team: only rounds on its roster, and only the chosen role. */
export interface PlayerSum {
  points: number;
  games: number;
}

export interface StandingsRow {
  id: string;
  name: string;
  shortName: string;
  /** Missing if the team has none, or last published before v1.3.0. */
  logo?: TeamLogo | null;
  /** Teams with the same points share a rank. */
  rank: number;
  points: number;
  games: number;
  /** Points by round number. */
  rounds: Record<string, number>;
  /** Games played by round number; missing if last published before v0.7.0. */
  roundGames?: Record<string, number>;
  /** By player id, also those who have left the team; missing if last published before v0.8.0. */
  players?: Record<string, PlayerSum>;
}

/** `leagues/{id}/meta/standings`: the league table in 1 read. */
export interface Standings {
  season: number;
  /** The published round numbers, in order. */
  rounds: number[];
  teams: StandingsRow[];
}
