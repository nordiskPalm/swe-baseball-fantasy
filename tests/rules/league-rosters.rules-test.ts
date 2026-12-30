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
  increment,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { TeamLogo } from '../../src/app/core/team-logo';
import { logoFor } from './app';

// The detailed team, roster and transfer rules, inside one league (l1). Ported from the
// single-league suite when the legacy paths were removed. league.rules-test.ts covers
// what is new with leagues: creating, joining, visibility and admins per league.

let env: RulesTestEnvironment;

const CODE = 'JOIN01';
const SEASON = 2027;
const baseSettings = {
  rosterLock: 'auto',
  transferPhase: 'closed',
  transferRound: null,
  maxTeams: 10,
};
const player = {
  name: 'Anna Andersson',
  clubId: 'shk',
  positions: ['P', 'SS'],
  jersey: 12,
  active: true,
};

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-swe-baseball-fantasy-rosters',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  });
});

afterAll(() => env.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    for (const uid of ['user1', 'user2']) {
      await setDoc(doc(db, `access/${uid}`), { code: 'APPCODE2', name: uid });
    }
    await setDoc(doc(db, 'leagues/l1'), {
      name: 'Friends',
      season: SEASON,
      ownerUid: 'boss',
      adminUids: ['boss'],
      joinCode: CODE,
      teamCount: 0,
      createdAt: Timestamp.now(),
      settings: baseSettings,
    });
    await setDoc(doc(db, `leagueCodes/${CODE}`), { leagueId: 'l1', name: 'Friends' });
  });
});

const anon = () => env.unauthenticatedContext().firestore();
/** The league admin of l1 (not a platform admin). */
const admin = () => env.authenticatedContext('boss').firestore();

/**
 * Season facts and league settings, as the tests need them: `openingDay` goes to
 * seasons/{year} (removed when not given), the rest to the league's settings.
 */
const setSeason = (season: {
  openingDay?: Timestamp;
  rosterLock?: string;
  transferPhase?: string;
}) =>
  env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const { openingDay, ...rest } = season;
    if (openingDay) await setDoc(doc(db, `seasons/${SEASON}`), { openingDay });
    else await deleteDoc(doc(db, `seasons/${SEASON}`));
    await updateDoc(doc(db, 'leagues/l1'), { settings: { ...baseSettings, ...rest } });
  });

/** A league admin (or not) changes settings, like the app: the whole settings map. */
const setSettings = (db: Firestore, change: Record<string, unknown>) =>
  updateDoc(doc(db, 'leagues/l1'), { settings: { ...baseSettings, ...change } });

const newTeam = (uid: string, shortName = 'HAW') => ({
  ownerUid: uid,
  name: 'Hawks',
  shortName,
  slogan: 'Fly high',
  logo: logoFor(uid),
  createdAt: serverTimestamp(),
  rosterV1: null,
  rosterV2: null,
  transfersUsed: 0,
  seasonPoints: 0,
  joinCode: CODE,
});

/** Joins l1 like the app: short name, logo, team and teamCount + 1 in one batch. */
function createTeam(
  db: Firestore,
  uid: string,
  team: Record<string, unknown> & { logo: TeamLogo } = newTeam(uid),
) {
  const batch = writeBatch(db);
  batch.set(doc(db, `leagues/l1/teamLogos/${team.logo.id}`), { uid });
  batch.set(doc(db, `leagues/l1/teamCodes/${team['shortName']}`), { uid });
  batch.set(doc(db, `leagues/l1/teams/${uid}`), team);
  batch.update(doc(db, 'leagues/l1'), { teamCount: increment(1) });
  return batch.commit();
}

/** Changes the code: reserve the new one, release the old one, update the team. */
function changeCode(db: Firestore, uid: string, from: string, to: string) {
  const batch = writeBatch(db);
  batch.set(doc(db, `leagues/l1/teamCodes/${to}`), { uid });
  batch.delete(doc(db, `leagues/l1/teamCodes/${from}`));
  batch.update(doc(db, `leagues/l1/teams/${uid}`), { shortName: to });
  return batch.commit();
}

