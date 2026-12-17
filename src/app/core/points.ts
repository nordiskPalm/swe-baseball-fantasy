import { RosterEntry } from '../models/fantasy-team';
import { PlayerRoundPoints, RoundScores, StandingsRow, TeamRoundScore } from '../models/scores';
import { BATTING_STATS, PITCHING_STATS, Scoring } from '../models/scoring';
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
  teams: Pick<TeamWithId, 'id' | 'name' | 'shortName'>[],
  rounds: RoundScores[],
): StandingsRow[] {
  const rows = teams.map(({ id, name, shortName }) => {
    const row: StandingsRow = { id, name, shortName, rank: 0, points: 0, games: 0, rounds: {} };
    for (const round of rounds) {
      const score = round.teams[id];
      if (!score) continue; // Joined after the round.
      row.points = tidy(row.points + score.points);
      row.games += score.games;
      row.rounds[round.number] = score.points;
    }
    return row;
  });
  rows.sort((a, b) => b.points - a.points || a.name.localeCompare(b.name, 'sv'));
  rows.forEach((row, i) => {
    const above = rows[i - 1];
    row.rank = above && above.points === row.points ? above.rank : i + 1;
  });
  return rows;
}
