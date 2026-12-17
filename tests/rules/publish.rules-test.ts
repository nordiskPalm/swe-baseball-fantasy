import { RulesTestEnvironment, assertFails } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../src/app/core/auth.service';
import { GamesService } from '../../src/app/core/games.service';
import { LeagueService } from '../../src/app/core/league.service';
import { PlatformService } from '../../src/app/core/platform.service';
import { PublishService, ScoringIncompleteError } from '../../src/app/core/publish.service';
import { StatRow, checkStatRows } from '../../src/app/core/stats-import';
import { roundState } from '../../src/app/models/game';
import { PlayerTotals, RoundScores, Standings } from '../../src/app/models/scores';
import { DEFAULT_SCORING } from '../../src/app/models/scoring';
import { serviceAs, startEnv } from './app';

// A whole publish with the real SDK and rules: two leagues and an archived one.

let env: RulesTestEnvironment;
let games: GamesService;
let publisher: PublishService;

const services = (uid: string) => {
  const platform = serviceAs(env, uid, PlatformService, [
    { provide: AuthService, useValue: { user: () => ({ uid }) } },
    { provide: LeagueService, useValue: { close: () => undefined } },
  ]);
  return serviceAs(env, uid, PublishService, [{ provide: PlatformService, useValue: platform }]);
};
const raw = (path: string, data: Record<string, unknown>, update = false) =>
  env.withSecurityRulesDisabled(async (ctx) => {
    const ref = doc(ctx.firestore(), path);
    await (update ? updateDoc(ref, data) : setDoc(ref, data));
  });
const read = async <T>(path: string): Promise<T | undefined> => {
  const db = env.authenticatedContext('admin1').firestore();
  return (await getDoc(doc(db, path))).data() as T | undefined;
};

const roster = (ids: string, roles = 'PPBBBB') =>
  [...ids].map((playerId, i) => ({ playerId, role: roles[i] }));
const team = (name: string, ids: string) => ({
  ...{ ownerUid: 'x', name, shortName: name.slice(0, 3).toUpperCase(), slogan: '' },
  ...{ rosterV1: roster(ids), rosterV2: null, transfersUsed: 0, seasonPoints: 0 },
});
const league = (name: string, extra: Record<string, unknown> = {}) => ({
  ...{ name, season: 2027, ownerUid: 'boss', adminUids: ['boss'], joinCode: name, teamCount: 2 },
  settings: { rosterLock: 'open', transferPhase: 'closed', transferRound: null, maxTeams: 12 },
  ...extra,
});
/** Saves a game: player id → its stats. */
const play = (gameId: string, stats: Record<string, StatRow['values']>) => {
  const rows = Object.entries(stats).map(([playerId, values]) => ({ playerId, values }));
  return games.saveStats(gameId, checkStatRows(rows, [], []).lines);
};
const addGame = async (round: number, startsAt = 0) =>
  (
    await games.addGame({
      ...{ season: 2027, roundId: `2027-${round}`, startsAt },
      ...{ homeClubId: 'shk', awayClubId: 'lek' },
    })
  ).id;
const table = async (id: string) =>
  (await read<Standings>(`leagues/${id}/meta/standings`))?.teams.map((r) => [
    r.rank,
    r.name,
    r.points,
    r.games,
  ]);
const totals = () => read<PlayerTotals>('playerTotals/2027');
const states = async () => (await games.loadSeason(2027)).rounds.map(roundState);

beforeAll(async () => void (env = await startEnv('publish')));
afterAll(() => env.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  await raw('admins/admin1', {});
  await raw('config/scoring', { ...DEFAULT_SCORING, gamesCapPerRound: null });
  await raw('leagues/l1', league('One'));
  await raw('leagues/l1/teams/u1', team('Alfa', 'abcdef'));
  await raw('leagues/l1/teams/u2', team('Beta', 'ghijkl'));
  await raw('leagues/l2', league('Two'));
  await raw('leagues/l2/teams/u1', team('Solo', 'cbadef'));
  await raw('leagues/old', league('Old', { archived: true }));
  await raw('leagues/old/teams/u1', team('Gone', 'abcdef'));
  await raw('leagues/other', league('Other season', { season: 2026 }));
  await raw('leagues/other/teams/u1', team('Past', 'abcdef'));
  games = serviceAs(env, 'admin1', GamesService);
  publisher = services('admin1');
  for (const number of [1, 2]) {
    await games.addRound({
      ...{ season: 2027, number, startDate: '2027-04-24', endDate: '2027-04-30' },
    });
  }
});

