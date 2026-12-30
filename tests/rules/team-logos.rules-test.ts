import { RulesTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import {
  Firestore,
  Timestamp,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDocs,
  increment,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  LOGO_IDS,
  MAIN_COLOURS,
  SECONDARY_COLOURS,
  TeamLogo,
  coloursMatch,
} from '../../src/app/core/team-logo';
import { MAX_TEAMS } from '../../src/app/models/league';

// Team logos: one team per logo in a league, valid colours, and locked from opening day.
// Tested with logos required, as in firestore.rules, and optional, as before v1.3.0 was out.

const rules = readFileSync('firestore.rules', 'utf8');
const withLogos = (required: boolean) => {
  const switched = rules.replace(
    /(function logoRequired\(\) \{\s*return )(true|false);/,
    `$1${required};`,
  );
  expect(switched).toContain(`return ${required};`);
  return switched;
};

const owl: TeamLogo = { id: 'owl', main: 'green', secondary: 'sand' };
const bear: TeamLogo = { id: 'bear', main: 'navy', secondary: 'white' };
type Logo = Record<string, unknown> | TeamLogo;

for (const required of [false, true]) {
  describe(required ? 'logos required' : 'logos optional', () => {
    let env: RulesTestEnvironment;
    const as = (uid: string) => env.authenticatedContext(uid).firestore() as unknown as Firestore;
    const raw = (work: (db: Firestore) => Promise<unknown>) =>
      env.withSecurityRulesDisabled(async (ctx) => {
        await work(ctx.firestore() as unknown as Firestore);
      });
    const team = (db: Firestore, uid: string) => doc(db, `leagues/l1/teams/${uid}`);
    const reserved = (db: Firestore, id: string) => doc(db, `leagues/l1/teamLogos/${id}`);

    /** Joins like the app: short name, logo, team, count and the user's list in one batch. */
    function join(uid: string, logo: Logo | null, reserve = logo?.['id' as never] as string) {
      const db = as(uid);
      const shortName = uid.toUpperCase();
      const batch = writeBatch(db);
      batch.set(doc(db, `leagues/l1/teamCodes/${shortName}`), { uid });
      if (reserve) batch.set(reserved(db, reserve), { uid });
      batch.set(team(db, uid), {
        ...{ ownerUid: uid, name: 'Hawks', shortName, slogan: '', joinCode: 'JOIN01' },
        ...{ createdAt: serverTimestamp(), rosterV1: null, rosterV2: null },
        ...{ transfersUsed: 0, seasonPoints: 0 },
        ...(logo && { logo }),
      });
      batch.update(doc(db, 'leagues/l1'), { teamCount: increment(1) });
      batch.set(doc(db, `users/${uid}`), { leagueIds: ['l1'] }, { merge: true });
      return batch.commit();
    }
    /** Changes the logo like the app, and the short name in the same save if given. */
    function change(uid: string, logo: Logo, from: string | null, code?: string) {
      const db = as(uid);
      const batch = writeBatch(db);
      if (code) {
        batch.set(doc(db, `leagues/l1/teamCodes/${code}`), { uid });
        batch.delete(doc(db, `leagues/l1/teamCodes/${uid.toUpperCase()}`));
      }
      if (logo.id !== from) {
        batch.set(reserved(db, String(logo.id)), { uid });
        if (from) batch.delete(reserved(db, from));
      }
      batch.update(team(db, uid), { name: 'Hawks', logo, ...(code && { shortName: code }) });
      return batch.commit();
    }
    const setOpeningDay = (ms: number) =>
      raw((db) => setDoc(doc(db, 'seasons/2027'), { openingDay: Timestamp.fromMillis(ms) }));

    beforeAll(async () => {
      env = await initializeTestEnvironment({
        projectId: `demo-swe-baseball-fantasy-logos-${required}`,
        firestore: { rules: withLogos(required) },
      });
    });
    afterAll(() => env.cleanup());
    beforeEach(async () => {
      await env.clearFirestore();
      await raw(async (db) => {
        for (const uid of ['aaa', 'bbb']) {
          await setDoc(doc(db, `access/${uid}`), { code: 'APPCODE2', name: uid });
        }
        await setDoc(doc(db, 'leagues/l1'), {
          ...{ name: 'Friends', season: 2027, ownerUid: 'boss', adminUids: ['boss'] },
          ...{ joinCode: 'JOIN01', teamCount: 0, createdAt: Timestamp.now() },
          settings: {
            ...{ rosterLock: 'auto', transferPhase: 'closed', transferRound: null, maxTeams: 20 },
          },
        });
      });
    });

    it('a team joins with a logo, and no one else gets the same one', async () => {
      await assertSucceeds(join('aaa', owl));
      await assertFails(join('bbb', { ...owl, main: 'red' }));
      await assertSucceeds(join('bbb', { ...bear, main: 'green', secondary: 'sand' }));
    });

    it('two people who save the same logo at the same time: only one gets it', async () => {
      const results = await Promise.allSettled([join('aaa', owl), join('bbb', owl)]);
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    });

    it('the logo must be reserved in the same batch, for the team that shows it', async () => {
      await assertFails(join('aaa', owl, ''));
      await assertFails(join('aaa', owl, 'bear'));
      await assertFails(setDoc(reserved(as('aaa'), 'owl'), { uid: 'aaa' }));
      await assertSucceeds(join('aaa', owl));
      // Not several, and not by someone else.
      await assertFails(setDoc(reserved(as('aaa'), 'bear'), { uid: 'aaa' }));
      await assertFails(deleteDoc(reserved(as('aaa'), 'owl')));
      await assertFails(deleteDoc(reserved(as('bbb'), 'owl')));
      await assertFails(updateDoc(team(as('aaa'), 'aaa'), { logo: bear }));
    });

    it('rejects logos and colours that are not in the lists', async () => {
      const bad: Logo[] = [
        { ...owl, id: 'eagle' },
        { ...owl, main: 'white' },
        { ...owl, secondary: 'navy' },
        { ...owl, extra: true },
        { id: 'owl', main: 'green' },
      ];
      for (const logo of bad) await assertFails(join('aaa', logo));
    });

    it('the owner changes logo, colours and short name in one save', async () => {
      await join('aaa', owl);
      await assertSucceeds(change('aaa', { ...owl, main: 'red' }, 'owl'));
      await assertSucceeds(change('aaa', bear, 'owl', 'NEW'));
      // The old logo is free again.
      await assertSucceeds(join('bbb', owl));
      await assertFails(change('bbb', bear, 'owl'));
      await assertFails(updateDoc(team(as('aaa'), 'aaa'), { logo: deleteField() }));
      await assertFails(updateDoc(team(as('bbb'), 'aaa'), { logo: { ...bear, main: 'red' } }));
    });

    it('is locked from opening day', async () => {
      await join('aaa', owl);
      await setOpeningDay(Date.now() + 86_400_000);
      await assertSucceeds(change('aaa', bear, 'owl'));
      await setOpeningDay(0);
      await assertFails(change('aaa', owl, 'bear'));
      await assertFails(change('aaa', { ...bear, main: 'red' }, 'bear'));
    });

    it('shows the taken logos before joining, to people who are logged in', async () => {
      await join('aaa', owl);
      await assertSucceeds(getDocs(collection(as('bbb'), 'leagues/l1/teamLogos')));
      const anon = env.unauthenticatedContext().firestore() as unknown as Firestore;
      await assertFails(getDocs(collection(anon, 'leagues/l1/teamLogos')));
    });

    it(`a team ${required ? 'must have' : 'may be without'} a logo`, async () => {
      const check = required ? assertFails : assertSucceeds;
      await check(join('aaa', null));
    });

    it('a team from before logos can choose one', async () => {
      await raw(async (db) => {
        await setDoc(doc(db, 'leagues/l1/teamCodes/AAA'), { uid: 'aaa' });
        await setDoc(team(db, 'aaa'), { ownerUid: 'aaa', name: 'A', shortName: 'AAA', slogan: '' });
      });
      const rename = updateDoc(team(as('aaa'), 'aaa'), { name: 'B' });
      await (required ? assertFails : assertSucceeds)(rename);
      await assertSucceeds(change('aaa', owl, null));
    });

    if (required) {
      it('allows the same logos and colour pairs as the app', async () => {
        await join('aaa', owl);
        let from: string = 'owl';
        for (const id of LOGO_IDS) {
          await assertSucceeds(change('aaa', { ...owl, id }, from));
          from = id;
        }
        for (const main of MAIN_COLOURS) {
          for (const secondary of SECONDARY_COLOURS) {
            const saved = change('aaa', { id: from, main, secondary }, from);
            await (coloursMatch(main, secondary) ? assertSucceeds : assertFails)(saved);
          }
        }
      }, 60_000);
    }
  });
}

it('has a logo for every team in a full league', () => {
  expect(new Set(LOGO_IDS).size).toBe(MAX_TEAMS);
  expect(rules).toContain(`s.maxTeams <= ${MAX_TEAMS}`);
});

it('leaves out exactly the colour pairs with less than 3:1 contrast', () => {
  const tokens = readFileSync('src/styles/tokens.css', 'utf8');
  const luminance = (colour: string) => {
    const hex = new RegExp(`--team-${colour}: #([0-9a-f]{6});`).exec(tokens)![1];
    const [r, g, b] = [0, 2, 4]
      .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  for (const main of MAIN_COLOURS) {
    for (const secondary of SECONDARY_COLOURS) {
      const [dark, light] = [luminance(main), luminance(secondary)].sort((a, b) => a - b);
      const contrast = (light + 0.05) / (dark + 0.05);
      expect(coloursMatch(main, secondary), `${main} ${secondary}`).toBe(contrast >= 3);
    }
  }
});
