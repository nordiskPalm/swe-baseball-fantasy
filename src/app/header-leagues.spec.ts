import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { App } from './app';
import { appConfig } from './app.config';
import { FIREBASE_AUTH, FirestoreLoader } from './core/firebase';

const user = { uid: 'u1', displayName: 'Test' };

vi.mock('firebase/auth', () => ({
  getAuth: vi.fn(),
  GoogleAuthProvider: class {},
  onAuthStateChanged: (_: unknown, l: (u: unknown) => void) => l(user),
}));

/** Firestore stub; reads take a moment, like real ones. */
function fakeFirestore(docs: Record<string, Record<string, unknown>>) {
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
      await new Promise((r) => setTimeout(r, 20));
      return snap(path);
    },
    getDocs: async () => ({ docs: [] }),
  };
  return { load: async () => ({ db: {}, sdk }) };
}

const league = (name: string) => ({ name, season: 2027, adminUids: ['x'], settings: {} });

// Regression: the switcher was gone after a refresh on a page outside a league.
describe('my leagues in the header', () => {
  let fixture: ComponentFixture<App>;
  const nav = () => (fixture.nativeElement as HTMLElement).querySelector('nav')!;
  const select = () => nav().querySelector('select');
  const shown = () => select()?.selectedOptions[0]?.textContent?.trim();
  const url = () => TestBed.inject(Router).url;
  const go = (path: string) => TestBed.inject(Router).navigateByUrl(path);

  /** Starts the app directly on a page, like a refresh. */
  async function start(path: string, leagueIds: string[]) {
    TestBed.configureTestingModule({
      providers: [
        ...appConfig.providers,
        {
          provide: FIREBASE_AUTH,
          useValue: { currentUser: user, authStateReady: () => Promise.resolve() },
        },
        {
          provide: FirestoreLoader,
          useValue: fakeFirestore({
            'admins/u1': {},
            'users/u1': { leagueIds },
            'leagues/a': league('League A'),
            'leagues/b': league('League B'),
            'leagues/c': league('League C'),
          }),
        },
      ],
    });
    fixture = TestBed.createComponent(App);
    fixture.autoDetectChanges();
    await go(path);
  }

  it('shows the switcher on the platform page, and opens the picked league', async () => {
    await start('/platform', ['a', 'b']);
    await vi.waitFor(() => expect(shown()).toBe('My leagues'));

    select()!.value = 'b';
    select()!.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(url()).toBe('/l/b/standings'));
    await vi.waitFor(() => expect(shown()).toBe('League B'));
  });

  it('shows the open league on its pages only, so it can be picked again', async () => {
    await start('/l/a/teams', ['a', 'b']);
    await vi.waitFor(() => expect(shown()).toBe('League A'));
    await go('/platform');
    await vi.waitFor(() => expect(shown()).toBe('My leagues'));

    select()!.value = 'a';
    select()!.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(url()).toBe('/l/a/standings'));
    await vi.waitFor(() => expect(shown()).toBe('League A'));
  });

  it('links to "My league" when there is only one', async () => {
    await start('/platform', ['a']);
    await vi.waitFor(() => expect(nav().textContent).toContain('My league'));
    const link = nav().querySelector<HTMLAnchorElement>('a.league')!;
    expect(link.textContent?.trim()).toBe('My league');
    expect(link.getAttribute('href')).toContain('/l/a/standings');
    expect(link.title).toBe('League A');
    expect(select()).toBeNull();
  });

  it('names a league the platform admin visits without being in it', async () => {
    await start('/l/c/teams', ['a', 'b']);
    await vi.waitFor(() =>
      expect(nav().querySelector('span.league')?.textContent).toBe('League C'),
    );
    expect(shown()).toBe('My leagues');
  });

  it('shows nothing without leagues', async () => {
    await start('/platform', []);
    await vi.waitFor(() => expect(nav().textContent).toContain('Platform'));
    await fixture.whenStable();
    expect(nav().textContent).not.toContain('My league');
    expect(select()).toBeNull();
  });
});
