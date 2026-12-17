import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { appConfig } from './app.config';
import { FIREBASE_AUTH, FirestoreLoader } from './core/firebase';
import { DEFAULT_SCORING } from './models/scoring';

const user = { uid: 'u1', displayName: 'Test' };

vi.mock('firebase/auth', () => ({
  getAuth: vi.fn(),
  GoogleAuthProvider: class {},
  onAuthStateChanged: (_: unknown, l: (u: unknown) => void) => l(user),
}));

/** Firestore stub: `docs` by path, written docs end up in it too. */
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
    Timestamp: { fromMillis: (ms: number) => ({ toMillis: () => ms }) },
    getDoc: async (path: string) => snap(path),
    getDocs: async (path: string) => ({
      docs: Object.keys(docs)
        .filter((p) => p.slice(0, p.lastIndexOf('/')) === path)
        .map(snap),
    }),
    setDoc: async (path: string, data: Record<string, unknown>) => void (docs[path] = data),
  };
  return { load: async () => ({ db: {}, sdk }) };
}

describe('platform console', () => {
  let docs: Record<string, Record<string, unknown>>;
  let harness: RouterTestingHarness;
  const page = () => harness.routeNativeElement!;
  const url = () => TestBed.inject(Router).url;

  async function setup(isAdmin: boolean) {
    docs = isAdmin ? { 'admins/u1': {} } : {};
    TestBed.configureTestingModule({
      providers: [
        ...appConfig.providers,
        {
          provide: FIREBASE_AUTH,
          useValue: { currentUser: user, authStateReady: () => Promise.resolve() },
        },
        { provide: FirestoreLoader, useValue: fakeFirestore(docs) },
      ],
    });
    harness = await RouterTestingHarness.create();
  }

  afterEach(() => vi.restoreAllMocks());

  it('sends everyone but the platform admin to the start page', async () => {
    await setup(false);
    for (const path of ['/platform', '/platform/seasons', '/admin']) {
      await harness.navigateByUrl(path);
      expect(url()).toBe('/');
    }
  });

  it('opens for the platform admin, also from the old /admin link', async () => {
    await setup(true);
    await harness.navigateByUrl('/admin');
    expect(url()).toBe('/platform/players');
    expect(page().textContent).toContain('Import players');
  });

  it('adds a season and sets its opening day, after confirming', async () => {
    await setup(true);
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    await harness.navigateByUrl('/platform/seasons');
    await vi.waitFor(() => expect(page().textContent).toContain('No seasons yet'));

    const fill = async (selector: string, value: string) => {
      const input = page().querySelector<HTMLInputElement>(selector)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      const button = input.closest('form')!.querySelector('button')!;
      await vi.waitFor(() => expect(button.disabled).toBe(false));
      button.click();
    };
    await fill('input[type=text]', '2027');
    expect(confirm).toHaveBeenCalledOnce();
    expect(docs['seasons/2027']).toBeUndefined();

    confirm.mockReturnValue(true);
    await fill('input[type=text]', '2027');
    await vi.waitFor(() => expect(page().querySelector('input[type=datetime-local]')).toBeTruthy());
    expect(docs['seasons/2027']).toEqual({});

    await fill('input[type=datetime-local]', '2027-04-24T12:00');
    await vi.waitFor(() => expect(docs['seasons/2027']['openingDay']).toBeDefined());
    const day = docs['seasons/2027']['openingDay'] as { toMillis(): number };
    expect(day.toMillis()).toBe(new Date(2027, 3, 24, 12).getTime());
  });

  it('saves the scoring only once every value is filled in', async () => {
    await setup(true);
    await harness.navigateByUrl('/platform/scoring');
    await vi.waitFor(() => expect(page().querySelector('fieldset')).toBeTruthy());
    const button = () => page().querySelector<HTMLButtonElement>('button[type=submit]')!;
    expect(button().disabled).toBe(true);

    for (const input of page().querySelectorAll<HTMLInputElement>('fieldset input')) {
      input.value = '1,5';
      input.dispatchEvent(new Event('input'));
    }
    await vi.waitFor(() => expect(button().disabled).toBe(false));
    button().click();
    await vi.waitFor(() => expect(docs['config/scoring']).toBeDefined());
    expect(docs['config/scoring']).toMatchObject({
      batting: { single: 1.5 },
      pitching: { out: 1.5 },
      gamesCapPerRound: null,
    });
  });

  it('runs an action after confirming, and logs the result', async () => {
    await setup(true);
    docs['clubs/shk'] = { name: 'Hawks', shortName: 'SHK' };
    docs['players/shk-b'] = { name: 'Bo', clubId: 'shk', active: true };
    docs['players/shk-a'] = { name: 'Al', clubId: 'shk', active: false };
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    await harness.navigateByUrl('/platform/actions');
    const run = () => page().querySelector<HTMLButtonElement>('.action button')!.click();
    run();
    expect(docs['meta/playerPool']).toBeUndefined();

    confirm.mockReturnValue(true);
    run();
    await vi.waitFor(() => expect(page().textContent).toMatch(/1 clubs\s+· 2 players/));
    const names = (docs['meta/playerPool']['players'] as { name: string }[]).map((p) => p.name);
    expect(names).toEqual(['Al', 'Bo']);
  });

  it('previews a stats file with its errors, and cannot save it yet', async () => {
    await setup(true);
    docs['meta/playerPool'] = {
      clubs: [],
      players: [{ id: 'shk-al', name: 'Al', clubId: 'shk', positions: [], active: true }],
    };
    await harness.navigateByUrl('/platform/stats');
    const button = (n: number) => page().querySelectorAll<HTMLButtonElement>('section button')[n]!;
    const textarea = page().querySelector('textarea')!;
    textarea.value = 'clubShort,name,AB,H,IP\nSHK,Al,4,2,5.1\nSHK,Nobody,1,0,';
    textarea.dispatchEvent(new Event('input'));
    await vi.waitFor(() => expect(button(0).disabled).toBe(false));
    button(0).click();
    await vi.waitFor(() => expect(page().querySelector('tbody')).toBeTruthy());
    expect(page().querySelector('tbody')!.textContent).toContain('5.1');
    expect(page().textContent).toContain('Line 3: Nobody (SHK) is not in the player list.');
    expect(button(1).disabled).toBe(true);
  });

  it('fills in the default scoring, and saves it only when asked', async () => {
    await setup(true);
    await harness.navigateByUrl('/platform/scoring');
    await vi.waitFor(() => expect(page().querySelector('fieldset')).toBeTruthy());
    page().querySelector<HTMLButtonElement>('.defaults button')!.click();
    const save = page().querySelector<HTMLButtonElement>('button[type=submit]')!;
    await vi.waitFor(() => expect(save.disabled).toBe(false));
    expect(docs['config/scoring']).toBeUndefined();
    save.click();
    await vi.waitFor(() =>
      expect(docs['config/scoring']).toEqual({ ...DEFAULT_SCORING, gamesCapPerRound: null }),
    );
  });
});
