import { DEFAULT_SCORING, Scoring } from '../models/scoring';
import { PlayerRoundPoints, RoundScores, TeamRoundScore } from '../models/scores';
import { StatLine } from '../models/stats';
import {
  leaderboard,
  playerRoundPoints,
  rankMoves,
  rosterForRound,
  seasonTable,
  seasonTotals,
  standingsRows,
  statPoints,
  tableBefore,
  teamRoundScore,
  tidy,
  totalPoints,
} from './points';
import { checkStatRows } from './stats-import';

const scoring: Scoring = { ...DEFAULT_SCORING, gamesCapPerRound: null };

describe('statPoints', () => {
  it('matches a game calculated by hand with the default values', () => {
    const [line] = checkStatRows(
      [
        {
          playerId: 'p',
          values: {
            // 1 single (1) + 1 double (2) + 1 home run (4) + 2 R (2) + 3 RBI (3) + 1 BB (1)
            // + 1 HBP (1) + 1 SB (1) - 1 CS - 2 SO - 1 GDP = 11
            ...{ AB: '6', H: '3', '2B': '1', HR: '1', R: '2', RBI: '3', BB: '1', HBP: '1' },
            ...{ SB: '1', CS: '1', SO: '2', GDP: '1' },
            // 19 outs (19) + 7 K (7) + W (4) - 2 ER (4) - 5 HA - 2 BBA - 1 HB = 18
            ...{ IP: '6.1', K: '7', W: '1', ER: '2', HA: '5', BBA: '2', HB: '1' },
          },
        },
      ],
      [],
      [],
    ).lines;
    expect(statPoints(line, scoring)).toEqual({ batting: 11, pitching: 18 });
  });

  it('has no floating point noise', () => {
    expect(tidy(0.1 + 0.2)).toBe(0.3);
    expect(Object.is(tidy(-0), 0)).toBe(true);
  });
});

/** A line worth `batting` runs and `pitching` outs, so 1 point each. */
const line = (playerId: string, batting: number, pitching = 0): StatLine =>
  checkStatRows([{ playerId, values: { R: `${batting}`, IP: `${pitching}.0` } }], [], []).lines[0];

describe('playerRoundPoints', () => {
  it('adds up games, also both of a doubleheader, with batting and pitching apart', () => {
    const games = [[line('a', 2, 1), line('b', 1)], [line('a', 3)]];
    expect(playerRoundPoints(games, scoring)).toEqual({
      a: { batting: 5, pitching: 3, games: 2 },
      b: { batting: 1, pitching: 0, games: 1 },
    });
  });

  it("counts only a player's first games under the cap", () => {
    const games = [[line('b', 1)], [line('a', 2)], [line('a', 3), line('b', 4)], [line('a', 9)]];
    const capped = playerRoundPoints(games, { ...scoring, gamesCapPerRound: 2 });
    expect(capped).toEqual({
      a: { batting: 5, pitching: 0, games: 2 },
      b: { batting: 5, pitching: 0, games: 2 },
    });
  });
});

