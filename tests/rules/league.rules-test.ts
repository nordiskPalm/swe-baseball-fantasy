import {
  RulesTestEnvironment,
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  Firestore,
  Timestamp,
  arrayUnion,
  collection,
  increment,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { logoFor } from './app';

// League-scoped rules (Milestone 4): creating, joining, visibility and admins per league.
// The detailed roster and transfer rules are in league-rosters.rules-test.ts.

let env: RulesTestEnvironment;

const L = 'l1';
const CODE = 'JOIN01';
const as = (uid: string) => env.authenticatedContext(uid).firestore();
const anon = () => env.unauthenticatedContext().firestore();
/** Platform admin (admins/{uid}). */
const platform = () => as('admin1');
/** League admin of l1 only. */
const boss = () => as('boss');

const settings = { rosterLock: 'auto', transferPhase: 'closed', transferRound: null, maxTeams: 3 };
const player = { name: 'P', clubId: 'shk', positions: ['SS'], jersey: null, active: true };
const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
const roster = (roles = 'PPBBBB', playerIds = ids) =>
  playerIds.map((playerId, i) => ({ playerId, role: roles[i] === '-' ? null : roles[i] }));

const raw = (work: (db: Firestore) => Promise<unknown>) =>
  env.withSecurityRulesDisabled((ctx) => work(ctx.firestore()));

const leagueDoc = (overrides: Record<string, unknown> = {}) => ({
  name: 'Friends',
  season: 2027,
  ownerUid: 'boss',
  adminUids: ['boss'],
  joinCode: CODE,
  teamCount: 0,
  createdAt: Timestamp.now(),
  settings,
  ...overrides,
});

const newTeam = (uid: string, shortName = 'HAW', joinCode = CODE) => ({
  ownerUid: uid,
  name: 'Hawks',
  shortName,
  slogan: '',
  logo: logoFor(uid),
  createdAt: serverTimestamp(),
  rosterV1: null,
  rosterV2: null,
  transfersUsed: 0,
  seasonPoints: 0,
  joinCode,
});

/** Joins league `leagueId` like the app: team, short name, logo and teamCount + 1 in one batch. */
function join(db: Firestore, uid: string, count: number, team = newTeam(uid), leagueId = L) {
  const batch = writeBatch(db);
  batch.set(doc(db, `leagues/${leagueId}/teamCodes/${team.shortName}`), { uid });
  batch.set(doc(db, `leagues/${leagueId}/teamLogos/${team.logo.id}`), { uid });
  batch.set(doc(db, `leagues/${leagueId}/teams/${uid}`), team);
  batch.update(doc(db, `leagues/${leagueId}`), { teamCount: count + 1 });
  return batch.commit();
}

/** Creates a league like the app: league doc and its join code in one batch. */
function createLeague(db: Firestore, uid: string, id: string, code: string, extra = {}) {
  const batch = writeBatch(db);
  batch.set(doc(db, `leagues/${id}`), {
    ...leagueDoc({ ownerUid: uid, adminUids: [uid], joinCode: code, ...extra }),
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, `leagueCodes/${code}`), { leagueId: id, name: 'Friends' });
  return batch.commit();
}

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-swe-baseball-fantasy-leagues',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  });
});

afterAll(() => env.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  await raw(async (db) => {
    await setDoc(doc(db, 'admins/admin1'), {});
    // Everyone here has used an app code; access.rules-test.ts covers those who haven't.
    for (const uid of ['u1', 'u2', 'u3', 'u4', 'u9']) {
      await setDoc(doc(db, `access/${uid}`), { code: 'APPCODE2', name: uid });
    }
    await setDoc(doc(db, `leagues/${L}`), leagueDoc());
    await setDoc(doc(db, `leagueCodes/${CODE}`), { leagueId: L, name: 'Friends' });
    await setDoc(
      doc(db, 'leagues/l2'),
      leagueDoc({ ownerUid: 'boss2', adminUids: ['boss2'], joinCode: 'OTHER1' }),
    );
    await setDoc(doc(db, 'leagueCodes/OTHER1'), { leagueId: 'l2', name: 'Friends' });
    for (const id of [...ids, 'g', 'h', 'z']) {
      await setDoc(doc(db, `players/${id}`), { ...player, active: id !== 'z' });
    }
  });
});

