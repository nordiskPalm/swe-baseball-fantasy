import {
  RulesTestEnvironment,
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  Firestore,
  Timestamp,
  deleteDoc,
  doc,
  getDoc,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { DEFAULT_SCORING } from '../../src/app/models/scoring';

let env: RulesTestEnvironment;

const player = {
  name: 'Anna Andersson',
  clubId: '901',
  positions: ['P', 'SS'],
  jersey: 12,
  active: true,
  firstName: 'Anna',
  lastName: 'Andersson',
  bats: 'S',
  throws: 'R',
  sourceUrl: 'https://stats.baseboll-softboll.se/en/teams/901/players/101',
};
const club = { name: 'Stockholm Hawks', shortName: 'SHK' };
const pool = { updatedAt: 1, clubs: [], players: [] };

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-swe-baseball-fantasy',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  });
});

afterAll(() => env.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'admins/admin1'), {});
    await setDoc(doc(db, 'players/101'), player);
    await setDoc(doc(db, 'clubs/901'), club);
    await setDoc(doc(db, 'meta/playerPool'), pool);
  });
});

const anon = () => env.unauthenticatedContext().firestore();
const user = () => env.authenticatedContext('user1').firestore() as unknown as Firestore;
const admin = () => env.authenticatedContext('admin1').firestore() as unknown as Firestore;

describe('player pool', () => {
  it('anyone can read clubs, players and the pool doc', async () => {
    await assertSucceeds(getDoc(doc(anon(), 'clubs/901')));
    await assertSucceeds(getDoc(doc(anon(), 'players/101')));
    await assertSucceeds(getDoc(doc(anon(), 'meta/playerPool')));
  });

  it('signed-in non-admins cannot write', async () => {
    await assertFails(setDoc(doc(user(), 'clubs/902'), club));
    await assertFails(setDoc(doc(user(), 'players/102'), player));
    await assertFails(setDoc(doc(user(), 'meta/playerPool'), pool));
    await assertFails(setDoc(doc(anon(), 'players/102'), player));
  });

  it('admins can write valid clubs, players and the pool doc', async () => {
    await assertSucceeds(setDoc(doc(admin(), 'clubs/902'), club));
    await assertSucceeds(setDoc(doc(admin(), 'players/102'), player));
    await assertSucceeds(setDoc(doc(admin(), 'players/103'), { ...player, jersey: null }));
    await assertSucceeds(setDoc(doc(admin(), 'meta/playerPool'), pool));
  });

  it('rejects malformed players and clubs, even from admins', async () => {
    await assertFails(setDoc(doc(admin(), 'players/104'), { ...player, name: '' }));
    await assertFails(setDoc(doc(admin(), 'players/104'), { ...player, jersey: '12' }));
    await assertFails(setDoc(doc(admin(), 'players/104'), { ...player, positions: 'P' }));
    await assertFails(setDoc(doc(admin(), 'players/104'), { ...player, extra: true }));
    await assertFails(setDoc(doc(admin(), 'players/104'), { ...player, bats: 'X' }));
    await assertFails(setDoc(doc(admin(), 'players/104'), { ...player, birthYear: 2000 }));
    await assertFails(setDoc(doc(admin(), 'players/exe-anna'), player));
    await assertFails(setDoc(doc(admin(), 'clubs/exe'), club));
    const { active: _active, ...noActive } = player;
    await assertFails(setDoc(doc(admin(), 'players/104'), noActive));
    await assertFails(setDoc(doc(admin(), 'clubs/904'), { name: 'No short name' }));
  });

  it('players and clubs cannot be deleted, even by admins', async () => {
    await assertFails(deleteDoc(doc(admin(), 'players/101')));
    await assertFails(deleteDoc(doc(admin(), 'clubs/901')));
  });
});

describe('admins', () => {
  it('users read only their own admin flag and nobody writes it', async () => {
    await assertSucceeds(getDoc(doc(user(), 'admins/user1')));
    await assertFails(getDoc(doc(user(), 'admins/admin1')));
    await assertFails(setDoc(doc(admin(), 'admins/user1'), {}));
  });
});

const scoring = { ...DEFAULT_SCORING, gamesCapPerRound: null };

describe('shared config', () => {
  it('scoring is public and written by the platform admin only', async () => {
    await assertSucceeds(getDoc(doc(anon(), 'config/scoring')));
    await assertSucceeds(setDoc(doc(admin(), 'config/scoring'), scoring));
    await assertFails(setDoc(doc(user(), 'config/scoring'), scoring));
  });

  it('rejects malformed scoring, even from the platform admin', async () => {
    const save = (data: object) => setDoc(doc(admin(), 'config/scoring'), data);
    const { win: _win, ...noWin } = scoring.pitching;
    await assertSucceeds(save({ ...scoring, gamesCapPerRound: 2 }));
    await assertFails(save({ ...scoring, gamesCapPerRound: 0 }));
    await assertFails(save({ ...scoring, extra: 1 }));
    await assertFails(save({ ...scoring, pitching: noWin }));
    await assertFails(save({ ...scoring, batting: { ...scoring.batting, run: '1' } }));
    await assertFails(save({ ...scoring, batting: { ...scoring.batting, hit: 1 } }));
    await assertFails(deleteDoc(doc(admin(), 'config/scoring')));
  });
});