describe('team scores', () => {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
  const roster = (roles: string, playerIds = ids) =>
    playerIds.map((playerId, i) => ({
      playerId,
      role: roles[i] === '-' ? null : (roles[i] as 'P' | 'B'),
    }));
  const players: Record<string, PlayerRoundPoints> = {
    a: { batting: 5, pitching: 3, games: 2 },
    c: { batting: 4, pitching: 10, games: 1 },
    g: { batting: 100, pitching: 100, games: 1 },
  };
  const team = { rosterV1: roster('PPBBBB'), rosterV2: null };

  it('scores a two-way player only for the chosen role', () => {
    const score = teamRoundScore(team, 1, null, players);
    expect(score).toMatchObject({ points: 7, games: 3, source: 'rosterV1' }); // a 3 (P) + c 4 (B)
    expect(score.roster[0]).toEqual({ playerId: 'a', role: 'P', points: 3, games: 2 });
    expect(score.roster[1]).toEqual({ playerId: 'b', role: 'P', points: 0, games: 0 });
  });

  it('a player without a role, or a team without a roster, gets 0', () => {
    expect(teamRoundScore({ ...team, rosterV1: roster('------') }, 1, null, players).points).toBe(
      0,
    );
    expect(teamRoundScore({ rosterV1: null, rosterV2: null }, 1, null, players)).toEqual({
      points: 0,
      games: 0,
      source: 'rosterV1',
      roster: [],
    });
  });

  it('uses the roster after transfers from the transfer round on', () => {
    const after = { ...team, rosterV2: roster('PPBBBB', ['g', 'b', 'c', 'd', 'e', 'f']) };
    expect(rosterForRound(after, 4, 5).source).toBe('rosterV1');
    expect(rosterForRound(after, 5, 5).source).toBe('rosterV2');
    expect(rosterForRound(after, 9, null).source).toBe('rosterV1');
    expect(rosterForRound(team, 5, 5).source).toBe('rosterV1'); // Made no transfers.
    expect(teamRoundScore(after, 5, 5, players).points).toBe(104);
  });

  it('keeps the saved roster when publishing again, with new points', () => {
    const saved = teamRoundScore(team, 1, null, players);
    const swapped = { ...team, rosterV1: roster('BBPPBB') };
    const corrected = { ...players, a: { batting: 5, pitching: 8, games: 2 } };
    expect(teamRoundScore(swapped, 1, null, players, saved)).toEqual(saved);
    expect(teamRoundScore(swapped, 1, null, corrected, saved).points).toBe(12);
    // Without the saved one (today's rosters): a 5 (B) + c 10 (P).
    expect(teamRoundScore(swapped, 1, null, players).points).toBe(15);
  });

  it('does not keep a saved roster that was incomplete or is the wrong one now', () => {
    const unset = teamRoundScore({ ...team, rosterV1: roster('------') }, 1, null, players);
    expect(teamRoundScore(team, 1, null, players, unset).points).toBe(7);
    const saved = teamRoundScore(team, 5, null, players);
    const after = { ...team, rosterV2: roster('PPBBBB', ['g', 'b', 'c', 'd', 'e', 'f']) };
    expect(teamRoundScore(after, 5, 5, players, saved).points).toBe(104);
  });
});

describe('standingsRows', () => {
  const score = (points: number): TeamRoundScore => ({
    points,
    games: 2,
    source: 'rosterV1',
    roster: [],
  });
  const round = (number: number, teams: Record<string, number>): RoundScores => ({
    season: 2027,
    number,
    teams: Object.fromEntries(Object.entries(teams).map(([id, p]) => [id, score(p)])),
  });
  const team = (id: string, name: string) => ({ id, name, shortName: name.slice(0, 3) });

  it('sums the rounds, and teams with the same points share a rank', () => {
    const rows = standingsRows(
      [team('1', 'Örnar'), team('2', 'Alfa'), team('3', 'Beta'), team('4', 'New')],
      [round(1, { 1: 5, 2: 0.1, 3: 9 }), round(2, { 1: 5, 2: 9.9, 3: 3 })],
    );
    expect(rows.map((r) => [r.rank, r.name, r.points, r.games])).toEqual([
      [1, 'Beta', 12, 4],
      [2, 'Alfa', 10, 4],
      [2, 'Örnar', 10, 4],
      [4, 'New', 0, 0],
    ]);
    expect(rows[0].rounds).toEqual({ 1: 9, 2: 3 });
    expect(rows[0].roundGames).toEqual({ 1: 2, 2: 2 });
  });

  it('sums what each player gave the team, also after a transfer', () => {
    const entry = (playerId: string, points: number, games = 1) => ({
      ...{ playerId, role: 'B' as const, points, games },
    });
    const played = (number: number, roster: ReturnType<typeof entry>[]): RoundScores => ({
      ...{ season: 2027, number },
      teams: { 1: { ...score(0), roster } },
    });
    const [row] = standingsRows(
      [team('1', 'Alfa')],
      [
        played(1, [entry('stays', 0.1), entry('leaves', 7)]),
        played(2, [entry('stays', 0.2, 2), entry('arrives', -3)]),
      ],
    );
    expect(row.players).toEqual({
      stays: { points: 0.3, games: 3 },
      leaves: { points: 7, games: 1 },
      arrives: { points: -3, games: 1 },
    });
  });
});

