import { RosterEntry } from '../models/fantasy-team';
import {
  PlayerRoundPoints,
  PlayerSum,
  PlayerTotals,
  RoundPoints,
  RoundScores,
  Standings,
  StandingsRow,
  TeamRoundScore,
} from '../models/scores';
import { BATTING_STATS, PITCHING_STATS, Scoring } from '../models/scoring';
import { Game } from '../models/game';
import { StatLine } from '../models/stats';
import { TeamWithId, rolesComplete } from './roster';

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

/**
 * Every player's points in a round. `games` are the round's games with stats, by start
 * time: with a games cap, only a player's first N of them count.
 */
export function playerRoundPoints(
  games: StatLine[][],
  scoring: Scoring,
): Record<string, PlayerRoundPoints> {
  const players: Record<string, PlayerRoundPoints> = {};
  for (const lines of games) {
    for (const line of lines) {
      const sum = (players[line.playerId] ??= { batting: 0, pitching: 0, games: 0 });
      if (scoring.gamesCapPerRound !== null && sum.games >= scoring.gamesCapPerRound) continue;
      const points = statPoints(line, scoring);
      sum.batting = tidy(sum.batting + points.batting);
      sum.pitching = tidy(sum.pitching + points.pitching);
      sum.games += 1;
    }
  }
  return players;
}

/** Hitting and pitching together. A fantasy team only gets the points for one of them. */
export function totalPoints(points: RolePoints): number {
  return tidy(points.batting + points.pitching);
}

/** Every player's points in a season, summed from all its rounds. */
export function seasonTotals(season: number, rounds: RoundPoints[]): PlayerTotals {
  const inOrder = [...rounds].sort((a, b) => a.number - b.number);
  const players: PlayerTotals['players'] = {};
  for (const round of inOrder) {
    for (const [id, p] of Object.entries(round.players)) {
      const sum = (players[id] ??= { batting: 0, pitching: 0, games: 0 });
      sum.batting = tidy(sum.batting + p.batting);
      sum.pitching = tidy(sum.pitching + p.pitching);
      sum.games += p.games;
    }
  }
  return { season, rounds: inOrder.map((r) => r.number), players };
}

export interface LeaderboardRow {
  playerId: string;
  /** Players with the same points share a rank. */
  rank: number;
  points: number;
  games: number;
}

/**
 * The players with the most batting or pitching points, at most `size`. Only those above 0,
 * so someone who never pitched is not on the pitching list. Ties: fewer games first, then name.
 */
export function leaderboard(
  players: Record<string, PlayerRoundPoints>,
  kind: keyof RolePoints,
  size: number,
  nameOf: (playerId: string) => string,
): LeaderboardRow[] {
  const rows = Object.entries(players)
    .filter(([, p]) => p[kind] > 0)
    .map(([playerId, p]) => ({ playerId, rank: 0, points: p[kind], games: p.games }))
    .sort(
      (a, b) =>
        b.points - a.points ||
        a.games - b.games ||
        nameOf(a.playerId).localeCompare(nameOf(b.playerId), 'sv'),
    );
  return setRanks(rows).slice(0, size);
}

/** Ranks rows that are in order; the same points give the same rank (1, 2, 2, 4). */
function setRanks<T extends { rank: number; points: number }>(rows: T[]): T[] {
  rows.forEach((row, i) => {
    const above = rows[i - 1];
    row.rank = above && above.points === row.points ? above.rank : i + 1;
  });
  return rows;
}

/** The roster that counts in a round: the one after transfers from `transferRound` on. */
export function rosterForRound(
  team: Pick<TeamWithId, 'rosterV1' | 'rosterV2'>,
  round: number,
  transferRound: number | null,
): Pick<TeamRoundScore, 'source'> & { roster: RosterEntry[] } {
  return team.rosterV2 && transferRound !== null && round >= transferRound
    ? { source: 'rosterV2', roster: team.rosterV2 }
    : { source: 'rosterV1', roster: team.rosterV1 ?? [] };
}

/**
 * A team's score in a round. `saved` is its score from an earlier publish: its roster is
 * used again, so later roster changes don't change past rounds. Not if it was incomplete,
 * or if the other roster counts now because `transferRound` changed.
 */
