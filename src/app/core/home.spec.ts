import { RoundScores, Standings, StandingsRow } from '../models/scores';
import { HomeState, daysUntil, firstName, homeStep, lastRound, ownerInRound } from './home';

const roster = (roles: ('P' | 'B' | null)[]) =>
  roles.map((role, i) => ({ playerId: String(i), role }));
const complete = roster(['P', 'P', 'B', 'B', 'B', 'B']);

describe('homeStep', () => {
  const state = (change: Partial<HomeState> = {}): HomeState => ({
    team: { rosterV1: complete },
    transferPhase: 'closed',
    rostersEditable: true,
    started: false,
    ...change,
  });

  it('leads through the draft and the roles before the season', () => {
    expect(homeStep(state({ team: { rosterV1: null } }))).toBe('draft');
    expect(homeStep(state({ team: { rosterV1: roster(Array(6).fill(null)) } }))).toBe('roles');
    expect(homeStep(state())).toBeNull();
  });

  it('asks for nothing the user can no longer do', () => {
    const team = { rosterV1: null };
    expect(homeStep(state({ team, rostersEditable: false }))).toBeNull();
    expect(homeStep(state({ team, started: true }))).toBeNull();
  });

  it('puts the transfer window first, but only for those with a team', () => {
    expect(homeStep(state({ transferPhase: 'open', started: true }))).toBe('transfers');
    expect(homeStep(state({ transferPhase: 'reservations' }))).toBe('reservations');
    expect(homeStep(state({ transferPhase: 'open', team: null }))).toBeNull();
    expect(homeStep(state({ transferPhase: 'open', team: undefined }))).toBeNull();
  });
});

describe('daysUntil', () => {
  const day = (month: number, date: number, hour = 12) =>
    new Date(2027, month - 1, date, hour).getTime();

  it('counts days on the calendar, not 24 hours', () => {
    expect(daysUntil(day(4, 24, 1), day(4, 23, 23))).toBe(1);
    expect(daysUntil(day(4, 24, 23), day(4, 24, 1))).toBe(0);
    expect(daysUntil(day(4, 24), day(3, 1))).toBe(54); // Over the change to summer time.
  });

  it('stops when the season has begun, or without a date', () => {
    expect(daysUntil(day(4, 24, 12), day(4, 24, 13))).toBeNull();
    expect(daysUntil(null)).toBeNull();
  });
});

describe('lastRound', () => {
  const row = (id: string, rounds: Record<string, number>): StandingsRow => ({
    ...{ id, name: id, shortName: id, rank: 0, games: 6, rounds, roundGames: { 2: 3 } },
    points: Object.values(rounds).reduce((a, b) => a + b, 0),
  });
  const standings: Standings = {
    season: 2027,
    rounds: [1, 2],
    teams: [row('a', { 1: 5, 2: 20 }), row('b', { 1: 10, 2: 1 }), row('late', {})],
  };

  it('has the points and the places climbed or lost', () => {
    const ranked = { ...standings, teams: standings.teams.map((t, i) => ({ ...t, rank: i + 1 })) };
    expect(lastRound(ranked, 'a')).toEqual({ number: 2, points: 20, games: 3, move: 1 });
    expect(lastRound(ranked, 'b')?.move).toBe(-1);
  });

  it('is empty without a round, a team, or points in the round', () => {
    expect(lastRound(null, 'a')).toBeNull();
    expect(lastRound({ ...standings, rounds: [], teams: [] }, 'a')).toBeNull();
    expect(lastRound(standings, 'x')).toBeNull();
    expect(lastRound(standings, 'late')).toBeNull();
  });
});

it('finds who had a player in the round', () => {
  const entry = { playerId: '7', role: 'P' as const, points: 1, games: 1 };
  const score = { points: 1, games: 1, source: 'rosterV1' as const, roster: [entry] };
  const scores: RoundScores = { season: 2027, number: 1, teams: { a: score } };
  expect(ownerInRound(scores, '7')).toBe('a');
  expect(ownerInRound(scores, '8')).toBeNull();
  expect(ownerInRound(null, '7')).toBeNull();
});

it('greets with the first name, never an email address', () => {
  expect(firstName(' Olle Lagägare ')).toBe('Olle');
  expect(firstName('olle@example.com')).toBe('');
  expect(firstName(null)).toBe('');
});
