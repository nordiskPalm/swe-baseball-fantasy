import { RulesTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import {
  Firestore,
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AccessService } from '../../src/app/core/access.service';
import { DEFAULT_SETTINGS } from '../../src/app/models/league';
import { logoFor, serviceAs, startEnv } from './app';

// App codes (Milestone 9): only people who used one can create a league or join one.

let env: RulesTestEnvironment;
const CODE = 'APPCODE2';
const as = (uid: string) => env.authenticatedContext(uid).firestore() as unknown as Firestore;
const app = (uid: string) => serviceAs(env, uid, AccessService);
const raw = (work: (db: Firestore) => Promise<unknown>) =>
  env.withSecurityRulesDisabled((ctx) => work(ctx.firestore() as unknown as Firestore).then());
const setCode = (change: Record<string, unknown>) =>
  raw((db) => updateDoc(doc(db, `accessCodes/${CODE}`), change));
const uses = async () => {
  let n: unknown;
  await raw(async (db) => (n = (await getDoc(doc(db, `accessCodes/${CODE}`))).get('uses')));
  return n;
};

const entry = (code = CODE) => ({ code, name: 'New', createdAt: serverTimestamp() });
/** Uses a code with free hands, to try what the app never does. */
function use(uid: string, access: object | null, change: object | null, target = uid) {
  const db = as(uid);
  const batch = writeBatch(db);
  if (access) batch.set(doc(db, `access/${target}`), access);
  if (change) batch.update(doc(db, `accessCodes/${CODE}`), change);
  return batch.commit();
}

const league = (uid: string, joinCode: string) => ({
  ...{ name: 'Friends', season: 2027, ownerUid: uid, adminUids: [uid], joinCode, teamCount: 0 },
  ...{ createdAt: serverTimestamp(), settings: DEFAULT_SETTINGS },
});
function createLeague(uid: string) {
  const db = as(uid);
  const batch = writeBatch(db);
  batch.set(doc(db, 'leagues/new'), league(uid, 'NEWONE'));
  batch.set(doc(db, 'leagueCodes/NEWONE'), { leagueId: 'new', name: 'Friends' });
  return batch.commit();
}
function join(uid: string) {
  const db = as(uid);
  const batch = writeBatch(db);
  batch.set(doc(db, 'leagues/l1/teamCodes/HAW'), { uid });
  batch.set(doc(db, `leagues/l1/teamLogos/${logoFor(uid).id}`), { uid });
  batch.set(doc(db, `leagues/l1/teams/${uid}`), {
    ...{ ownerUid: uid, name: 'Hawks', shortName: 'HAW', slogan: '', joinCode: 'JOIN01' },
    ...{ createdAt: serverTimestamp(), rosterV1: null, rosterV2: null },
    ...{ transfersUsed: 0, seasonPoints: 0, logo: logoFor(uid) },
  });
  batch.update(doc(db, 'leagues/l1'), { teamCount: increment(1) });
  return batch.commit();
}

beforeAll(async () => {
  env = await startEnv('access');
});
afterAll(() => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await raw(async (db) => {
    await setDoc(doc(db, 'admins/boss'), {});
    await setDoc(doc(db, 'leagues/l1'), { ...league('x', 'JOIN01'), createdAt: Timestamp.now() });
    await setDoc(doc(db, `accessCodes/${CODE}`), {
      ...{ label: 'Friends', maxUses: 2, uses: 0, active: true, createdAt: Timestamp.now() },
    });
  });
});

describe('without access', () => {
  it('nobody creates or joins a league', async () => {
    await assertFails(createLeague('new'));
    await assertFails(join('new'));
    expect(await app('new').check('new')).toBe('no');
  });

  it('the platform admin needs no code', async () => {
    await assertSucceeds(createLeague('boss'));
    await assertSucceeds(join('boss'));
  });
});

