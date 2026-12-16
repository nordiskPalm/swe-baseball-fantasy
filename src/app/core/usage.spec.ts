import { Usage, countUsage } from './usage';

type Sdk = typeof import('firebase/firestore');

describe('countUsage', () => {
  let usage: Usage;
  let fail: boolean;
  let emit: (snap: unknown) => void;
  let sdk: Sdk;
  const operation = async () => {
    if (fail) throw new Error('denied');
  };

  /** A batch with its methods on the prototype, like the SDK's. */
  class Batch {
    readonly calls: unknown[][] = [];
    set(...args: unknown[]) {
      this.calls.push(['set', ...args]);
      return this;
    }
    update(...args: unknown[]) {
      this.calls.push(['update', ...args]);
      return this;
    }
    delete(...args: unknown[]) {
      this.calls.push(['delete', ...args]);
      return this;
    }
    commit = operation;
  }

  beforeEach(() => {
    usage = new Usage();
    fail = false;
    sdk = countUsage(
      {
        doc: () => 'ref',
        getDoc: async () => ({ id: 'a' }),
        getDocs: async (size: number) => ({ size }),
        setDoc: operation,
        updateDoc: operation,
        deleteDoc: operation,
        onSnapshot: (_ref: unknown, next: typeof emit) => {
          emit = next;
          return () => undefined;
        },
        writeBatch: () => new Batch(),
      } as unknown as Sdk,
      usage,
    );
  });

  it('counts reads, at least 1 per query', async () => {
    expect(await sdk.getDoc({} as never)).toEqual({ id: 'a' });
    await sdk.getDocs(5 as never);
    await sdk.getDocs(0 as never);
    expect(usage.counts()).toEqual({ reads: 7, writes: 0, deletes: 0 });
  });

  it('counts every update a listener gets, and passes it on', () => {
    const next = vi.fn();
    sdk.onSnapshot({} as never, next);
    emit({ id: 'a' });
    emit({ docChanges: () => [1, 2, 3] });
    expect(next).toHaveBeenCalledTimes(2);
    expect(usage.counts().reads).toBe(4);
  });

  it('counts writes that succeed', async () => {
    await sdk.setDoc({} as never, {});
    await sdk.updateDoc({} as never, {});
    await sdk.deleteDoc({} as never);
    fail = true;
    await expect(sdk.setDoc({} as never, {})).rejects.toThrow('denied');
    expect(usage.counts()).toEqual({ reads: 0, writes: 2, deletes: 1 });
  });

  it('counts a batch when it is committed, and not if it fails', async () => {
    const fill = () => {
      const batch = sdk.writeBatch({} as never);
      batch.set({} as never, {}).update({} as never, {});
      batch.delete({} as never);
      return batch;
    };
    const batch = fill();
    expect((batch as unknown as Batch).calls.map((c) => c[0])).toEqual(['set', 'update', 'delete']);
    expect(usage.counts().writes).toBe(0);
    await batch.commit();
    expect(usage.counts()).toEqual({ reads: 0, writes: 2, deletes: 1 });
    fail = true;
    await expect(fill().commit()).rejects.toThrow('denied');
    expect(usage.counts().writes).toBe(2);
  });
});
