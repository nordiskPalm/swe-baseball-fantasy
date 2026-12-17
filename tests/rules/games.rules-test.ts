import { RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, updateDoc } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { GameInUseError, GamesService } from '../../src/app/core/games.service';
import { checkStatRows } from '../../src/app/core/stats-import';
import { roundState } from '../../src/app/models/game';
import { serviceAs, startEnv } from './app';

// GamesService with the real SDK and rules, as the platform admin.

let env: RulesTestEnvironment;
let service: GamesService;

const dates = { startDate: '2027-04-24', endDate: '2027-04-30' };
const game = (roundId: string, startsAt = 1000) => ({
  season: 2027,
  roundId,
  startsAt,
  homeClubId: 'shk',
  awayClubId: 'lek',
});
const raw = (path: string, data: Record<string, unknown>, update = false) =>
  env.withSecurityRulesDisabled(async (ctx) => {
    const ref = doc(ctx.firestore(), path);
    await (update ? updateDoc(ref, data) : setDoc(ref, data));
  });

beforeAll(async () => void (env = await startEnv('games')));
afterAll(() => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await raw('admins/admin1', {});
  service = serviceAs(env, 'admin1', GamesService);
  await service.addRound({ season: 2027, number: 2, ...dates });
  await service.addRound({ season: 2027, number: 1, ...dates });
  await service.addRound({ season: 2028, number: 1, ...dates });
});

const revisions = async () =>
  (await service.loadSeason(2027)).rounds.map((r) => [r.number, r.revision]);

describe('rounds and games', () => {
  it('loads one season, in order', async () => {
    await service.addGame(game('2027-1', 2000));
    await service.addGame(game('2027-1', 1000));
    const { rounds, games } = await service.loadSeason(2027);
    expect(rounds.map((r) => r.id)).toEqual(['2027-1', '2027-2']);
    expect(games.map((g) => g.startsAt)).toEqual([1000, 2000]);
    expect(rounds.map(roundState)).toEqual(['unpublished', 'unpublished']);
  });

  it('does not overwrite a round that exists', async () => {
    await expect(service.addRound({ season: 2027, number: 1, ...dates })).rejects.toThrow(
      GameInUseError,
    );
  });

  it('moving a game with stats marks both rounds as changed', async () => {
    const { id } = await service.addGame(game('2027-1'));
    await service.updateGame(id, game('2027-2'));
    expect(await revisions()).toEqual([
      [1, 0],
      [2, 0],
    ]);
    await raw(`games/${id}`, { status: 'played' }, true);
    await service.updateGame(id, game('2027-1'));
    expect(await revisions()).toEqual([
      [1, 1],
      [2, 1],
    ]);
    await service.updateGame(id, game('2027-1', 5000));
    expect(await revisions()).toEqual([
      [1, 2],
      [2, 1],
    ]);
    expect((await service.loadSeason(2027)).games[0]).toMatchObject({
      status: 'played',
      startsAt: 5000,
    });
  });

  it('deletes only what has no stats, games or points', async () => {
    const { id } = await service.addGame(game('2027-1'));
    const [one, two] = (await service.loadSeason(2027)).rounds;
    await expect(service.deleteRound(one)).rejects.toThrow(GameInUseError);
    await raw(`gameStats/${id}`, { lines: {} });
    await expect(service.deleteGame(id)).rejects.toThrow(GameInUseError);
    await raw('rounds/2027-2', { publishedRevision: 0 }, true);
    await expect(service.deleteRound(two)).rejects.toThrow(GameInUseError);

    await raw('rounds/2027-2', { publishedRevision: null }, true);
    await service.deleteRound(two);
    const other = await service.addGame(game('2027-1'));
    await service.deleteGame(other.id);
    const left = await service.loadSeason(2027);
    expect(left.rounds.map((r) => r.number)).toEqual([1]);
    expect(left.games.map((g) => g.id)).toEqual([id]);
  });

  it('saves, replaces and removes the stats of a game', async () => {
    const line = (playerId: string, AB: string) =>
      checkStatRows([{ playerId, values: { AB } }], [], []).lines[0];
    const { id } = await service.addGame(game('2027-1'));
    expect(await service.loadStats(id)).toEqual([]);

    await service.saveStats(id, [line('a', '3'), line('b', '4')]);
    expect(await service.loadStats(id)).toEqual([line('a', '3'), line('b', '4')]);
    expect((await service.loadSeason(2027)).games[0].status).toBe('played');

    // A correction replaces everything: b did not play after all.
    await service.saveStats(id, [line('a', '5')]);
    expect(await service.loadStats(id)).toEqual([line('a', '5')]);

    await service.removeStats(id);
    expect(await service.loadStats(id)).toEqual([]);
    expect((await service.loadSeason(2027)).games[0].status).toBe('scheduled');
    expect(await revisions()).toEqual([
      [1, 3],
      [2, 0],
    ]);
  });
});
