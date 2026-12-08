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
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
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

const newTeam = (uid: string, shortName = 'HAW') => ({
  ownerUid: uid,
  name: 'Hawks',
  shortName,
  slogan: 'Fly high',
  createdAt: serverTimestamp(),
  rosterV1: null,
  rosterV2: null,
  transfersUsed: 0,
  seasonPoints: 0,
});

/** Creates the team and reserves its code in one batch, like the app does. */
function createTeam(db: Firestore, uid: string, team: Record<string, unknown> = newTeam(uid)) {
  const batch = writeBatch(db);
  batch.set(doc(db, `teamCodes/${team['shortName']}`), { uid });
  batch.set(doc(db, `fantasyTeams/${uid}`), team);
  return batch.commit();
}

/** Changes the code: reserve the new one, release the old one, update the team. */
function changeCode(db: Firestore, uid: string, from: string, to: string) {
  const batch = writeBatch(db);
  batch.set(doc(db, `teamCodes/${to}`), { uid });
  batch.delete(doc(db, `teamCodes/${from}`));
  batch.update(doc(db, `fantasyTeams/${uid}`), { shortName: to });
  return batch.commit();
}

describe('fantasy teams', () => {
  const u1 = () => env.authenticatedContext('user1').firestore();
  const u2 = () => env.authenticatedContext('user2').firestore();
  const setOpeningDay = (ms: number) =>
    env.withSecurityRulesDisabled((ctx) =>
      setDoc(doc(ctx.firestore(), 'config/season'), { openingDay: Timestamp.fromMillis(ms) }),
    );

  it('a user creates their own team with a reserved code', async () => {
    await assertSucceeds(createTeam(u1(), 'user1'));
    await assertSucceeds(getDoc(doc(u2(), 'fantasyTeams/user1')));
    await assertFails(getDoc(doc(anon(), 'fantasyTeams/user1')));
  });

  it('accepts Å, Ä and Ö in the code and an empty slogan', async () => {
    await assertSucceeds(createTeam(u1(), 'user1', { ...newTeam('user1', 'ÅÄÖ'), slogan: '' }));
  });

  it('cannot create a team for someone else or a second time', async () => {
    await assertFails(createTeam(u1(), 'user2', newTeam('user2')));
    await assertSucceeds(createTeam(u1(), 'user1'));
    await assertFails(createTeam(u1(), 'user1', newTeam('user1', 'NEW')));
  });

  it('short names are unique', async () => {
    await assertSucceeds(createTeam(u1(), 'user1'));
    await assertFails(createTeam(u2(), 'user2'));
    await assertSucceeds(createTeam(u2(), 'user2', newTeam('user2', 'FAL')));
  });

  it('needs the code reserved in the same batch', async () => {
    await assertFails(setDoc(doc(u1(), 'fantasyTeams/user1'), newTeam('user1')));
    await assertFails(setDoc(doc(u1(), 'teamCodes/HAW'), { uid: 'user1' }));
  });

  it('rejects bad fields and pre-filled rosters', async () => {
    const bad = [
      { shortName: 'HA' },
      { shortName: 'haw' },
      { shortName: 'H4W' },
      { name: '' },
      { name: ' Hawks' },
      { name: 'x'.repeat(41) },
      { slogan: 'x'.repeat(81) },
      { rosterV1: [] },
      { seasonPoints: 100 },
      { extra: true },
    ];
    for (const change of bad) {
      const team = { ...newTeam('user1'), ...change };
      await assertFails(createTeam(u1(), 'user1', team));
    }
  });

  it('the owner edits name, slogan and code before opening day', async () => {
    await createTeam(u1(), 'user1');
    await assertSucceeds(
      updateDoc(doc(u1(), 'fantasyTeams/user1'), { name: 'Hawks II', slogan: '' }),
    );
    await assertSucceeds(changeCode(u1(), 'user1', 'HAW', 'HWK'));
    // The old code is free again.
    await assertSucceeds(createTeam(u2(), 'user2', newTeam('user2', 'HAW')));
  });

  it('nobody else edits the team, and users never edit rosters or points', async () => {
    await createTeam(u1(), 'user1');
    await assertFails(updateDoc(doc(u2(), 'fantasyTeams/user1'), { name: 'Mine now' }));
    await assertFails(updateDoc(doc(u1(), 'fantasyTeams/user1'), { rosterV1: [] }));
    await assertFails(updateDoc(doc(u1(), 'fantasyTeams/user1'), { seasonPoints: 9 }));
    await assertFails(deleteDoc(doc(u1(), 'fantasyTeams/user1')));
  });

  it('a code in use cannot be released or taken over', async () => {
    await createTeam(u1(), 'user1');
    await assertFails(deleteDoc(doc(u1(), 'teamCodes/HAW')));
    await assertFails(deleteDoc(doc(u2(), 'teamCodes/HAW')));
    await assertFails(setDoc(doc(u2(), 'teamCodes/HAW'), { uid: 'user2' }));
    // Switching to a code without reserving it fails.
    await assertFails(updateDoc(doc(u1(), 'fantasyTeams/user1'), { shortName: 'HWK' }));
  });

  it('team details are locked from opening day', async () => {
    await createTeam(u1(), 'user1');
    await setOpeningDay(Date.now() + 86_400_000);
    await assertSucceeds(updateDoc(doc(u1(), 'fantasyTeams/user1'), { slogan: 'Still open' }));
    await setOpeningDay(0);
    await assertFails(updateDoc(doc(u1(), 'fantasyTeams/user1'), { slogan: 'Too late' }));
    await assertFails(changeCode(u1(), 'user1', 'HAW', 'HWK'));
  });

  it('config is public to read and admin-only to write', async () => {
    await setOpeningDay(0);
    await assertSucceeds(getDoc(doc(anon(), 'config/season')));
    await assertFails(setDoc(doc(u1(), 'config/season'), { openingDay: null }));
    await assertSucceeds(setDoc(doc(admin(), 'config/season'), { openingDay: null }));
  });
});