describe('using a code', () => {
  it('gives access, and counts once', async () => {
    await app('new').redeem(CODE, 'new', 'New');
    expect(await uses()).toBe(1);
    expect(await app('new').check('new')).toBe('yes');
    await assertSucceeds(join('new'));
    await assertSucceeds(createLeague('new'));
    await expect(app('new').redeem(CODE, 'new', 'New')).rejects.toThrow();
    expect(await uses()).toBe(1);
  });

  it('stops at the limit, also for two people at once', async () => {
    await setCode({ uses: 1 });
    const results = await Promise.allSettled(
      ['a', 'b'].map((uid) => app(uid).redeem(CODE, uid, uid)),
    );
    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(await uses()).toBe(2);
    await expect(app('c').redeem(CODE, 'c', 'C')).rejects.toMatchObject({ problem: 'full' });
    await assertFails(use('c', entry(), { uses: 3 }));
  });

  it('fails when the code is off or does not exist', async () => {
    await expect(app('a').redeem('WRONG222', 'a', 'A')).rejects.toMatchObject({
      problem: 'notFound',
    });
    await assertFails(setDoc(doc(as('a'), 'access/a'), entry('WRONG222')));
    await setCode({ active: false });
    await expect(app('a').redeem(CODE, 'a', 'A')).rejects.toMatchObject({ problem: 'off' });
    await assertFails(use('a', entry(), { uses: 1 }));
  });

  it('needs both writes, for yourself, and by exactly one', async () => {
    await assertFails(use('a', entry(), null));
    await assertFails(use('a', null, { uses: 1 }));
    await assertFails(use('a', entry(), { uses: 2 }));
    await assertFails(use('a', entry(), { uses: 0 }));
    await assertFails(use('a', entry(), { uses: 1, maxUses: 99 }));
    await assertFails(use('a', entry(), { uses: 1 }, 'b'));
    await assertFails(use('a', { ...entry(), blocked: false }, { uses: 1 }));
    await assertSucceeds(use('a', entry(), { uses: 1 }));
    // Already in: can't use up the rest, or count down.
    await assertFails(use('a', null, { uses: 2 }));
    await assertFails(use('a', null, { uses: 0 }));
  });
});

describe('the platform admin', () => {
  it('makes codes and turns them off; others can not', async () => {
    const code = await app('boss').createCode(' Club ', 10);
    expect(code).toMatch(/^[A-Z2-9]{8}$/);
    expect((await app('boss').loadCodes()).find((c) => c.code === code)).toMatchObject({
      ...{ label: 'Club', maxUses: 10, uses: 0, active: true },
    });
    await app('boss').setActive(code, false);
    await assertFails(app('new').createCode('Mine', 10));
    await assertFails(app('new').setActive(CODE, false));
    await assertFails(app('boss').createCode('Too many', 501));
  });

  it('blocks someone, who can not get back in with the code, and lets them back', async () => {
    await app('new').redeem(CODE, 'new', 'New');
    await app('boss').setBlocked('new', true);
    expect((await app('boss').loadPeople())[0]).toMatchObject({ name: 'New', blocked: true });
    expect(await app('new').check('new')).toBe('blocked');
    await assertFails(createLeague('new'));
    await assertFails(join('new'));
    await expect(app('new').redeem(CODE, 'new', 'New')).rejects.toMatchObject({
      problem: 'failed',
    });
    await assertFails(app('new').setBlocked('new', false));
    await assertFails(deleteDoc(doc(as('new'), 'access/new')));
    await app('boss').setBlocked('new', false);
    await assertSucceeds(join('new'));
  });

  it('is the only one who lists codes and people', async () => {
    await app('new').redeem(CODE, 'new', 'New');
    for (const path of ['accessCodes', 'access']) {
      await assertFails(getDocs(collection(as('new'), path)));
      await assertSucceeds(getDocs(collection(as('boss'), path)));
    }
    await assertFails(getDoc(doc(as('other'), 'access/new')));
    await assertFails(
      getDoc(doc(env.unauthenticatedContext().firestore() as never, `accessCodes/${CODE}`)),
    );
  });

  it("doesn't affect what members already do in their league", async () => {
    await app('new').redeem(CODE, 'new', 'New');
    await join('new');
    await app('boss').setBlocked('new', true);
    await assertSucceeds(updateDoc(doc(as('new'), 'leagues/l1/teams/new'), { slogan: 'Still in' }));
  });
});
