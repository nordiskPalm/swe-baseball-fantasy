import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { appConfig } from './app.config';
import { FIREBASE_AUTH, FirestoreLoader } from './core/firebase';

const user = { uid: 'u1', displayName: 'Nora' };

vi.mock('firebase/auth', () => ({
  getAuth: vi.fn(),
  GoogleAuthProvider: class {},
  onAuthStateChanged: (_: unknown, l: (u: unknown) => void) => l(user),
}));

type Docs = Record<string, Record<string, unknown>>;

/** Firestore stub over `docs`, with the writes these pages make. The rules are tested apart. */
function fakeFirestore(docs: Docs, reads: string[]) {
  const join = (_db: unknown, ...parts: string[]) => parts.join('/');
  const snap = (path: string) => ({
    id: path.split('/').pop()!,
    exists: () => path in docs,
    data: () => docs[path],
    get: (field: string) => docs[path]?.[field],
  });
  const set = (path: string, data: object) => void (docs[path] = { ...data });
  const update = (path: string, data: Record<string, unknown>) => {
    const plus = Object.entries(data).map(([k, v]) =>
      k === 'uses' ? [k, (docs[path][k] as number) + (v as number)] : [k, v],
    );
    docs[path] = { ...docs[path], ...Object.fromEntries(plus) };
  };
  const sdk = {
    ...{ doc: join, collection: join, increment: (n: number) => n, serverTimestamp: () => null },
    getDoc: async (path: string) => {
      reads.push(path);
      return snap(path);
    },
    getDocs: async (path: string) => ({
      docs: Object.keys(docs)
        .filter((p) => p.slice(0, p.lastIndexOf('/')) === path)
        .map(snap),
    }),
    setDoc: async (path: string, data: object) => set(path, data),
    updateDoc: async (path: string, data: Record<string, unknown>) => update(path, data),
    writeBatch: () => ({ set, update, commit: async () => undefined }),
  };
  return { load: async () => ({ db: {}, sdk }) };
}

const code = (change = {}) => ({ label: '', maxUses: 5, uses: 1, active: true, ...change });