describe('fantasy teams', () => {
  const u1 = () => env.authenticatedContext('user1').firestore();
  const u2 = () => env.authenticatedContext('user2').firestore();
  const setOpeningDay = (ms: number) => setSeason({ openingDay: Timestamp.fromMillis(ms) });

  it('a user creates their own team with a reserved code', async () => {
    await assertSucceeds(createTeam(u1(), 'user1'));
    // Teams are for members: user2 reads them once they have joined.
    await assertFails(getDoc(doc(u2(), 'leagues/l1/teams/user1')));
    await assertFails(getDoc(doc(anon(), 'leagues/l1/teams/user1')));
    await createTeam(u2(), 'user2', newTeam('user2', 'FAL'));
    await assertSucceeds(getDoc(doc(u2(), 'leagues/l1/teams/user1')));
  });

  it('accepts Å, Ä and Ö in the code and an empty slogan', async () => {
    await assertSucceeds(createTeam(u1(), 'user1', { ...newTeam('user1', 'ÅÄÖ'), slogan: '' }));
  });

  it('cannot create a team for someone else or a second time', async () => {
    await assertFails(createTeam(u1(), 'user2', newTeam('user2')));
    await assertSucceeds(createTeam(u1(), 'user1'));
    // With a short name and a logo that are free.
    const second = { ...newTeam('user1', 'NEW'), logo: logoFor('boss') };
    await assertFails(createTeam(u1(), 'user1', second));
  });

  it('short names are unique', async () => {
    await assertSucceeds(createTeam(u1(), 'user1'));
    await assertFails(createTeam(u2(), 'user2'));
    await assertSucceeds(createTeam(u2(), 'user2', newTeam('user2', 'FAL')));
  });

  it('needs the code reserved in the same batch', async () => {
    const db = u1();
    const batch = writeBatch(db);
    batch.set(doc(db, `leagues/l1/teamLogos/${logoFor('user1').id}`), { uid: 'user1' });
    batch.set(doc(db, 'leagues/l1/teams/user1'), newTeam('user1'));
    batch.update(doc(db, 'leagues/l1'), { teamCount: increment(1) });
    await assertFails(batch.commit());
    await assertFails(setDoc(doc(u1(), 'leagues/l1/teamCodes/HAW'), { uid: 'user1' }));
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
      updateDoc(doc(u1(), 'leagues/l1/teams/user1'), { name: 'Hawks II', slogan: '' }),
    );
    await assertSucceeds(changeCode(u1(), 'user1', 'HAW', 'HWK'));
    // The old code is free again.
    await assertSucceeds(createTeam(u2(), 'user2', newTeam('user2', 'HAW')));
  });

  it('nobody else edits the team, and users never edit rosters or points', async () => {
    await createTeam(u1(), 'user1');
    await assertFails(updateDoc(doc(u2(), 'leagues/l1/teams/user1'), { name: 'Mine now' }));
    await assertFails(updateDoc(doc(u1(), 'leagues/l1/teams/user1'), { rosterV1: [] }));
    await assertFails(updateDoc(doc(u1(), 'leagues/l1/teams/user1'), { seasonPoints: 9 }));
    await assertFails(deleteDoc(doc(u1(), 'leagues/l1/teams/user1')));
  });

  it('a code in use cannot be released or taken over', async () => {
    await createTeam(u1(), 'user1');
    await assertFails(deleteDoc(doc(u1(), 'leagues/l1/teamCodes/HAW')));
    await assertFails(deleteDoc(doc(u2(), 'leagues/l1/teamCodes/HAW')));
    await assertFails(setDoc(doc(u2(), 'leagues/l1/teamCodes/HAW'), { uid: 'user2' }));
    // Switching to a code without reserving it fails.
    await assertFails(updateDoc(doc(u1(), 'leagues/l1/teams/user1'), { shortName: 'HWK' }));
  });

  it('team details are locked from opening day', async () => {
    await createTeam(u1(), 'user1');
    await setOpeningDay(Date.now() + 86_400_000);
    await assertSucceeds(updateDoc(doc(u1(), 'leagues/l1/teams/user1'), { slogan: 'Still open' }));
    await setOpeningDay(0);
    await assertFails(updateDoc(doc(u1(), 'leagues/l1/teams/user1'), { slogan: 'Too late' }));
    await assertFails(changeCode(u1(), 'user1', 'HAW', 'HWK'));
  });
});