describe('creating leagues', () => {
  it('anyone signed in creates a league with its join code and is its admin', async () => {
    await assertSucceeds(createLeague(as('u9'), 'u9', 'new', 'NEWCODE'));
    await assertSucceeds(getDoc(doc(as('u9'), 'leagues/new')));
  });

  it('rejects bad leagues, someone else as admin, and a taken code', async () => {
    await assertFails(createLeague(anon(), 'u9', 'new', 'NEWCODE'));
    await assertFails(createLeague(as('u9'), 'boss', 'new', 'NEWCODE'));
    await assertFails(createLeague(as('u9'), 'u9', 'new', CODE));
    await assertFails(createLeague(as('u9'), 'u9', 'new', 'bad'));
    await assertFails(createLeague(as('u9'), 'u9', 'new', 'NEWCODE', { name: '' }));
    await assertFails(createLeague(as('u9'), 'u9', 'new', 'NEWCODE', { teamCount: 5 }));
    await assertFails(
      createLeague(as('u9'), 'u9', 'new', 'NEWCODE', { settings: { ...settings, maxTeams: 99 } }),
    );
    await assertFails(
      createLeague(as('u9'), 'u9', 'new', 'NEWCODE', { adminUids: ['u9', 'friend'] }),
    );
    // A league without its code doc.
    await assertFails(
      setDoc(doc(as('u9'), 'leagues/new'), {
        ...leagueDoc({ ownerUid: 'u9', adminUids: ['u9'], joinCode: 'NEWCODE' }),
        createdAt: serverTimestamp(),
      }),
    );
  });
});

describe('visibility', () => {
  it('only members, league admins and platform admins read a league', async () => {
    await assertFails(getDoc(doc(as('stranger'), `leagues/${L}`)));
    await assertFails(getDoc(doc(anon(), `leagues/${L}`)));
    await assertSucceeds(getDoc(doc(boss(), `leagues/${L}`)));
    await assertSucceeds(getDoc(doc(platform(), `leagues/${L}`)));
    await join(as('u1'), 'u1', 0);
    await assertSucceeds(getDoc(doc(as('u1'), `leagues/${L}`)));
    await assertSucceeds(getDocs(collection(as('u1'), `leagues/${L}/teams`)));
    await assertFails(getDocs(collection(as('stranger'), `leagues/${L}/teams`)));
    await assertFails(getDoc(doc(as('u1'), 'leagues/l2')));
  });

  it('nobody but the platform admin lists leagues; codes are read by id only', async () => {
    await assertFails(getDocs(collection(boss(), 'leagues')));
    await assertSucceeds(getDocs(collection(platform(), 'leagues')));
    await assertSucceeds(getDoc(doc(as('stranger'), `leagueCodes/${CODE}`)));
    await assertFails(getDocs(collection(as('stranger'), 'leagueCodes')));
    await assertFails(getDoc(doc(anon(), `leagueCodes/${CODE}`)));
  });
});

describe('joining', () => {
  it('joins with the code, a unique short name and teamCount + 1', async () => {
    await assertSucceeds(join(as('u1'), 'u1', 0));
    await assertSucceeds(join(as('u2'), 'u2', 1, newTeam('u2', 'FAL')));
  });

  it('rejects a wrong code, a taken short name, a second team and a missing count', async () => {
    await assertFails(join(as('u1'), 'u1', 0, newTeam('u1', 'HAW', 'OTHER1')));
    await join(as('u1'), 'u1', 0);
    await assertFails(join(as('u2'), 'u2', 1));
    // With a short name and a logo that are free.
    const second = { ...newTeam('u1', 'NEW'), logo: logoFor('u4') };
    await assertFails(join(as('u1'), 'u1', 1, second));
    const db = as('u3');
    const batch = writeBatch(db);
    batch.set(doc(db, `leagues/${L}/teamCodes/SOX`), { uid: 'u3' });
    batch.set(doc(db, `leagues/${L}/teamLogos/${logoFor('u3').id}`), { uid: 'u3' });
    batch.set(doc(db, `leagues/${L}/teams/u3`), newTeam('u3', 'SOX'));
    await assertFails(batch.commit());
  });

  it('stops at maxTeams', async () => {
    await join(as('u1'), 'u1', 0, newTeam('u1', 'AAA'));
    await join(as('u2'), 'u2', 1, newTeam('u2', 'BBB'));
    await join(as('u3'), 'u3', 2, newTeam('u3', 'CCC'));
    await assertFails(join(as('u4'), 'u4', 3, newTeam('u4', 'DDD')));
  });

  it('teamCount only moves with a new team', async () => {
    await assertFails(updateDoc(doc(as('u1'), `leagues/${L}`), { teamCount: 1 }));
  });

  it('short names are unique per league, not globally', async () => {
    await join(as('u1'), 'u1', 0);
    await assertSucceeds(join(as('u2'), 'u2', 0, newTeam('u2', 'HAW', 'OTHER1'), 'l2'));
  });
});

