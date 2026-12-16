import {
  RulesTestEnvironment,
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import { deleteDoc, doc, getDoc, setDoc } from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

let env: RulesTestEnvironment;

const player = {
  name: 'Anna Andersson',
  clubId: 'shk',
  positions: ['P', 'SS'],
  jersey: 12,
  active: true,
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
    await setDoc(doc(db, 'players/shk-anna-andersson'), player);
    await setDoc(doc(db, 'clubs/shk'), club);
    await setDoc(doc(db, 'meta/playerPool'), pool);
  });
});

const anon = () => env.unauthenticatedContext().firestore();
const user = () => env.authenticatedContext('user1').firestore();
const admin = () => env.authenticatedContext('admin1').firestore();

describe('player pool', () => {
  it('anyone can read clubs, players and the pool doc', async () => {
    await assertSucceeds(getDoc(doc(anon(), 'clubs/shk')));
    await assertSucceeds(getDoc(doc(anon(), 'players/shk-anna-andersson')));
    await assertSucceeds(getDoc(doc(anon(), 'meta/playerPool')));
  });

  it('signed-in non-admins cannot write', async () => {
    await assertFails(setDoc(doc(user(), 'clubs/new'), club));
    await assertFails(setDoc(doc(user(), 'players/new'), player));
    await assertFails(setDoc(doc(user(), 'meta/playerPool'), pool));
    await assertFails(setDoc(doc(anon(), 'players/new'), player));
  });

  it('admins can write valid clubs, players and the pool doc', async () => {
    await assertSucceeds(setDoc(doc(admin(), 'clubs/new'), club));
    await assertSucceeds(setDoc(doc(admin(), 'players/new'), player));
    await assertSucceeds(setDoc(doc(admin(), 'players/nojersey'), { ...player, jersey: null }));
    await assertSucceeds(setDoc(doc(admin(), 'meta/playerPool'), pool));
  });

  it('rejects malformed players and clubs, even from admins', async () => {
    await assertFails(setDoc(doc(admin(), 'players/x'), { ...player, name: '' }));
    await assertFails(setDoc(doc(admin(), 'players/x'), { ...player, jersey: '12' }));
    await assertFails(setDoc(doc(admin(), 'players/x'), { ...player, positions: 'P' }));
    await assertFails(setDoc(doc(admin(), 'players/x'), { ...player, extra: true }));
    const { active: _active, ...noActive } = player;
    await assertFails(setDoc(doc(admin(), 'players/x'), noActive));
    await assertFails(setDoc(doc(admin(), 'clubs/x'), { name: 'No short name' }));
  });

  it('players and clubs cannot be deleted, even by admins', async () => {
    await assertFails(deleteDoc(doc(admin(), 'players/shk-anna-andersson')));
    await assertFails(deleteDoc(doc(admin(), 'clubs/shk')));
  });
});

describe('admins', () => {
  it('users read only their own admin flag and nobody writes it', async () => {
    await assertSucceeds(getDoc(doc(user(), 'admins/user1')));
    await assertFails(getDoc(doc(user(), 'admins/admin1')));
    await assertFails(setDoc(doc(admin(), 'admins/user1'), {}));
  });
});

const scoring = {
  batting: {
    single: 1,
    double: 2,
    triple: 3,
    homeRun: 4,
    run: 1,
    rbi: 1,
    walk: 1,
    stolenBase: 1,
    strikeout: -0.5,
  },
  pitching: { out: 0.5, strikeout: 1, earnedRun: -1, win: 3, save: 2 },
  gamesCapPerRound: null,
};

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
      'ownership/shk-anna-andersson',
      'config/season',
      'config/reservations',
    ]) {
      await assertFails(getDoc(doc(admin(), path)));
      await assertFails(setDoc(doc(admin(), path), {}));
    }
  });

  it('is denied by default', async () => {
    await assertFails(getDoc(doc(admin(), 'rounds/r1')));
    await assertFails(setDoc(doc(admin(), 'rounds/r1'), {}));
  });
});