describe('draft rosters', () => {
  const u1 = () => env.authenticatedContext('user1').firestore();
  const roster = (ids = ['a', 'b', 'c', 'd', 'e', 'f']) =>
    ids.map((playerId, i) => ({ playerId, role: i < 2 ? 'P' : 'B' }));
  const setRoster = (db: Firestore, rosterV1: unknown) =>
    updateDoc(doc(db, 'fantasyTeams/user1'), { rosterV1 });

  beforeEach(() => createTeam(u1(), 'user1'));

  it('the admin sets and replaces a valid roster', async () => {
    await assertSucceeds(setRoster(admin(), roster()));
    await assertSucceeds(setRoster(admin(), roster(['a', 'b', 'c', 'd', 'e', 'g'])));
  });

  it('owners and other users cannot set rosters', async () => {
    await assertFails(setRoster(u1(), roster()));
    await assertFails(setRoster(user(), roster()));
  });

  it('the admin writes only rosterV1', async () => {
    await assertFails(
      updateDoc(doc(admin(), 'fantasyTeams/user1'), { rosterV1: roster(), seasonPoints: 5 }),
    );
    await assertFails(updateDoc(doc(admin(), 'fantasyTeams/user1'), { name: 'Admin was here' }));
    await assertFails(updateDoc(doc(admin(), 'fantasyTeams/user1'), { rosterV2: roster() }));
  });

  it('rejects rosters with the wrong shape', async () => {
    const r = roster();
    const bad = [
      null,
      r.slice(0, 5),
      [...r, { playerId: 'g', role: 'B' }],
      [{ ...r[0], role: 'B' }, ...r.slice(1)],
      [...r.slice(0, 5), { ...r[5], role: 'P' }],
      [...r.slice(0, 5), { ...r[5], role: 'X' }],
      [...r.slice(0, 5), { ...r[5], playerId: '' }],
      [...r.slice(0, 5), { ...r[5], extra: 1 }],
      roster(['a', 'b', 'c', 'd', 'e', 'a']),
    ];
    for (const rosterV1 of bad) {
      await assertFails(setRoster(admin(), rosterV1));
    }
  });

  it('rosters lock on opening day', async () => {
    await env.withSecurityRulesDisabled((ctx) =>
      setDoc(doc(ctx.firestore(), 'config/season'), { openingDay: Timestamp.fromMillis(0) }),
    );
    await assertFails(setRoster(admin(), roster()));
  });
});

describe('admins', () => {
  it('users read only their own admin flag and nobody writes it', async () => {
    await assertSucceeds(getDoc(doc(user(), 'admins/user1')));
    await assertFails(getDoc(doc(user(), 'admins/admin1')));
    await assertFails(setDoc(doc(admin(), 'admins/user1'), {}));
  });
});

describe('everything else', () => {
  it('is denied by default', async () => {
    await assertFails(getDoc(doc(admin(), 'rounds/r1')));
    await assertFails(setDoc(doc(admin(), 'rounds/r1'), {}));
  });
});