describe('league admins', () => {
  it('change name, settings and the join code of their own league only', async () => {
    await assertSucceeds(
      updateDoc(doc(boss(), `leagues/${L}`), { settings: { ...settings, rosterLock: 'open' } }),
    );
    await assertFails(
      updateDoc(doc(boss(), 'leagues/l2'), { settings: { ...settings, rosterLock: 'open' } }),
    );
    await assertFails(updateDoc(doc(boss(), `leagues/${L}`), { adminUids: ['boss', 'friend'] }));
    await assertFails(
      updateDoc(doc(boss(), `leagues/${L}`), { settings: { ...settings, maxTeams: 1 } }),
    );
    await assertFails(
      updateDoc(doc(as('u1'), `leagues/${L}`), { settings: { ...settings, rosterLock: 'open' } }),
    );
  });

  it('replace the join code, releasing the old one', async () => {
    const db = boss();
    const batch = writeBatch(db);
    batch.update(doc(db, `leagues/${L}`), { joinCode: 'NEWONE' });
    batch.set(doc(db, 'leagueCodes/NEWONE'), { leagueId: L, name: 'Friends' });
    batch.delete(doc(db, `leagueCodes/${CODE}`));
    await assertSucceeds(batch.commit());
    await assertFails(join(as('u1'), 'u1', 0));
    await assertSucceeds(join(as('u1'), 'u1', 0, newTeam('u1', 'HAW', 'NEWONE')));
  });

  it('cannot take over another league code', async () => {
    const db = boss();
    const batch = writeBatch(db);
    batch.update(doc(db, `leagues/${L}`), { joinCode: 'OTHER1' });
    batch.set(doc(db, 'leagueCodes/OTHER1'), { leagueId: L, name: 'Friends' });
    await assertFails(batch.commit());
  });
});

describe('platform data', () => {
  it('seasons are public and written by the platform admin only', async () => {
    const day = { openingDay: Timestamp.fromMillis(0) };
    await assertFails(setDoc(doc(boss(), 'seasons/2027'), day));
    await assertSucceeds(setDoc(doc(platform(), 'seasons/2027'), day));
    await assertFails(setDoc(doc(platform(), 'seasons/2027'), { openingDay: 'soon' }));
    await assertSucceeds(getDoc(doc(anon(), 'seasons/2027')));
  });

  it('users keep their own league list', async () => {
    await assertSucceeds(setDoc(doc(as('u1'), 'users/u1'), { leagueIds: [L] }));
    await assertSucceeds(getDoc(doc(as('u1'), 'users/u1')));
    await assertFails(getDoc(doc(as('u2'), 'users/u1')));
    await assertFails(setDoc(doc(as('u2'), 'users/u1'), { leagueIds: [] }));
    await assertFails(setDoc(doc(as('u1'), 'users/u1'), { leagueIds: [L], admin: true }));
    await assertSucceeds(setDoc(doc(platform(), 'users/u1'), { leagueIds: [L, 'l2'] }));
  });
});