describe('draft rosters and roles', () => {
  const u1 = () => env.authenticatedContext('user1').firestore();
  const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
  /** One role letter per player, '-' = not set. */
  const roster = (roles = '------', playerIds = ids) =>
    playerIds.map((playerId, i) => ({ playerId, role: roles[i] === '-' ? null : roles[i] }));
  const setRoster = (db: Firestore, rosterV1: unknown) =>
    updateDoc(doc(db, 'leagues/l1/teams/user1'), { rosterV1 });
  const setOpeningDay = (ms: number) => setSeason({ openingDay: Timestamp.fromMillis(ms) });
  const seed = (rosterV1: unknown) =>
    env.withSecurityRulesDisabled((ctx) =>
      updateDoc(doc(ctx.firestore(), 'leagues/l1/teams/user1'), { rosterV1 }),
    );

  beforeEach(() => createTeam(u1(), 'user1'));

  it('the admin drafts players without roles, and keeps roles on a re-draft', async () => {
    await assertSucceeds(setRoster(admin(), roster()));
    await assertSucceeds(setRoster(admin(), roster('PPBBB-', ['a', 'b', 'c', 'd', 'e', 'g'])));
  });

  it('other users cannot draft, and owners cannot draft themselves', async () => {
    await assertFails(setRoster(u1(), roster()));
    await assertFails(setRoster(env.authenticatedContext('user2').firestore(), roster()));
    await assertFails(setRoster(u1(), roster('PPBBBB')));
  });

  it('the admin writes only rosterV1', async () => {
    await assertFails(
      updateDoc(doc(admin(), 'leagues/l1/teams/user1'), { rosterV1: roster(), seasonPoints: 5 }),
    );
    await assertFails(
      updateDoc(doc(admin(), 'leagues/l1/teams/user1'), { name: 'Admin was here' }),
    );
    await assertFails(updateDoc(doc(admin(), 'leagues/l1/teams/user1'), { rosterV2: roster() }));
  });

  it('rejects rosters with the wrong shape', async () => {
    const r = roster();
    const bad = [
      null,
      r.slice(0, 5),
      [...r, { playerId: 'g', role: null }],
      [...r.slice(0, 5), { ...r[5], role: 'X' }],
      [...r.slice(0, 5), { ...r[5], playerId: '' }],
      [...r.slice(0, 5), { ...r[5], extra: 1 }],
      roster('------', ['a', 'b', 'c', 'd', 'e', 'a']),
      roster('PPP---'),
      roster('BBBBB-'),
    ];
    for (const rosterV1 of bad) {
      await assertFails(setRoster(admin(), rosterV1));
    }
  });

  it('the owner sets 2 P + 4 B for the drafted players', async () => {
    await seed(roster());
    await assertSucceeds(setRoster(u1(), roster('BPBPBB')));
    await assertSucceeds(setRoster(u1(), roster('PPBBBB')));
  });

  it('the owner cannot change players, order, or save incomplete roles', async () => {
    await seed(roster());
    const bad = [
      roster('PPBBBB', ['a', 'b', 'c', 'd', 'e', 'g']),
      roster('PPBBBB', ['b', 'a', 'c', 'd', 'e', 'f']),
      roster('PPPBBB'),
      roster('PBBBBB'),
      roster('PPBBB-'),
    ];
    for (const rosterV1 of bad) {
      await assertFails(setRoster(u1(), rosterV1));
    }
  });

  it("others cannot set the owner's roles", async () => {
    await seed(roster());
    await assertFails(setRoster(env.authenticatedContext('user2').firestore(), roster('PPBBBB')));
  });

  it('rosters and roles lock on opening day for the owner', async () => {
    await seed(roster());
    await setOpeningDay(0);
    await assertFails(setRoster(u1(), roster('PPBBBB')));
    await assertFails(setRoster(admin(), roster('------', ['a', 'b', 'c', 'd', 'e', 'g'])));
  });

  it('after opening day the admin sets roles only for a team that has none', async () => {
    await seed(roster('PB----'));
    await setOpeningDay(0);
    await assertFails(setRoster(admin(), roster('PBB---')));
    await assertFails(setRoster(admin(), roster('PPBBBB', ['a', 'b', 'c', 'd', 'e', 'g'])));
    await assertSucceeds(setRoster(admin(), roster('PPBBBB')));
    // Once complete, roles are locked for the admin too.
    await assertFails(setRoster(admin(), roster('BBPPBB')));
  });
});

