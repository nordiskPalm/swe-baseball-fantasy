import { Injectable, signal } from '@angular/core';
import type { DocumentSnapshot, QuerySnapshot } from 'firebase/firestore';

type Sdk = typeof import('firebase/firestore');

/** The free (Spark) quota per day, shared by all users of all leagues. */
export const FREE_QUOTA = { reads: 50_000, writes: 20_000, deletes: 20_000 } as const;

export type UsageKind = keyof typeof FREE_QUOTA;

/** Firestore operations this browser has made since the app was loaded. */
@Injectable({ providedIn: 'root' })
export class Usage {
  readonly counts = signal<Record<UsageKind, number>>({ reads: 0, writes: 0, deletes: 0 });

  add(kind: UsageKind, n = 1): void {
    if (n > 0) this.counts.update((c) => ({ ...c, [kind]: c[kind] + n }));
  }
}

/**
 * The Firestore SDK with counting added to the calls the app uses. Writes count once they
 * succeed. When the app starts using another call (such as `runTransaction` or
 * `getCountFromServer`), add it here.
 */
export function countUsage(sdk: Sdk, usage: Usage): Sdk {
  const counted =
    <A extends unknown[], R>(call: (...args: A) => Promise<R>, done: (result: R) => void) =>
    async (...args: A): Promise<R> => {
      const result = await call(...args);
      done(result);
      return result;
    };

  return {
    ...sdk,
    getDoc: counted(sdk.getDoc, () => usage.add('reads')) as Sdk['getDoc'],
    // A query that finds nothing still costs 1 read.
    getDocs: counted(sdk.getDocs, (snap) =>
      usage.add('reads', Math.max(1, snap.size)),
    ) as Sdk['getDocs'],
    setDoc: counted(sdk.setDoc as (...args: unknown[]) => Promise<void>, () =>
      usage.add('writes'),
    ) as Sdk['setDoc'],
    updateDoc: counted(sdk.updateDoc as (...args: unknown[]) => Promise<void>, () =>
      usage.add('writes'),
    ) as Sdk['updateDoc'],
    deleteDoc: counted(sdk.deleteDoc, () => usage.add('deletes')) as Sdk['deleteDoc'],
    /** Used as `onSnapshot(ref, next, error)`: 1 read per doc that is new or changed. */
    onSnapshot: ((ref: never, next: (snap: unknown) => void, ...rest: never[]) =>
      (sdk.onSnapshot as (...args: unknown[]) => unknown)(
        ref,
        (snap: DocumentSnapshot | QuerySnapshot) => {
          usage.add('reads', 'docChanges' in snap ? snap.docChanges().length : 1);
          next(snap);
        },
        ...rest,
      )) as Sdk['onSnapshot'],
    writeBatch: (db) => {
      const batch = sdk.writeBatch(db);
      let writes = 0;
      let deletes = 0;
      const count = (method: 'set' | 'update' | 'delete', add: () => void) => {
        const call = batch[method].bind(batch) as (...args: unknown[]) => unknown;
        Object.assign(batch, {
          [method]: (...args: unknown[]) => {
            call(...args);
            add();
            return batch;
          },
        });
      };
      count('set', () => writes++);
      count('update', () => writes++);
      count('delete', () => deletes++);
      const commit = batch.commit.bind(batch);
      batch.commit = async () => {
        await commit();
        usage.add('writes', writes);
        usage.add('deletes', deletes);
      };
      return batch;
    },
  };
}
