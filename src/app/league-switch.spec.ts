import { TestBed } from '@angular/core/testing';
import { RouterTestingHarness } from '@angular/router/testing';
import { appConfig } from './app.config';
import { FIREBASE_AUTH, FirestoreLoader } from './core/firebase';

const user = { uid: 'u1', displayName: 'Test' };

vi.mock('firebase/auth', () => ({
  getAuth: vi.fn(),
  GoogleAuthProvider: class {},
  onAuthStateChanged: (_: unknown, l: (u: unknown) => void) => l(user),
}));

const league = (name: string) => ({
  name,
  season: 2026,
  ownerUid: 'u1',
  adminUids: ['u1'],
  joinCode: name,
  teamCount: 1,
  settings: {},
});
const team = (name: string) => ({
  ownerUid: 'u1',
  name,
  shortName: name.slice(0, 3).toUpperCase(),
  slogan: '',
  rosterV1: null,
  rosterV2: null,
});

const docs: Record<string, Record<string, unknown>> = {
  'leagues/a': league('League A'),
  'leagues/b': league('League B'),
  'leagues/c': { ...league('League C'), archived: true },
  'leagues/a/teams/u1': team('Alpha'),
  'leagues/b/teams/u1': team('Bravo'),
  'leagues/c/teams/u1': team('Charlie'),
};

/** Firestore stub over `docs`; reads take a moment, like real ones. */
function fakeFirestore(listeners: Set<string>) {
  const wait = () => new Promise((r) => setTimeout(r, 5));
  const join = (_db: unknown, ...parts: string[]) => parts.join('/');
  const snap = (path: string) => ({
    id: path.split('/').pop()!,
    exists: () => path in docs,
    data: () => docs[path],
    get: (field: string) => docs[path]?.[field],
  });
  const sdk = {
    doc: join,
    collection: join,
    getDoc: async (path: string) => {
      await wait();
      return snap(path);
    },
    getDocs: async (path: string) => {
      await wait();
      const inside = (p: string) => p.slice(0, p.lastIndexOf('/')) === path;
      return { docs: Object.keys(docs).filter(inside).map(snap) };
    },
    onSnapshot: (path: string) => {
      listeners.add(path);
      return () => listeners.delete(path);
    },
  };
  return { load: async () => ({ db: {}, sdk }) };
}

// Regression: the router kept the page when only the league changed, so it never loaded
// the new league's data and showed "Loading" forever.
describe('switching league', () => {
  let listeners: Set<string>;
  let harness: RouterTestingHarness;
  const text = () => harness.routeNativeElement?.textContent ?? '';

  beforeEach(async () => {
    listeners = new Set();
    TestBed.configureTestingModule({
      providers: [
        ...appConfig.providers,
        {
          provide: FIREBASE_AUTH,
          useValue: { currentUser: user, authStateReady: () => Promise.resolve() },
        },
        { provide: FirestoreLoader, useValue: fakeFirestore(listeners) },
      ],
    });
    harness = await RouterTestingHarness.create();
  });

  for (const page of ['team', 'teams']) {
    it(`loads the new league on /${page}`, async () => {
      await harness.navigateByUrl(`/l/a/${page}`);
      await vi.waitFor(() => expect(text()).toContain('Alpha'));

      await harness.navigateByUrl(`/l/b/${page}`);
      await vi.waitFor(() => expect(text()).toContain('Bravo'));
      expect(text()).not.toContain('Alpha');
    });
  }

  it('loads the new league on /admin and follows its reservations only', async () => {
    await harness.navigateByUrl('/l/a/admin');
    await vi.waitFor(() => expect(text()).toContain('Alpha'));
    expect([...listeners]).toEqual(['leagues/a/meta/reservations']);

    await harness.navigateByUrl('/l/b/admin');
    await vi.waitFor(() => expect(text()).toContain('Bravo'));
    expect([...listeners]).toEqual(['leagues/b/meta/reservations']);
  });

  it('an archived league shows the team and no editing', async () => {
    await harness.navigateByUrl('/l/b/team');
    await vi.waitFor(() => expect(text()).toContain('Bravo'));
    expect(text()).toContain('Edit');

    await harness.navigateByUrl('/l/c/team');
    await vi.waitFor(() => expect(text()).toContain('Charlie'));
    expect(text()).not.toContain('Edit');

    await harness.navigateByUrl('/l/c/admin');
    expect(text()).toContain('League C');
    expect(text()).not.toContain('League settings');
  });
});