describe('the app code', () => {
  let harness: RouterTestingHarness;
  let docs: Docs;
  let reads: string[];
  const page = () => harness.routeNativeElement!;
  const text = () => page().textContent!.replace(/\s+/g, ' ');
  const url = () => TestBed.inject(Router).url;
  const field = () => page().querySelector<HTMLInputElement>('app-access-form input')!;

  async function open(path: string, extra: Docs = {}) {
    docs = {
      'users/u1': { leagueIds: [] },
      'accessCodes/APPCODE2': code(),
      'accessCodes/TURNED22': code({ active: false }),
      'accessCodes/FULLCD22': code({ uses: 5 }),
      'leagueCodes/JOIN22': { leagueId: 'l1', name: 'Friends' },
      'leagues/l1': { name: 'Friends', season: 2027, adminUids: ['x'], settings: {} },
      ...extra,
    };
    reads = [];
    TestBed.configureTestingModule({
      providers: [
        ...appConfig.providers,
        {
          provide: FIREBASE_AUTH,
          useValue: { currentUser: user, authStateReady: () => Promise.resolve() },
        },
        { provide: FirestoreLoader, useValue: fakeFirestore(docs, reads) },
      ],
    });
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(path);
  }

  async function type(value: string) {
    field().value = value;
    field().dispatchEvent(new Event('input'));
    page()
      .querySelector('app-access-form form')!
      .dispatchEvent(new Event('submit', { cancelable: true }));
    await harness.fixture.whenStable();
  }

  it('is asked for before joining, and then the invite goes on', async () => {
    await open('/join/JOIN22');
    expect(url()).toBe('/access?returnUrl=%2Fjoin%2FJOIN22');
    await vi.waitFor(() => expect(field()).toBeTruthy());

    await type('appc-ode2');
    await vi.waitFor(() => expect(url()).toBe('/join/JOIN22'));
    await vi.waitFor(() => expect(text()).toContain('Friends'));
    expect(docs['access/u1']).toMatchObject({ code: 'APPCODE2', name: 'Nora' });
    expect(docs['accessCodes/APPCODE2']['uses']).toBe(2);
  });

  it('can come with the link, so nothing has to be typed', async () => {
    await open('/access/APPCODE2?returnUrl=%2Fjoin%2FJOIN22');
    await vi.waitFor(() => expect(url()).toBe('/join/JOIN22'));
    expect(docs['access/u1']).toBeDefined();
  });

  it('never leads out of the app', async () => {
    await open('/access/APPCODE2?returnUrl=%2F%2Fevil.example');
    await vi.waitFor(() => expect(url()).toBe('/'));
  });

  it('says what is wrong with a code', async () => {
    await open('/create');
    await vi.waitFor(() => expect(field()).toBeTruthy());
    for (const [typed, message] of [
      ['abc', 'There is no such code'],
      ['JOIN22', 'There is no such code'],
      ['TURNED22', 'turned off'],
      ['FULLCD22', 'as many times as it can be'],
    ]) {
      await type(typed);
      await vi.waitFor(() =>
        expect(page().querySelector('[role=alert]')?.textContent).toContain(message),
      );
      expect(field().getAttribute('aria-invalid')).toBe('true');
    }
    expect(docs['access/u1']).toBeUndefined();
  });

  it('is asked for once on the start page, then come the two choices', async () => {
    await open('/');
    TestBed.tick();
    const { LeagueService } = await import('./core/league.service');
    await TestBed.inject(LeagueService).ensureMyLeagues('u1');
    await vi.waitFor(() => expect(field()).toBeTruthy());
    expect(text()).not.toContain('Create a league');
    await type('APPCODE2');
    await vi.waitFor(() => expect(text()).toContain('Create a league'));
    await harness.navigateByUrl('/create');
    expect(url()).toBe('/create');
  });

  it('is never asked for, or read, in a league you are in', async () => {
    await open('/l/l1/standings', { 'users/u1': { leagueIds: ['l1'] } });
    expect(url()).toBe('/l/l1/standings');
    expect(reads).not.toContain('access/u1');
  });

  it('does not let a blocked person in again', async () => {
    await open('/create', { 'access/u1': { code: 'APPCODE2', name: 'Nora', blocked: true } });
    await vi.waitFor(() => expect(text()).toContain('You can no longer join or create leagues'));
    expect(field()).toBeNull();
  });

  describe('on the platform page', () => {
    const at = { toMillis: () => Date.UTC(2027, 2, 1) };
    const admin = {
      'admins/u1': {},
      'accessCodes/APPCODE2': code({ label: 'Club', createdAt: at }),
      'access/u2': { code: 'APPCODE2', name: 'Olle', createdAt: at },
    };
    const button = (label: string) =>
      page().querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);

    it('has links, also with a league in them, and codes can be turned off', async () => {
      const league = { name: 'Friends', season: 2027, joinCode: 'JOIN22', adminUids: ['x'] };
      await open('/platform/access', { ...admin, 'leagues/l1': { ...league, settings: {} } });
      await vi.waitFor(() => expect(text()).toContain('APPCODE2 Club'));
      expect(text()).toContain('1 / 5 have used it');
      expect(text()).toContain('#/access/APPCODE2 ');
      const select = page().querySelector('select')!;
      select.value = 'JOIN22';
      select.dispatchEvent(new Event('change'));
      await harness.fixture.whenStable();
      expect(text()).toContain('#/access/APPCODE2?returnUrl=%2Fjoin%2FJOIN22');

      vi.spyOn(window, 'confirm').mockReturnValue(true);
      button('Turn off APPCODE2')!.click();
      await vi.waitFor(() => expect(button('Turn on APPCODE2')).toBeTruthy());
      expect(docs['accessCodes/APPCODE2']['active']).toBe(false);
    });

    it('makes a code and removes access for a person', async () => {
      await open('/platform/access', admin);
      await vi.waitFor(() => expect(text()).toContain('Olle'));
      page()
        .querySelector('form')!
        .dispatchEvent(new Event('submit', { cancelable: true }));
      await vi.waitFor(() => expect(text()).toContain('The code is created.'));
      expect(Object.values(docs)).toContainEqual(
        expect.objectContaining({ maxUses: 20, uses: 0, active: true }),
      );

      vi.spyOn(window, 'confirm').mockReturnValue(true);
      button('Remove access: Olle')!.click();
      await vi.waitFor(() => expect(button('Give access again: Olle')).toBeTruthy());
      expect(docs['access/u2']['blocked']).toBe(true);
    });
  });
});