describe('a league admin with their own team', () => {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
  const roster = (players: string[], roles?: string) =>
    players.map((playerId, i) => ({ playerId, role: roles ? roles[i] : null }));
  const save = (rosterV1: unknown) =>
    updateDoc(doc(admin(), 'leagues/l1/teams/boss'), { rosterV1 });

  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'access/boss'), { code: 'APPCODE2', name: 'boss' });
    });
    await setSeason({ openingDay: Timestamp.fromMillis(Date.now() + 86_400_000) });
    await createTeam(admin(), 'boss', newTeam('boss'));
  });

  // The owner's rules come first and must leave enough of the 1000 expressions a request
  // may use for the admin's rules.
  it('changes their own team in the draft after it was saved', async () => {
    await assertSucceeds(save(roster(ids)));
    await assertSucceeds(save(roster(['g', ...ids.slice(1)])));
    await assertSucceeds(save(roster(['g', ...ids.slice(1)], 'PPBBBB')));
    await assertSucceeds(save(roster(ids, 'PPBBBB')));
    await assertSucceeds(save(roster([...ids].reverse())));
  });

  it('fills in their own missing roles after opening day, but nothing else', async () => {
    await assertSucceeds(save(roster(ids)));
    await setSeason({ openingDay: Timestamp.fromMillis(Date.now() - 86_400_000) });
    await assertFails(save(roster(['g', ...ids.slice(1)], 'PPBBBB')));
    await assertSucceeds(save(roster(ids, 'PPBBBB')));
    await assertFails(save(roster(ids, 'BPPBBB')));
  });
});

describe('roster lock setting', () => {
  const u1 = () => env.authenticatedContext('user1').firestore();
  const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
  const roster = (roles = '------', playerIds = ids) =>
    playerIds.map((playerId, i) => ({ playerId, role: roles[i] === '-' ? null : roles[i] }));
  const setRoster = (db: Firestore, rosterV1: unknown) =>
    updateDoc(doc(db, 'leagues/l1/teams/user1'), { rosterV1 });
  const past = Timestamp.fromMillis(0);
  const future = Timestamp.fromMillis(Date.now() + 86_400_000);

  beforeEach(async () => {
    await createTeam(u1(), 'user1');
    await env.withSecurityRulesDisabled((ctx) =>
      updateDoc(doc(ctx.firestore(), 'leagues/l1/teams/user1'), { rosterV1: roster('PPBBBB') }),
    );
  });

  it('open: rosters and roles change after opening day', async () => {
    await setSeason({ openingDay: past, rosterLock: 'open' });
    await assertSucceeds(setRoster(u1(), roster('BBPPBB')));
    await assertSucceeds(setRoster(admin(), roster('------', ['a', 'b', 'c', 'd', 'e', 'g'])));
  });

  it('open: team details still lock at opening day', async () => {
    await setSeason({ openingDay: past, rosterLock: 'open' });
    await assertFails(updateDoc(doc(u1(), 'leagues/l1/teams/user1'), { slogan: 'Too late' }));
  });

  it('locked: no roster or role changes before opening day', async () => {
    await setSeason({ openingDay: future, rosterLock: 'locked' });
    await assertFails(setRoster(u1(), roster('BBPPBB')));
    await assertFails(setRoster(admin(), roster('PPBBBB', ['a', 'b', 'c', 'd', 'e', 'g'])));
    // Team details follow opening day, not the roster lock.
    await assertSucceeds(updateDoc(doc(u1(), 'leagues/l1/teams/user1'), { slogan: 'Still open' }));
  });

  it('locked: the admin can still fill in missing roles', async () => {
    await env.withSecurityRulesDisabled((ctx) =>
      updateDoc(doc(ctx.firestore(), 'leagues/l1/teams/user1'), { rosterV1: roster() }),
    );
    await setSeason({ rosterLock: 'locked' });
    await assertSucceeds(setRoster(admin(), roster('PPBBBB')));
  });

  it('auto (or unset) follows opening day', async () => {
    await setSeason({ openingDay: future, rosterLock: 'auto' });
    await assertSucceeds(setRoster(u1(), roster('BBPPBB')));
    await setSeason({ openingDay: past });
    await assertFails(setRoster(u1(), roster('PPBBBB')));
  });

  it('only the league admin sets it, and only to a known mode', async () => {
    await assertFails(setSettings(u1(), { rosterLock: 'open' }));
    await assertFails(setSettings(admin(), { rosterLock: 'sometimes' }));
    await assertSucceeds(setSettings(admin(), { rosterLock: 'open' }));
  });
});