describe('publishing a round', () => {
  it('scores every league of the season, except archived ones', async () => {
    // a: pitcher, 2 innings (6) + 1 K (1) = 7, batting 1 HR (4 + 1 R + 1 RBI) = 6.
    // c: batter, 1 double (2); pitching 1 inning (3) - 1 ER (2) = 1. g: 1 inning = 3.
    await play(await addGame(1), {
      a: { IP: '2', K: '1', AB: '4', H: '1', HR: '1', R: '1', RBI: '1' },
      c: { AB: '3', H: '1', '2B': '1', IP: '1', ER: '1' },
      g: { IP: '1' },
    });
    await addGame(1, 1);
    expect(await publisher.publishRound('2027-1')).toEqual({
      ...{ number: 1, games: 1, withoutStats: 1 },
      leagues: [
        { name: 'One', scored: { teams: 2, incomplete: 0 } },
        { name: 'Two', scored: { teams: 1, incomplete: 0 } },
      ],
    });
    expect(await table('l1')).toEqual([
      [1, 'Alfa', 9, 2], // a 7 (P) + c 2 (B)
      [2, 'Beta', 3, 1],
    ]);
    expect(await table('l2')).toEqual([[1, 'Solo', 7, 2]]); // c 1 (P) + a 6 (B)
    expect(await read('leagues/l1/teams/u1')).toMatchObject({ seasonPoints: 9 });
    expect(await states()).toEqual(['published', 'unpublished']);

    for (const id of ['old', 'other']) {
      expect(await read(`leagues/${id}/meta/standings`)).toBeUndefined();
      expect(await read(`leagues/${id}/roundScores/2027-1`)).toBeUndefined();
      expect(await read(`leagues/${id}/teams/u1`)).toMatchObject({ seasonPoints: 0 });
    }
  });

  it('gives the same result when repeated, and the new one after a correction', async () => {
    const game = await addGame(1);
    await play(game, { a: { IP: '2' }, g: { IP: '1' } });
    await publisher.publishRound('2027-1');
    const first = await read('leagues/l1/meta/standings');
    await publisher.publishRound('2027-1');
    expect(await read('leagues/l1/meta/standings')).toEqual(first);

    await play(game, { a: { IP: '1' }, g: { IP: '3' } });
    expect(await states()).toEqual(['changed', 'unpublished']);
    await publisher.publishRound('2027-1');
    expect(await table('l1')).toEqual([
      [1, 'Beta', 9, 1],
      [2, 'Alfa', 3, 1],
    ]);
    expect(await states()).toEqual(['published', 'unpublished']);
  });

  it('a postponed game moves its points to the other round', async () => {
    const game = await addGame(1);
    await play(game, { a: { IP: '2' } });
    await publisher.publishRound('2027-1');
    await games.updateGame(game, {
      ...{ season: 2027, roundId: '2027-2', startsAt: 0, homeClubId: 'shk', awayClubId: 'lek' },
    });
    expect(await states()).toEqual(['changed', 'unpublished']);
    await publisher.publishRound('2027-1');
    await publisher.publishRound('2027-2');
    const standings = await read<Standings>('leagues/l1/meta/standings');
    expect(standings?.rounds).toEqual([1, 2]);
    expect(standings?.teams[0]).toMatchObject({ points: 6, games: 1, rounds: { 1: 0, 2: 6 } });
  });

  it('keeps past rosters, and uses the new ones from the transfer round', async () => {
    await play(await addGame(1), { a: { IP: '2' }, z: { IP: '5' } });
    await play(await addGame(2), { a: { IP: '2' }, z: { IP: '5' } });
    await publisher.publishRound('2027-1');
    // Round 1 was played with a. Rosters are always open in this league.
    await raw('leagues/l1/teams/u1', { rosterV1: roster('zbcdef') }, true);
    await publisher.publishRound('2027-1');
    expect((await table('l1'))?.[0]).toEqual([1, 'Alfa', 6, 1]);
    await publisher.publishRound('2027-1', true);
    expect((await table('l1'))?.[0]).toEqual([1, 'Alfa', 15, 1]);

    await raw('leagues/l1/teams/u1', { rosterV2: roster('abcdef') }, true);
    await raw('leagues/l1', { 'settings.transferRound': 2 }, true);
    await publisher.publishRound('2027-2');
    const scores = await read<RoundScores>('leagues/l1/roundScores/2027-2');
    expect(scores?.teams['u1']).toMatchObject({ points: 6, source: 'rosterV2' });
    expect((await table('l1'))?.[0]).toEqual([1, 'Alfa', 21, 2]);
  });

  it('publishes all rounds again after the point values change', async () => {
    await play(await addGame(1), { a: { IP: '2' } });
    await play(await addGame(2), { a: { IP: '1' } });
    await publisher.publishRound('2027-1');
    const scoring = { ...DEFAULT_SCORING, gamesCapPerRound: null };
    await raw('config/scoring', { ...scoring, pitching: { ...scoring.pitching, out: 2 } });
    expect((await publisher.publishAgain(2027)).map((r) => r.number)).toEqual([1]);
    expect((await table('l1'))?.[0]).toEqual([1, 'Alfa', 12, 1]);
    expect((await totals())?.players['a']).toEqual({ batting: 0, pitching: 12, games: 1 });
    expect(await states()).toEqual(['published', 'unpublished']); // Round 2 is left alone.
  });

  it('keeps the season totals per player, without counting anything twice', async () => {
    const game = await addGame(1);
    await play(game, { a: { IP: '2', R: '1' }, g: { IP: '1' } });
    await play(await addGame(2), { a: { IP: '1' } });
    await publisher.publishRound('2027-2');
    await publisher.publishRound('2027-1');
    await publisher.publishRound('2027-1');
    const expected = {
      season: 2027,
      rounds: [1, 2],
      players: {
        a: { batting: 1, pitching: 9, games: 2 },
        g: { batting: 0, pitching: 3, games: 1 },
      },
    };
    expect(await totals()).toEqual(expected);
    await publisher.publishAgain(2027);
    expect(await totals()).toEqual(expected);

    await play(game, { a: { IP: '1' } }); // g did not play after all.
    await publisher.publishRound('2027-1');
    expect((await totals())?.players).toEqual({ a: { batting: 0, pitching: 6, games: 2 } });
  });

  it('counts teams without complete roles', async () => {
    await raw('leagues/l1/teams/u2', { rosterV1: null }, true);
    await play(await addGame(1), { a: { IP: '2' } });
    const { leagues } = await publisher.publishRound('2027-1');
    expect(leagues[0].scored).toEqual({ teams: 2, incomplete: 1 });
  });

  it('is refused until every stat has a value', async () => {
    await raw('config/scoring', { batting: { single: 1 }, pitching: {}, gamesCapPerRound: null });
    await expect(publisher.publishRound('2027-1')).rejects.toThrow(ScoringIncompleteError);
  });

  it('one league failing does not stop the others, and the round stays unpublished', async () => {
    await play(await addGame(1), { a: { IP: '2' } });
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const platform = (publisher as unknown as { platform: PlatformService }).platform;
    const loadTeams = platform.loadTeams.bind(platform);
    const failing = vi
      .spyOn(platform, 'loadTeams')
      .mockImplementation((id) => (id === 'l1' ? Promise.reject(new Error('x')) : loadTeams(id)));
    const { leagues } = await publisher.publishRound('2027-1');
    expect(leagues.map((l) => !!l.scored)).toEqual([false, true]);
    expect(await table('l2')).toHaveLength(1);
    expect(await states()).toEqual(['unpublished', 'unpublished']);

    failing.mockRestore();
    error.mockRestore();
    await publisher.publishRound('2027-1');
    expect(await states()).toEqual(['published', 'unpublished']);
  });

  it('is stopped by the rules for anyone but the platform admin', async () => {
    await assertFails(services('boss').publishRound('2027-1'));
    expect(await read('roundPoints/2027-1')).toBeUndefined();
  });
});