describe('seasonTotals', () => {
  it('sums every round, in order', () => {
    const a = (batting: number, pitching: number) => ({ a: { batting, pitching, games: 1 } });
    const b = { b: { batting: 1, pitching: 0, games: 2 } };
    expect(
      seasonTotals(2027, [
        { season: 2027, number: 2, players: { ...a(0.2, -3), ...b } },
        { season: 2027, number: 1, players: a(0.1, 1) },
      ]),
    ).toEqual({
      season: 2027,
      rounds: [1, 2],
      players: {
        a: { batting: 0.3, pitching: -2, games: 2 },
        b: { batting: 1, pitching: 0, games: 2 },
      },
    });
    expect(seasonTotals(2027, [])).toEqual({ season: 2027, rounds: [], players: {} });
  });
});

describe('totalPoints', () => {
  it('adds hitting and pitching, with decimals and minus points', () => {
    expect(totalPoints({ batting: 0.1, pitching: 0.2 })).toBe(0.3);
    expect(totalPoints({ batting: 4, pitching: -6.5 })).toBe(-2.5);
  });
});

describe('leaderboard', () => {
  const p = (batting: number, pitching = 0, games = 3) => ({ batting, pitching, games });
  const top = (players: Record<string, PlayerRoundPoints>, size = 5) =>
    leaderboard(players, 'batting', size, (id) => id).map((r) => [r.rank, r.playerId, r.points]);

  it('lists the most points first, for batting or pitching', () => {
    const players = { a: p(2, 9), b: p(7, 4), c: p(5) };
    expect(top(players)).toEqual([
      [1, 'b', 7],
      [2, 'c', 5],
      [3, 'a', 2],
    ]);
    expect(leaderboard(players, 'pitching', 1, (id) => id)).toEqual([
      { playerId: 'a', rank: 1, points: 9, games: 3 },
    ]);
  });

  it('leaves out players without points, also below 0', () => {
    expect(top({ a: p(0), b: p(-2), c: p(1) })).toEqual([[1, 'c', 1]]);
  });

  it('ties share a rank: fewer games first, then name, cut at the size', () => {
    const players = { ö: p(4), a: p(4), few: p(4, 0, 1), best: p(8), last: p(1) };
    expect(top(players)).toEqual([
      [1, 'best', 8],
      [2, 'few', 4],
      [2, 'a', 4],
      [2, 'ö', 4],
      [5, 'last', 1],
    ]);
    expect(top(players, 3)).toHaveLength(3);
  });
});

describe('seasonTable', () => {
  it("uses today's names, and gives teams that joined later 0 points", () => {
    const old = { id: '1', name: 'Old name', shortName: 'OLD' };
    const score = { points: -2, games: 1, source: 'rosterV1' as const, roster: [] };
    const teams = standingsRows([old], [{ season: 2027, number: 1, teams: { 1: score } }]);
    const now = [
      { id: '1', name: 'New name', shortName: 'NEW' },
      { id: '2', name: 'Late', shortName: 'LAT' },
    ];
    const rows = seasonTable(now, { season: 2027, rounds: [1], teams });
    expect(rows.map((r) => [r.rank, r.name, r.points, r.games])).toEqual([
      [1, 'Late', 0, 0],
      [2, 'New name', -2, 1],
    ]);
    expect(seasonTable(now, null).map((r) => r.rank)).toEqual([1, 1]);
  });
});

describe('the round before', () => {
  const score = (points: number) => ({
    ...{ points, games: 2, source: 'rosterV1' as const, roster: [] },
  });
  const teams = ['A', 'B', 'C'].map((id) => ({ id, name: id, shortName: id }));
  const round = (number: number, [a, b, c]: number[]): RoundScores => ({
    ...{ season: 2027, number, teams: { A: score(a), B: score(b), C: score(c) } },
  });
  const rows = standingsRows(teams, [round(1, [5, 4, 4]), round(2, [-1, 0.5, 6])]);

  it('takes the points, games and places of the latest round back', () => {
    expect(tableBefore(rows, 2).map((r) => [r.rank, r.id, r.points, r.games])).toEqual([
      [1, 'A', 5, 2],
      [2, 'B', 4, 2],
      [2, 'C', 4, 2],
    ]);
  });

  it('shows how many places each team has moved', () => {
    expect(rankMoves(rows, [1, 2])).toEqual({ A: -2, B: 0, C: 1 });
  });

  it('shows no moves after the first round', () => {
    expect(rankMoves(standingsRows(teams, [round(1, [5, 4, 3])]), [1])).toEqual({});
  });
});