describe('rosters in a league', () => {
  const setRoster = (db: Firestore, rosterV1: unknown) =>
    updateDoc(doc(db, `leagues/${L}/teams/u1`), { rosterV1 });
  const setOpeningDay = (ms: number) =>
    raw((db) => setDoc(doc(db, 'seasons/2027'), { openingDay: Timestamp.fromMillis(ms) }));
  const setSettings = (s: Record<string, unknown>) =>
    raw((db) => updateDoc(doc(db, `leagues/${L}`), { settings: { ...settings, ...s } }));

  beforeEach(() => join(as('u1'), 'u1', 0));

  it('the league admin drafts, the owner sets roles, others cannot', async () => {
    await assertSucceeds(setRoster(boss(), roster('------')));
    await assertFails(setRoster(as('boss2'), roster('------')));
    await assertFails(setRoster(as('u1'), roster('------', ['a', 'b', 'c', 'd', 'e', 'g'])));
    await assertSucceeds(setRoster(as('u1'), roster('PPBBBB')));
  });

  it('opening day comes from seasons/{year} and locks rosters and team details', async () => {
    await raw((db) => setRoster(db, roster('------')));
    await setOpeningDay(0);
    await assertFails(setRoster(as('u1'), roster('PPBBBB')));
    await assertFails(updateDoc(doc(as('u1'), `leagues/${L}/teams/u1`), { slogan: 'Late' }));
    // The league admin can still fill in missing roles.
    await assertSucceeds(setRoster(boss(), roster('PPBBBB')));
  });

  it('the roster lock is a league setting', async () => {
    await raw((db) => setRoster(db, roster('PPBBBB')));
    await setOpeningDay(0);
    await setSettings({ rosterLock: 'open' });
    await assertSucceeds(setRoster(as('u1'), roster('BBPPBB')));
    await setSettings({ rosterLock: 'locked' });
    await setOpeningDay(Date.now() + 86_400_000);
    await assertFails(setRoster(as('u1'), roster('PPBBBB')));
  });
});

describe('transfers in a league', () => {
  const reserve = (uid: string, playerId: string, turn: number) => {
    const db = as(uid);
    const batch = writeBatch(db);
    batch.set(doc(db, `leagues/${L}/ownership/${playerId}`), { uid, reserved: true });
    batch.update(doc(db, `leagues/${L}/teams/${uid}`), { reservation: playerId });
    batch.update(doc(db, `leagues/${L}/meta/reservations`), { turn: turn + 1 });
    return batch.commit();
  };
  const swap = (inId: string, outId: string, v2: unknown, used: number, claim = false) => {
    const db = as('u1');
    const batch = writeBatch(db);
    if (claim) batch.update(doc(db, `leagues/${L}/ownership/${inId}`), { reserved: false });
    else batch.set(doc(db, `leagues/${L}/ownership/${inId}`), { uid: 'u1', reserved: false });
    batch.delete(doc(db, `leagues/${L}/ownership/${outId}`));
    batch.update(doc(db, `leagues/${L}/teams/u1`), {
      rosterV2: v2,
      transfersUsed: used,
      ...(claim ? { reservation: null } : {}),
    });
    return batch.commit();
  };
  const setPhase = (transferPhase: string) =>
    raw((db) => updateDoc(doc(db, `leagues/${L}`), { settings: { ...settings, transferPhase } }));

  beforeEach(async () => {
    await join(as('u1'), 'u1', 0);
    await join(as('u2'), 'u2', 1, newTeam('u2', 'FAL'));
    await raw(async (db) => {
      await updateDoc(doc(db, `leagues/${L}/teams/u1`), { rosterV1: roster() });
      for (const id of ids)
        await setDoc(doc(db, `leagues/${L}/ownership/${id}`), { uid: 'u1', reserved: false });
      await setDoc(doc(db, `leagues/${L}/meta/reservations`), { order: ['u1', 'u2'], turn: 0 });
    });
  });

  it('reserve on your turn in the pre-window, then claim it when the window opens', async () => {
    await setPhase('reservations');
    await assertFails(reserve('u2', 'g', 0));
    await assertSucceeds(reserve('u1', 'g', 0));
    await assertSucceeds(updateDoc(doc(as('u2'), `leagues/${L}/meta/reservations`), { turn: 2 }));
    await setPhase('open');
    await assertSucceeds(swap('g', 'a', roster('PPBBBB', ['g', ...ids.slice(1)]), 1, true));
    await assertSucceeds(swap('h', 'b', roster('PPBBBB', ['g', 'h', ...ids.slice(2)]), 2));
  });

  it('ownership is per league and checked on every swap', async () => {
    await setPhase('open');
    await raw((db) => setDoc(doc(db, `leagues/${L}/ownership/h`), { uid: 'u2', reserved: false }));
    await assertFails(swap('h', 'a', roster('PPBBBB', ['h', ...ids.slice(1)]), 1));
    // The same player is free in another league.
    await assertSucceeds(swap('g', 'a', roster('PPBBBB', ['g', ...ids.slice(1)]), 1));
  });

  it('the phase is a league setting, and only the league admin runs it', async () => {
    await assertFails(swap('g', 'a', roster('PPBBBB', ['g', ...ids.slice(1)]), 1));
    await assertFails(
      setDoc(doc(as('u1'), `leagues/${L}/meta/reservations`), { order: ['u1'], turn: 0 }),
    );
    await assertSucceeds(
      setDoc(doc(boss(), `leagues/${L}/meta/reservations`), { order: ['u2', 'u1'], turn: 0 }),
    );
    await assertFails(
      setDoc(doc(as('boss2'), `leagues/${L}/meta/reservations`), { order: ['u2'], turn: 0 }),
    );
    await assertSucceeds(
      setDoc(doc(boss(), `leagues/${L}/ownership/z`), { uid: 'u2', reserved: false }),
    );
  });

  it('members read ownership and the turn; others do not', async () => {
    await assertSucceeds(getDoc(doc(as('u2'), `leagues/${L}/ownership/a`)));
    await assertSucceeds(getDoc(doc(as('u2'), `leagues/${L}/meta/reservations`)));
    await assertFails(getDoc(doc(as('stranger'), `leagues/${L}/ownership/a`)));
  });

  it('nobody deletes a team', async () => {
    await assertFails(deleteDoc(doc(boss(), `leagues/${L}/teams/u1`)));
  });
});