describe('transfers', () => {
  const u1 = () => env.authenticatedContext('user1').firestore();
  const u2 = () => env.authenticatedContext('user2').firestore();
  const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
  const ids2 = ['m', 'n', 'o', 'p', 'q', 'r'];
  const roster = (roles = 'PPBBBB', playerIds = ids) =>
    playerIds.map((playerId, i) => ({ playerId, role: roles[i] === '-' ? null : roles[i] }));
  const asAdmin = (work: (db: Firestore) => Promise<unknown>) =>
    env.withSecurityRulesDisabled((ctx) => work(ctx.firestore()));
  const setPhase = (transferPhase: string) =>
    setSeason({ openingDay: Timestamp.fromMillis(0), transferPhase });
  const own = (db: Firestore, id: string, uid: string, reserved = false) =>
    setDoc(doc(db, `leagues/l1/ownership/${id}`), { uid, reserved });

  /** Reserve on your turn: ownership doc, team reservation and turn + 1 in one batch. */
  const reserve = (db: Firestore, uid: string, playerId: string, turn: number) => {
    const batch = writeBatch(db);
    batch.set(doc(db, `leagues/l1/ownership/${playerId}`), { uid, reserved: true });
    batch.update(doc(db, `leagues/l1/teams/${uid}`), { reservation: playerId });
    batch.update(doc(db, 'leagues/l1/meta/reservations'), { turn: turn + 1 });
    return batch.commit();
  };

  /** Save a transfer roster for user1: ownership changes plus the team update. */
  const transfer = (
    db: Firestore,
    rosterV2: unknown,
    transfersUsed: number,
    ops: { add?: string[]; claim?: string[]; drop?: string[]; reservation?: null } = {},
  ) => {
    const batch = writeBatch(db);
    for (const id of ops.add ?? [])
      batch.set(doc(db, `leagues/l1/ownership/${id}`), { uid: 'user1', reserved: false });
    for (const id of ops.claim ?? [])
      batch.update(doc(db, `leagues/l1/ownership/${id}`), { reserved: false });
    for (const id of ops.drop ?? []) batch.delete(doc(db, `leagues/l1/ownership/${id}`));
    batch.update(doc(db, 'leagues/l1/teams/user1'), {
      rosterV2,
      transfersUsed,
      ...('reservation' in ops ? { reservation: null } : {}),
    });
    return batch.commit();
  };

  beforeEach(async () => {
    await createTeam(u1(), 'user1');
    await createTeam(u2(), 'user2', newTeam('user2', 'FAL'));
    await asAdmin(async (db) => {
      await updateDoc(doc(db, 'leagues/l1/teams/user1'), { rosterV1: roster() });
      await updateDoc(doc(db, 'leagues/l1/teams/user2'), { rosterV1: roster('PPBBBB', ids2) });
      for (const id of [...ids, ...ids2, 'g', 'h', 'i', 'z']) {
        await setDoc(doc(db, `players/${id}`), { ...player, active: id !== 'z' });
      }
      for (const id of ids) await own(db, id, 'user1');
      for (const id of ids2) await own(db, id, 'user2');
      await setDoc(doc(db, 'leagues/l1/meta/reservations'), { order: ['user1', 'user2'], turn: 0 });
    });
  });

  describe('pre-window', () => {
    beforeEach(() => setPhase('reservations'));

    it('the team whose turn it is reserves 1 free agent, and the turn moves on', async () => {
      await assertSucceeds(reserve(u1(), 'user1', 'g', 0));
      await assertSucceeds(reserve(u2(), 'user2', 'h', 1));
    });

    it('nobody reserves out of turn, twice, or without moving the turn', async () => {
      await assertFails(reserve(u2(), 'user2', 'g', 0));
      await assertSucceeds(reserve(u1(), 'user1', 'g', 0));
      await assertFails(reserve(u1(), 'user1', 'h', 1));
      const db2 = u2();
      const batch = writeBatch(db2);
      batch.set(doc(db2, 'leagues/l1/ownership/h'), { uid: 'user2', reserved: true });
      batch.update(doc(db2, 'leagues/l1/teams/user2'), { reservation: 'h' });
      await assertFails(batch.commit());
    });

    it('only free, active players can be reserved', async () => {
      await assertFails(reserve(u1(), 'user1', 'm', 0));
      await assertFails(reserve(u1(), 'user1', 'z', 0));
      await assertFails(reserve(u1(), 'user1', 'nobody', 0));
    });

    it('a team can skip its turn, and the admin can skip for it', async () => {
      await assertFails(updateDoc(doc(u2(), 'leagues/l1/meta/reservations'), { turn: 1 }));
      await assertSucceeds(updateDoc(doc(u1(), 'leagues/l1/meta/reservations'), { turn: 1 }));
      await assertFails(updateDoc(doc(u1(), 'leagues/l1/meta/reservations'), { turn: 2 }));
      await assertSucceeds(updateDoc(doc(admin(), 'leagues/l1/meta/reservations'), { turn: 2 }));
    });

    it('a reservation is final for the team; the admin removes it', async () => {
      await reserve(u1(), 'user1', 'g', 0);
      await assertFails(deleteDoc(doc(u1(), 'leagues/l1/ownership/g')));
      await assertFails(updateDoc(doc(u1(), 'leagues/l1/teams/user1'), { reservation: null }));
      const db = admin();
      const batch = writeBatch(db);
      batch.delete(doc(db, 'leagues/l1/ownership/g'));
      batch.update(doc(db, 'leagues/l1/teams/user1'), { reservation: null });
      await assertSucceeds(batch.commit());
    });

    it('no transfers before the window opens', async () => {
      await assertFails(
        transfer(u1(), roster('PPBBBB', ['g', ...ids.slice(1)]), 1, { add: ['g'], drop: ['a'] }),
      );
    });
  });

  describe('window open', () => {
    beforeEach(async () => {
      await setPhase('reservations');
      await reserve(u1(), 'user1', 'g', 0);
      await setPhase('open');
    });

    it('the owner swaps for free agents one at a time, with no limit', async () => {
      // Each swap is its own batch: the rules may evaluate 1000 expressions per request.
      const steps = [
        { ids: ['h', 'b', 'c', 'd', 'e', 'f'], used: 1, add: 'h', drop: 'a' },
        { ids: ['h', 'i', 'c', 'd', 'e', 'f'], used: 2, add: 'i', drop: 'b' },
        { ids: ['h', 'i', 'a', 'd', 'e', 'f'], used: 2, add: 'a', drop: 'c' },
        { ids: ['h', 'i', 'a', 'c', 'e', 'f'], used: 2, add: 'c', drop: 'd' },
        { ids: ['h', 'i', 'a', 'c', 'd', 'f'], used: 2, add: 'd', drop: 'e' },
      ];
      for (const step of steps) {
        await assertSucceeds(
          transfer(u1(), roster('PPBBBB', step.ids), step.used, {
            add: [step.add],
            drop: [step.drop],
          }),
        );
      }
    });

    it('the owner picks up their reservation and it is cleared', async () => {
      const v2 = roster('PPBBBB', ['g', ...ids.slice(1)]);
      await assertSucceeds(transfer(u1(), v2, 1, { claim: ['g'], drop: ['a'], reservation: null }));
    });

    it('nobody else can take a reserved or owned player', async () => {
      const db2 = u2();
      const batch = writeBatch(db2);
      batch.set(doc(db2, 'leagues/l1/ownership/g'), { uid: 'user2', reserved: false });
      await assertFails(batch.commit());
      await assertFails(
        transfer(u1(), roster('PPBBBB', ['m', ...ids.slice(1)]), 1, { add: ['m'], drop: ['a'] }),
      );
    });

    it('the roster must match ownership', async () => {
      // Without taking the player in /ownership.
      await assertFails(
        transfer(u1(), roster('PPBBBB', ['h', ...ids.slice(1)]), 1, { drop: ['a'] }),
      );
      // Taking a player who is not on the roster.
      await assertFails(transfer(u1(), roster(), 0, { add: ['h'] }));
      // Dropping another team's player.
      await assertFails(deleteDoc(doc(u1(), 'leagues/l1/ownership/m')));
    });

    it('counts transfers and needs complete roles', async () => {
      const v2 = roster('PPBBBB', ['h', ...ids.slice(1)]);
      await assertFails(transfer(u1(), v2, 0, { add: ['h'], drop: ['a'] }));
      await assertFails(
        transfer(u1(), roster('PPBBB-', ['h', ...ids.slice(1)]), 1, { add: ['h'], drop: ['a'] }),
      );
      await assertSucceeds(transfer(u1(), roster('BBPPBB'), 0));
    });

    it('inactive players cannot come in', async () => {
      await assertFails(
        transfer(u1(), roster('PPBBBB', ['z', ...ids.slice(1)]), 1, { add: ['z'], drop: ['a'] }),
      );
    });

    it('other users cannot change the roster, and no reservations now', async () => {
      await assertFails(
        updateDoc(doc(u2(), 'leagues/l1/teams/user1'), {
          rosterV2: roster('BBPPBB'),
          transfersUsed: 0,
        }),
      );
      await assertFails(reserve(u2(), 'user2', 'h', 1));
    });

    it('once transfers are saved, the draft roster is final', async () => {
      await setSeason({ rosterLock: 'open', transferPhase: 'open' });
      await assertSucceeds(transfer(u1(), roster('BBPPBB'), 0));
      await assertFails(
        updateDoc(doc(admin(), 'leagues/l1/teams/user1'), {
          rosterV1: roster('PPBBBB', ['a', 'b', 'c', 'd', 'e', 'z']),
        }),
      );
      await assertFails(
        updateDoc(doc(u1(), 'leagues/l1/teams/user1'), { rosterV1: roster('BBPPBB') }),
      );
    });
  });

  it('nothing changes while the window is closed', async () => {
    await setPhase('closed');
    await assertFails(transfer(u1(), roster('BBPPBB'), 0));
    await assertFails(reserve(u1(), 'user1', 'g', 0));
    await assertFails(updateDoc(doc(u1(), 'leagues/l1/meta/reservations'), { turn: 1 }));
  });

  it('only the league admin syncs ownership', async () => {
    await assertFails(
      setDoc(doc(u1(), 'leagues/l1/ownership/h'), { uid: 'user1', reserved: false }),
    );
    await assertSucceeds(
      setDoc(doc(admin(), 'leagues/l1/ownership/h'), { uid: 'user1', reserved: false }),
    );
    await assertFails(setDoc(doc(admin(), 'leagues/l1/ownership/i'), { uid: 'user1', extra: 1 }));
    await assertSucceeds(deleteDoc(doc(admin(), 'leagues/l1/ownership/h')));
    await assertFails(getDoc(doc(anon(), 'leagues/l1/ownership/a')));
  });

  it('only the league admin sets the phase and round, and only to valid values', async () => {
    await assertFails(setSettings(u1(), { transferPhase: 'open' }));
    await assertFails(setSettings(admin(), { transferPhase: 'maybe' }));
    await assertFails(setSettings(admin(), { transferRound: 0 }));
    await assertFails(setSettings(admin(), { transferRound: 2.5 }));
    await assertFails(setSettings(admin(), { transferRound: '5' }));
    await assertSucceeds(setSettings(admin(), { transferPhase: 'reservations', transferRound: 8 }));
    await assertSucceeds(setSettings(admin(), { transferRound: null }));
  });
});
