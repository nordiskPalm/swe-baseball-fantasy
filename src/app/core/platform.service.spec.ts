import { TestBed } from '@angular/core/testing';
import { League } from '../models/league';
import { AuthService } from './auth.service';
import { FirestoreLoader } from './firebase';
import { LeagueService, toLeague } from './league.service';
import { PlatformService } from './platform.service';

type Doc = Record<string, unknown>;
type Change = { add: string } | { remove: string } | { increment: number };

/** Firestore stub over `docs`, with array changes; a batch applies on commit. */
function fakeFirestore(docs: Record<string, Doc>) {
  const merge = (path: string, data: Doc) => {
    const next: Doc = { ...docs[path] };
    for (const [key, value] of Object.entries(data)) {
      const list = (next[key] as string[] | undefined) ?? [];
      const change = value as Change;
      if (typeof value !== 'object') next[key] = value;
      else if ('increment' in change) next[key] = Number(next[key] ?? 0) + change.increment;
      else if ('add' in change) next[key] = [...new Set([...list, change.add])];
      else next[key] = list.filter((v) => v !== change.remove);
    }
    docs[path] = next;
  };
  const sdk = {
    doc: (_db: unknown, ...parts: string[]) => parts.join('/'),
    increment: (increment: number) => ({ increment }),
    collection: (_db: unknown, ...parts: string[]) => parts.join('/'),
    getDocs: async (path: string) => ({
      docs: Object.keys(docs)
        .filter((p) => p.slice(0, p.lastIndexOf('/')) === path)
        .map((p) => ({ id: p.split('/').pop()!, data: () => docs[p] })),
    }),
    arrayUnion: (add: string) => ({ add }),
    arrayRemove: (remove: string) => ({ remove }),
    getDoc: async (path: string) => ({
      exists: () => path in docs,
      data: () => docs[path],
      get: (field: string) => docs[path]?.[field],
    }),
    updateDoc: async (path: string, data: Doc) => merge(path, data),
    writeBatch: () => {
      const writes: (() => void)[] = [];
      const queue = (path: string, data: Doc) => writes.push(() => merge(path, data));
      const remove = (path: string) => writes.push(() => delete docs[path]);
      return {
        update: queue,
        set: queue,
        delete: remove,
        commit: async () => writes.forEach((w) => w()),
      };
    },
  };
  return { load: async () => ({ db: {}, sdk }) };
}

describe('PlatformService: leagues', () => {
  let docs: Record<string, Doc>;
  let service: PlatformService;
  const league = (): League => toLeague('l1', docs['leagues/l1']);

  beforeEach(() => {
    docs = {
      'leagues/l1': { name: 'Friends', adminUids: ['boss'], ownerUid: 'boss' },
      'leagues/l1/teams/u1': { name: 'Hawks' },
      'users/u1': { leagueIds: ['l1', 'l2'] },
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: FirestoreLoader, useValue: fakeFirestore(docs) },
        { provide: AuthService, useValue: { user: () => ({ uid: 'me' }) } },
        { provide: LeagueService, useValue: { addMine: vi.fn(), close: vi.fn() } },
      ],
    });
    service = TestBed.inject(PlatformService);
  });

  it('adds an admin and puts the league in their list', async () => {
    await service.addAdmin(league(), 'new');
    expect(league().adminUids).toEqual(['boss', 'new']);
    expect(docs['users/new']).toEqual({ leagueIds: ['l1'] });
    expect(await service.isKnownUser('typo')).toBe(false);
  });

  it('removing an admin keeps the league in their list only if they have a team', async () => {
    await service.addAdmin(league(), 'u1');
    await service.addAdmin(league(), 'new');
    await service.removeAdmin(league(), 'u1');
    await service.removeAdmin(league(), 'new');
    expect(league().adminUids).toEqual(['boss']);
    expect(docs['users/u1']).toEqual({ leagueIds: ['l1', 'l2'] });
    expect(docs['users/new']).toEqual({ leagueIds: [] });
  });

  it('never removes the last admin, even if the page shows more', async () => {
    const stale = { ...league(), adminUids: ['boss', 'gone'] };
    await expect(service.removeAdmin(stale, 'boss')).rejects.toThrow();
    expect(league().adminUids).toEqual(['boss']);
  });

  it('archives and restores', async () => {
    expect(league().archived).toBe(false);
    await service.setArchived(league(), true);
    expect(league().archived).toBe(true);
    await service.setArchived(league(), false);
    expect(league().archived).toBe(false);
  });

  it('repairs the team count', async () => {
    docs['leagues/l1']['teamCount'] = 4;
    expect(await service.repairTeamCount('l1')).toEqual({ before: 4, after: 1 });
    expect(docs['leagues/l1']['teamCount']).toBe(1);
    expect(await service.repairTeamCount('l1')).toEqual({ before: 1, after: 1 });
  });

  describe('syncing ownership', () => {
    const own = (uid: string, reserved = false) => ({ uid, reserved });
    const setPhase = (transferPhase: string) =>
      (docs['leagues/l1']['settings'] = { transferPhase });

    beforeEach(() => {
      docs['leagues/l1/teams/u1']['rosterV1'] = ['a', 'b'].map((playerId) => ({
        playerId,
        role: null,
      }));
      docs['leagues/l1/ownership/b'] = own('other');
      docs['leagues/l1/ownership/c'] = own('u1');
      docs['leagues/l1/ownership/d'] = own('u1', true);
      docs['leagues/l2/ownership/c'] = own('u1');
    });

    it('matches the rosters of that league only, and keeps reservations', async () => {
      const result = await service.syncOwnership('l1');
      expect(result).toMatchObject({ set: 2, removed: 1 });
      expect(docs['leagues/l1/ownership/a']).toEqual(own('u1'));
      expect(docs['leagues/l1/ownership/b']).toEqual(own('u1'));
      expect(docs['leagues/l1/ownership/c']).toBeUndefined();
      expect(docs['leagues/l1/ownership/d']).toEqual(own('u1', true));
      expect(docs['leagues/l2/ownership/c']).toEqual(own('u1'));
      expect(await service.syncOwnership('l1')).toMatchObject({ set: 0, removed: 0 });
    });

    it('is refused while owners can swap players', async () => {
      setPhase('open');
      expect(await service.syncOwnership('l1')).toBeNull();
      expect(docs['leagues/l1/ownership/a']).toBeUndefined();
      setPhase('reservations');
      expect(await service.syncOwnership('l1')).not.toBeNull();
    });
  });
});