describe("the app's writes", () => {
  it('a non-member joins with increment(1) and adds the league to users/{uid}', async () => {
    const db = as('u1');
    const batch = writeBatch(db);
    batch.set(doc(db, `leagues/${L}/teamCodes/HAW`), { uid: 'u1' });
    batch.set(doc(db, `leagues/${L}/teamLogos/${logoFor('u1').id}`), { uid: 'u1' });
    batch.set(doc(db, `leagues/${L}/teams/u1`), newTeam('u1'));
    batch.update(doc(db, `leagues/${L}`), { teamCount: increment(1) });
    batch.set(doc(db, 'users/u1'), { leagueIds: arrayUnion(L) }, { merge: true });
    await assertSucceeds(batch.commit());
  });

  it('a non-member checks a short name and their own (missing) team before joining', async () => {
    const db = as('u1');
    await assertSucceeds(getDoc(doc(db, `leagues/${L}/teamCodes/ZZZ`)));
    await assertSucceeds(getDoc(doc(db, `leagues/${L}/teams/u1`)));
    await assertFails(getDoc(doc(db, `leagues/${L}/teams/owner2`)));
    await assertFails(getDocs(collection(db, `leagues/${L}/teamCodes`)));
  });

  it('a user creates a league as the app does, with it in their league list', async () => {
    const db = as('u9');
    const batch = writeBatch(db);
    batch.set(doc(db, 'leagues/mine'), {
      ...leagueDoc({ ownerUid: 'u9', adminUids: ['u9'], joinCode: 'MINE23', name: 'Mine' }),
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'leagueCodes/MINE23'), { leagueId: 'mine', name: 'Mine' });
    batch.set(doc(db, 'users/u9'), { leagueIds: arrayUnion('mine') }, { merge: true });
    await assertSucceeds(batch.commit());
    await assertSucceeds(getDoc(doc(db, 'leagues/mine')));
  });

  it('the league admin renames the league and its code entry together', async () => {
    const db = boss();
    const batch = writeBatch(db);
    batch.update(doc(db, `leagues/${L}`), { name: 'Renamed' });
    batch.update(doc(db, `leagueCodes/${CODE}`), { name: 'Renamed' });
    await assertSucceeds(batch.commit());
    await assertFails(updateDoc(doc(as('boss2'), `leagueCodes/${CODE}`), { name: 'Hijack' }));
  });

  it('the platform admin migrates data into a new league, and can repeat it', async () => {
    const migrate = async () => {
      const db = platform();
      const first = writeBatch(db);
      first.set(doc(db, 'leagues/default'), {
        ...leagueDoc({ ownerUid: 'admin1', adminUids: ['admin1'], joinCode: 'PILOT2' }),
        createdAt: serverTimestamp(),
      });
      first.set(doc(db, 'leagueCodes/PILOT2'), { leagueId: 'default', name: 'Pilot league' });
      await first.commit();
      const rest = writeBatch(db);
      rest.set(doc(db, 'leagues/default/teams/u1'), {
        ...newTeam('u1', 'HAW', 'PILOT2'),
        createdAt: Timestamp.now(),
        rosterV1: roster(),
      });
      rest.set(doc(db, 'leagues/default/teamCodes/HAW'), { uid: 'u1' });
      rest.set(doc(db, 'leagues/default/ownership/a'), { uid: 'u1', reserved: false });
      rest.set(doc(db, 'leagues/default/meta/reservations'), { order: ['u1'], turn: 0 });
      rest.set(doc(db, 'seasons/2027'), { openingDay: Timestamp.fromMillis(0) });
      rest.set(doc(db, 'users/u1'), { leagueIds: arrayUnion('default') }, { merge: true });
      await rest.commit();
    };
    await assertSucceeds(migrate());
    await assertSucceeds(migrate());
    await assertSucceeds(getDoc(doc(as('u1'), 'leagues/default')));
  });
});

