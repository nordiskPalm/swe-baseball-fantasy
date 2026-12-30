import { RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { Timestamp, deleteDoc, doc, setDoc, updateDoc } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { AccessService } from '../../src/app/core/access.service';
import { AuthService } from '../../src/app/core/auth.service';
import { GamesService } from '../../src/app/core/games.service';
import { LeagueService } from '../../src/app/core/league.service';
import { PlatformService } from '../../src/app/core/platform.service';
import { PublishService } from '../../src/app/core/publish.service';
import { DEFAULT_SCORING } from '../../src/app/models/scoring';
import { Standings } from '../../src/app/models/scores';
import { serviceAs, startEnv } from './app';

// The steps in docs/remove-a-person.md: "console" is what is done in the Firebase console,
// the rest are buttons in the app. Change both together.

const ANNA = 'anna-uid';
const NAME = 'Anna Andersson';
/** Everything that says who it is. */
const PERSONAL = /Anna|Andersson|AAA/;

let env: RulesTestEnvironment;
let platform: PlatformService;
let publisher: PublishService;
let games: GamesService;

type Db = Parameters<typeof doc>[0];
const console_ = (work: (db: Db) => Promise<unknown>) =>
  env.withSecurityRulesDisabled(async (ctx) => {
    await work(ctx.firestore() as unknown as Db);
  });

/** Every doc in the collections that hold something about a user: path → its data as text. */
async function everything(): Promise<Map<string, string>> {
  const docs = new Map<string, string>();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const league = ['teams', 'teamCodes', 'teamLogos', 'ownership', 'roundScores', 'meta'];
    const collections = ['access', 'users', 'leagues', ...league.map((c) => `leagues/l1/${c}`)];
    for (const path of collections) {
      for (const d of (await ctx.firestore().collection(path).get()).docs) {
        docs.set(d.ref.path, JSON.stringify(d.data()));
      }
    }
  });
  return docs;
}
const found = async (pattern: RegExp) =>
  [...(await everything())].filter((entry) => pattern.test(entry.join(' '))).map(([path]) => path);

beforeAll(async () => {
  env = await startEnv('remove-person');
  platform = serviceAs(env, 'admin', PlatformService, [
    { provide: AuthService, useValue: { user: () => ({ uid: 'admin' }) } },
    { provide: LeagueService, useValue: { close: () => undefined } },
  ]);
  publisher = serviceAs(env, 'admin', PublishService, [
    { provide: PlatformService, useValue: platform },
  ]);
  games = serviceAs(env, 'admin', GamesService);
});
afterAll(() => env.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  const team = (uid: string, name: string, shortName: string, ids: string) => ({
    ...{ ownerUid: uid, name, shortName, slogan: `Heja ${name}`, joinCode: 'JOIN01' },
    ...{ createdAt: Timestamp.now(), rosterV2: null, transfersUsed: 0, seasonPoints: 0 },
    rosterV1: [...ids].map((playerId, i) => ({ playerId, role: i < 2 ? 'P' : 'B' })),
  });
  await console_(async (db) => {
    const docs: Record<string, Record<string, unknown>> = {
      'admins/admin': {},
      [`access/${ANNA}`]: { code: 'APPCODE2', name: NAME, createdAt: Timestamp.now() },
      [`users/${ANNA}`]: { leagueIds: ['l1'] },
      'users/bo': { leagueIds: ['l1'] },
      'leagues/l1': {
        ...{ name: 'Ligan', season: 2027, ownerUid: 'bo', adminUids: ['bo'], teamCount: 2 },
        ...{ joinCode: 'JOIN01', createdAt: Timestamp.now() },
        settings: { rosterLock: 'auto', transferPhase: 'closed', transferRound: null, maxTeams: 9 },
      },
      'leagues/l1/teamCodes/AAA': { uid: ANNA },
      'leagues/l1/teamCodes/BOB': { uid: 'bo' },
      'leagues/l1/teamLogos/owl': { uid: ANNA },
      [`leagues/l1/teams/${ANNA}`]: {
        ...team(ANNA, 'Annas lag', 'AAA', 'abcdef'),
        logo: { id: 'owl', main: 'green', secondary: 'sand' },
      },
      'leagues/l1/teams/bo': team('bo', 'Bos lag', 'BOB', 'ghijkl'),
    };
    for (const [path, data] of Object.entries(docs)) await setDoc(doc(db, path), data);
  });
  await platform.syncOwnership('l1');
  await platform.saveScoring({ ...DEFAULT_SCORING, gamesCapPerRound: null });
});

/** Step 4: the account (Authentication is not part of this test). */
const removeAccount = () =>
  console_(async (db) => {
    await deleteDoc(doc(db, `access/${ANNA}`));
    await deleteDoc(doc(db, `users/${ANNA}`));
  });

it('before the season: nothing is left, and the players are free', async () => {
  expect((await found(PERSONAL)).length).toBeGreaterThan(2);

  await console_(async (db) => {
    await deleteDoc(doc(db, `leagues/l1/teams/${ANNA}`));
    await deleteDoc(doc(db, 'leagues/l1/teamCodes/AAA'));
    await deleteDoc(doc(db, 'leagues/l1/teamLogos/owl'));
  });
  expect(await platform.repairTeamCount('l1')).toEqual({ before: 2, after: 1 });
  expect(await platform.syncOwnership('l1')).toMatchObject({ set: 0, removed: 6 });
  await removeAccount();

  expect(await found(PERSONAL)).toEqual([]);
  expect(await found(new RegExp(ANNA))).toEqual([]);
  expect(await serviceAs(env, 'admin', AccessService).loadPeople()).toEqual([]);
});

it('during the season: the name is gone and the points stay', async () => {
  await games.addRound({ season: 2027, number: 1, startDate: '2027-05-01', endDate: '2027-05-02' });
  await publisher.publishRound('2027-1');
  const table = async () => {
    let standings: Standings | undefined;
    await env.withSecurityRulesDisabled(async (ctx) => {
      standings = (
        await ctx.firestore().doc('leagues/l1/meta/standings').get()
      ).data() as Standings;
    });
    return standings!.teams;
  };
  const before = await table();
  expect(before.map((r) => r.name).sort()).toEqual(['Annas lag', 'Bos lag']);

  await console_(async (db) => {
    await updateDoc(doc(db, `leagues/l1/teams/${ANNA}`), {
      ...{ name: 'Tidigare lag', slogan: '', shortName: 'TID' },
    });
    await deleteDoc(doc(db, 'leagues/l1/teamCodes/AAA'));
    await setDoc(doc(db, 'leagues/l1/teamCodes/TID'), { uid: ANNA });
  });
  await publisher.publishRound('2027-1');
  await removeAccount();

  expect(await found(PERSONAL)).toEqual([]);
  const after = await table();
  expect(after.map((r) => r.name).sort()).toEqual(['Bos lag', 'Tidigare lag']);
  const points = (rows: typeof after) => Object.fromEntries(rows.map((r) => [r.id, r.points]));
  expect(points(after)).toEqual(points(before));
});