export function teamRoundScore(
  team: Pick<TeamWithId, 'rosterV1' | 'rosterV2'>,
  round: number,
  transferRound: number | null,
  players: Record<string, PlayerRoundPoints>,
  saved?: TeamRoundScore,
): TeamRoundScore {
  const now = rosterForRound(team, round, transferRound);
  const keep = !!saved && saved.source === now.source && rolesComplete(saved.roster);
  const roster = (keep ? saved.roster : now.roster).map(({ playerId, role }) => {
    const p = players[playerId];
    // Without a role the player doesn't score.
    const points = !p || !role ? 0 : role === 'P' ? p.pitching : p.batting;
    return { playerId, role, points, games: p?.games ?? 0 };
  });
  return {
    points: tidy(roster.reduce((sum, e) => sum + e.points, 0)),
    games: roster.reduce((sum, e) => sum + e.games, 0),
    source: now.source,
    roster,
  };
}

/** The league table from every published round: most points first, then by name. */
export function standingsRows(
  teams: Pick<TeamWithId, 'id' | 'name' | 'shortName' | 'logo'>[],
  rounds: RoundScores[],
): StandingsRow[] {
  const rows = teams.map(({ id, name, shortName, logo }) => {
    const roundGames: Record<string, number> = {};
    const players: Record<string, PlayerSum> = {};
    const row: StandingsRow = {
      ...{ id, name, shortName, rank: 0, points: 0, games: 0, rounds: {}, roundGames, players },
      ...(logo && { logo }),
    };
    for (const round of rounds) {
      const score = round.teams[id];
      if (!score) continue; // Joined after the round.
      row.points = tidy(row.points + score.points);
      row.games += score.games;
      row.rounds[round.number] = score.points;
      roundGames[round.number] = score.games;
      for (const entry of score.roster) {
        const sum = (players[entry.playerId] ??= { points: 0, games: 0 });
        sum.points = tidy(sum.points + entry.points);
        sum.games += entry.games;
      }
    }
    return row;
  });
  rows.sort((a, b) => b.points - a.points || a.name.localeCompare(b.name, 'sv'));
  return setRanks(rows);
}

/**
 * The league table to show: the saved standings, with today's team names. Teams that joined
 * after the last publish are not in them yet, and get 0 points.
 */
export function seasonTable(
  teams: Pick<TeamWithId, 'id' | 'name' | 'shortName' | 'logo'>[],
  standings: Standings | null,
): StandingsRow[] {
  const saved = new Map(standings?.teams.map((r) => [r.id, r]));
  const rows = teams.map(({ id, name, shortName, logo }) => ({
    ...(saved.get(id) ?? { points: 0, games: 0, rounds: {} }),
    ...{ id, name, shortName, logo, rank: 0 },
  }));
  rows.sort((a, b) => b.points - a.points || a.name.localeCompare(b.name, 'sv'));
  return setRanks(rows);
}

/** The table as it was before a round. */
export function tableBefore(rows: StandingsRow[], round: number): StandingsRow[] {
  const before = rows.map((row) => ({
    ...row,
    points: tidy(row.points - (row.rounds[round] ?? 0)),
    games: row.games - (row.roundGames?.[round] ?? 0),
  }));
  before.sort((a, b) => b.points - a.points || a.name.localeCompare(b.name, 'sv'));
  return setRanks(before);
}

/**
 * How many places each team has climbed (or fallen, below 0) since the round before the
 * latest one, by team id. Empty until two rounds are published.
 */
export function rankMoves(rows: StandingsRow[], rounds: number[]): Record<string, number> {
  if (rounds.length < 2) return {};
  const before = tableBefore(rows, Math.max(...rounds));
  const ranks = new Map(before.map((r) => [r.id, r.rank]));
  return Object.fromEntries(rows.map((r) => [r.id, ranks.get(r.id)! - r.rank]));
}

/** A game with its stats. */
export interface GameWithStats {
  game: Game;
  lines: StatLine[];
}

/** One player's game: the stats and their points. */
export interface PlayerGame {
  game: Game;
  line: StatLine;
  /** null = the point values are not complete. */
  points: RolePoints | null;
  /** False if it was over the games cap. */
  counted: boolean;
}

/** A player's games in a round, by start time. */
export function playerGames(
  playerId: string,
  games: GameWithStats[],
  scoring: Scoring | null,
): PlayerGame[] {
  const cap = scoring?.gamesCapPerRound ?? null;
  return games
    .flatMap(({ game, lines }) => {
      const line = lines.find((l) => l.playerId === playerId);
      return line ? [{ game, line }] : [];
    })
    .map(({ game, line }, i) => ({
      ...{ game, line },
      points: scoring && statPoints(line, scoring),
      counted: cap === null || i < cap,
    }));
}