describe('platform admin and archived leagues', () => {
  const archive = (archived: boolean) =>
    raw((db) => updateDoc(doc(db, `leagues/${L}`), { archived }));
  const setSettings = (s: Record<string, unknown>) =>
    raw((db) => updateDoc(doc(db, `leagues/${L}`), { settings: { ...settings, ...s } }));
  const team = (db: Firestore) => doc(db, `leagues/${L}/teams/u1`);

  const rename = () => {
    const db = boss();
    const batch = writeBatch(db);
    batch.update(doc(db, `leagues/${L}`), { name: 'Renamed' });
    batch.update(doc(db, `leagueCodes/${CODE}`), { name: 'Renamed' });
    return batch.commit();
  };
  const newCode = () => {
    const db = boss();
    const batch = writeBatch(db);
    batch.set(doc(db, 'leagueCodes/NEWONE'), { leagueId: L, name: 'Friends' });
    batch.update(doc(db, `leagues/${L}`), { joinCode: 'NEWONE' });
    batch.delete(doc(db, `leagueCodes/${CODE}`));
    return batch.commit();
  };
  const reserve = () => {
    const db = as('u1');
    const batch = writeBatch(db);
    batch.set(doc(db, `leagues/${L}/ownership/g`), { uid: 'u1', reserved: true });
    batch.update(team(db), { reservation: 'g' });
    batch.update(doc(db, `leagues/${L}/meta/reservations`), { turn: 1 });
    return batch.commit();
  };
  const swap = () => {
    const db = as('u1');
    const batch = writeBatch(db);
    batch.set(doc(db, `leagues/${L}/ownership/g`), { uid: 'u1', reserved: false });
    batch.delete(doc(db, `leagues/${L}/ownership/f`));
    batch.update(team(db), {
      rosterV2: roster('PPBBBB', ['a', 'b', 'c', 'd', 'e', 'g']),
      transfersUsed: 1,
    });
    return batch.commit();
  };

  beforeEach(async () => {
    await join(as('u1'), 'u1', 0);
    await raw(async (db) => {
      await updateDoc(team(db), { rosterV1: roster('PPBBBB') });
      await setDoc(doc(db, `leagues/${L}/meta/reservations`), { order: ['u1'], turn: 0 });
      for (const id of ids) {
        await setDoc(doc(db, `leagues/${L}/ownership/${id}`), { uid: 'u1', reserved: false });
      }
    });
  });

  it('only the platform admin archives a league and changes its admins', async () => {
    const admin2 = { adminUids: arrayUnion('u1') };
    await assertFails(updateDoc(doc(boss(), `leagues/${L}`), { archived: true }));
    await assertFails(updateDoc(doc(boss(), `leagues/${L}`), admin2));
    await assertSucceeds(updateDoc(doc(platform(), `leagues/${L}`), { archived: true }));
    await assertFails(updateDoc(doc(boss(), `leagues/${L}`), { archived: false }));
    await assertSucceeds(updateDoc(doc(platform(), `leagues/${L}`), { archived: false }));

    const db = platform();
    const batch = writeBatch(db);
    batch.update(doc(db, `leagues/${L}`), admin2);
    batch.set(doc(db, 'users/u1'), { leagueIds: arrayUnion(L) }, { merge: true });
    await assertSucceeds(batch.commit());
    await assertSucceeds(updateDoc(doc(as('u1'), `leagues/${L}/teams/u1`), { slogan: 'Boss' }));
  });

  it('a new league cannot start out archived', async () => {
    await assertFails(createLeague(as('u9'), 'u9', 'new', 'NEWCODE', { archived: true }));
  });

  it('members and league admins still read an archived league', async () => {
    await archive(true);
    for (const db of [as('u1'), boss()]) {
      await assertSucceeds(getDoc(doc(db, `leagues/${L}`)));
      await assertSucceeds(getDocs(collection(db, `leagues/${L}/teams`)));
      await assertSucceeds(getDocs(collection(db, `leagues/${L}/ownership`)));
    }
    await assertFails(getDoc(doc(as('stranger'), `leagues/${L}`)));
  });

  // Each write must fail while archived and work again after restoring, so a write that is
  // broken for another reason can't pass as "blocked".
  const writes: [string, Record<string, unknown>, () => Promise<unknown>][] = [
    ['joining', {}, () => join(as('u2'), 'u2', 1, newTeam('u2', 'FAL'))],
    ['team details', {}, () => updateDoc(team(as('u1')), { slogan: 'Hi' })],
    ['roles', {}, () => updateDoc(team(as('u1')), { rosterV1: roster('BBPPBB') })],
    ['the draft', {}, () => updateDoc(team(boss()), { rosterV1: roster('------') })],
    ['league settings', {}, () => updateDoc(doc(boss(), `leagues/${L}`), { settings })],
    ['renaming', {}, rename],
    ['a new join code', {}, newCode],
    ['ownership', {}, () => deleteDoc(doc(boss(), `leagues/${L}/ownership/a`))],
    [
      'the turn order',
      {},
      () => setDoc(doc(boss(), `leagues/${L}/meta/reservations`), { order: ['u1'], turn: 0 }),
    ],
    ['removing a reservation', {}, () => updateDoc(team(boss()), { reservation: null })],
    ['reserving', { transferPhase: 'reservations' }, reserve],
    ['swapping', { transferPhase: 'open' }, swap],
  ];
  for (const [name, leagueSettings, write] of writes) {
    it(`blocks ${name} while archived`, async () => {
      await setSettings(leagueSettings);
      await archive(true);
      await assertFails(write());
      await archive(false);
      await assertSucceeds(write());
    });
  }

  it('an admin cannot fill in missing roles in an archived league', async () => {
    await raw((db) => updateDoc(team(db), { rosterV1: roster('------') }));
    await setSettings({ rosterLock: 'locked' });
    await archive(true);
    await assertFails(updateDoc(team(boss()), { rosterV1: roster('PPBBBB') }));
    await archive(false);
    await assertSucceeds(updateDoc(team(boss()), { rosterV1: roster('PPBBBB') }));
  });
});

