import { TestBed } from '@angular/core/testing';
import { League } from '../models/league';
import { AuthService } from './auth.service';
import { FirestoreLoader } from './firebase';
import { LeagueService, toLeague } from './league.service';
import { PlatformService } from './platform.service';

type Doc = Record<string, unknown>;
type Change = { add: string } | { remove: string };

/** Firestore stub over `docs`, with array changes; a batch applies on commit. */
function fakeFirestore(docs: Record<string, Doc>) {
  const merge = (path: string, data: Doc) => {
    const next: Doc = { ...docs[path] };
    for (const [key, value] of Object.entries(data)) {
      const list = (next[key] as string[] | undefined) ?? [];
      const change = value as Change;
      if (typeof value !== 'object') next[key] = value;
      else if ('add' in change) next[key] = [...new Set([...list, change.add])];
      else next[key] = list.filter((v) => v !== change.remove);
    }
    docs[path] = next;
  };
  const sdk = {
    doc: (_db: unknown, ...parts: string[]) => parts.join('/'),
    arrayUnion: (add: string) => ({ add }),
    arrayRemove: (remove: string) => ({ remove }),
    getDoc: async (path: string) => ({
      exists: () => path in docs,
      get: (field: string) => docs[path]?.[field],
    }),
    updateDoc: async (path: string, data: Doc) => merge(path, data),
    writeBatch: () => {
      const writes: (() => void)[] = [];
      const queue = (path: string, data: Doc) => writes.push(() => merge(path, data));
      return { update: queue, set: queue, commit: async () => writes.forEach((w) => w()) };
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
});
