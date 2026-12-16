import '@angular/compiler';
import { RulesTestEnvironment, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import * as firestore from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { Usage, countUsage } from '../../src/app/core/usage';

// The unit tests use a stand-in SDK; this checks the wrappers with the real one.

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-swe-baseball-fantasy-usage',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  });
});

afterAll(() => env.cleanup());

it('counts reads, writes and deletes made with the real SDK', async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore() as unknown as firestore.Firestore;
    const usage = new Usage();
    const sdk = countUsage(firestore, usage);
    const ref = (id: string) => sdk.doc(db, 'things', id);

    await sdk.setDoc(ref('a'), { n: 1 });
    await sdk.updateDoc(ref('a'), { n: sdk.increment(1) });
    const batch = sdk.writeBatch(db);
    batch.set(ref('b'), { n: 1 }, { merge: true }).set(ref('c'), { n: 1 });
    batch.update(ref('a'), { n: 5 });
    batch.delete(ref('c'));
    await batch.commit();
    expect(usage.counts()).toEqual({ reads: 0, writes: 5, deletes: 1 });

    expect((await sdk.getDoc(ref('a'))).get('n')).toBe(5);
    expect((await sdk.getDocs(sdk.collection(db, 'things'))).size).toBe(2);
    expect(usage.counts().reads).toBe(3);

    const stop = await new Promise<() => void>((resolve, reject) => {
      const unsubscribe: () => void = sdk.onSnapshot(
        ref('a'),
        () => resolve(() => unsubscribe()),
        reject,
      );
    });
    stop();
    expect(usage.counts().reads).toBe(4);
  });
});