describe('scores', () => {
  const paths = [`leagues/${L}/roundScores/2027-1`, `leagues/${L}/meta/standings`];
  beforeEach(() =>
    raw(async (db) => {
      for (const path of paths) await setDoc(doc(db, path), { season: 2027 });
    }),
  );

  it('are read by members only', async () => {
    await join(as('u1'), 'u1', 0);
    for (const path of paths) {
      for (const db of [as('u1'), boss(), platform()]) await assertSucceeds(getDoc(doc(db, path)));
      for (const db of [as('stranger'), anon()]) await assertFails(getDoc(doc(db, path)));
    }
  });

  it('are written by the platform admin only, not by league admins or owners', async () => {
    await join(as('u1'), 'u1', 0);
    for (const path of paths) {
      await assertSucceeds(setDoc(doc(platform(), path), { season: 2027 }));
      for (const db of [as('u1'), boss()]) {
        await assertFails(setDoc(doc(db, path), { season: 1 }));
        await assertFails(deleteDoc(doc(db, path)));
      }
    }
    for (const db of [as('u1'), boss()]) {
      await assertFails(updateDoc(doc(db, `leagues/${L}/teams/u1`), { seasonPoints: 99 }));
    }
    await assertSucceeds(updateDoc(doc(platform(), `leagues/${L}/teams/u1`), { seasonPoints: 9 }));
    // League admins still run the turn order.
    await assertSucceeds(
      setDoc(doc(boss(), `leagues/${L}/meta/reservations`), { order: ['u1'], turn: 0 }),
    );
  });
});