describe('everything else', () => {
  it('denies the single-league paths from before Milestone 4', async () => {
    for (const path of [
      'fantasyTeams/user1',
      'teamCodes/HAW',
      'ownership/101',
      'config/season',
      'config/reservations',
    ]) {
      await assertFails(getDoc(doc(admin(), path)));
      await assertFails(setDoc(doc(admin(), path), {}));
    }
  });

  it('is denied by default', async () => {
    await assertFails(getDoc(doc(admin(), 'other/x')));
    await assertFails(setDoc(doc(admin(), 'other/x'), {}));
  });
});

describe('rounds and games', () => {
  const round = {
    season: 2027,
    number: 1,
    startDate: '2027-04-24',
    endDate: '2027-04-30',
    revision: 0,
    publishedRevision: null,
    publishedAt: null,
  };
  const game = {
    season: 2027,
    roundId: '2027-1',
    startsAt: Timestamp.fromMillis(0),
    homeClubId: 'shk',
    awayClubId: 'lek',
    status: 'scheduled',
  };
  const save = (path: string, data: object) => setDoc(doc(admin(), path), data);

  beforeEach(() =>
    env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'rounds/2027-1'), round);
      await setDoc(doc(ctx.firestore(), 'games/g1'), game);
    }),
  );

  it('are public, and written by the platform admin only', async () => {
    for (const [path, data] of [
      ['rounds/2027-1', round],
      ['games/g1', game],
    ] as const) {
      await assertSucceeds(getDoc(doc(anon(), path)));
      await assertSucceeds(save(path, data));
      await assertFails(setDoc(doc(user(), path), data));
      await assertFails(deleteDoc(doc(user(), path)));
    }
  });

  it('points are public, and written by the platform admin only', async () => {
    const totals = { season: 2027, rounds: [1], players: {} };
    for (const [path, data] of [
      ['roundPoints/2027-1', { season: 2027, number: 1, players: {} }],
      ['playerTotals/2027', totals],
    ] as const) {
      await assertSucceeds(save(path, data));
      await assertSucceeds(getDoc(doc(anon(), path)));
      await assertFails(setDoc(doc(user(), path), data));
      await assertFails(deleteDoc(doc(user(), path)));
      await assertFails(save(path, { ...data, extra: 1 }));
    }
    await assertFails(save('playerTotals/2026', totals));
  });

  it('rejects malformed rounds', async () => {
    await assertSucceeds(save('rounds/2027-2', { ...round, number: 2 }));
    await assertFails(save('rounds/2027-3', { ...round, number: 2 }));
    await assertFails(save('rounds/2027-0', { ...round, number: 0 }));
    await assertFails(save('rounds/2027-1', { ...round, startDate: '24 april' }));
    await assertFails(save('rounds/2027-1', { ...round, endDate: '2027-04-01' }));
    await assertFails(save('rounds/2027-1', { ...round, extra: 1 }));
  });

  it('rejects malformed games, and games in a round that does not exist', async () => {
    await assertFails(save('games/g2', { ...game, roundId: '2027-9' }));
    await assertFails(save('games/g2', { ...game, season: 2026 }));
    await assertFails(save('games/g2', { ...game, awayClubId: 'shk' }));
    await assertFails(save('games/g2', { ...game, status: 'lost' }));
    await assertFails(save('games/g2', { ...game, startsAt: 'soon' }));
  });

  it('stats are public, and saved or removed together with the game status', async () => {
    const write = (db: Firestore, status: string, lines: unknown) => {
      const batch = writeBatch(db);
      batch.update(doc(db, 'games/g1'), { status });
      if (lines === null) batch.delete(doc(db, 'gameStats/g1'));
      else batch.set(doc(db, 'gameStats/g1'), { lines });
      return batch.commit();
    };
    await assertFails(write(user(), 'played', {}));
    await assertFails(write(admin(), 'scheduled', {}));
    await assertFails(write(admin(), 'played', 'none'));
    await assertFails(save('gameStats/g9', { lines: {} }));
    await assertSucceeds(write(admin(), 'played', { p1: {} }));
    await assertSucceeds(getDoc(doc(anon(), 'gameStats/g1')));
    await assertFails(deleteDoc(doc(admin(), 'gameStats/g1')));
    await assertSucceeds(write(admin(), 'scheduled', null));
  });

  it('keeps games with stats and published rounds', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'gameStats/g1'), { lines: {} });
      await setDoc(doc(ctx.firestore(), 'games/g2'), game);
      await setDoc(doc(ctx.firestore(), 'rounds/2027-2'), {
        ...round,
        number: 2,
        publishedRevision: 0,
      });
    });
    await assertFails(deleteDoc(doc(admin(), 'games/g1')));
    await assertSucceeds(deleteDoc(doc(admin(), 'games/g2')));
    await assertFails(deleteDoc(doc(admin(), 'rounds/2027-2')));
    await assertSucceeds(deleteDoc(doc(admin(), 'rounds/2027-1')));
  });
});
