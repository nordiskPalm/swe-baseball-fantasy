import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { appConfig } from './app.config';
import { FIREBASE_AUTH, FirestoreLoader } from './core/firebase';
import { checkStatRows } from './core/stats-import';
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
    query: (path: string) => path,
    where: () => undefined,
    serverTimestamp: () => ({ toMillis: () => 1 }),
    updateDoc: async (path: string, data: Record<string, unknown>) =>
      void Object.assign(docs[path], data),
    increment: (n: number) => n, // Only used from 0 here.
    writeBatch: () => ({
      update: (path: string, data: Record<string, unknown>) => Object.assign(docs[path], data),
      set: (path: string, data: Record<string, unknown>) => void (docs[path] = data),
      commit: async () => undefined,
    }),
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

  it('imports teams and players, reports it, and has nothing to do the second time', async () => {
    await setup(true);
    const site = 'https://stats.baseboll-softboll.se/en/teams/901/players';
    const csv = [
      'player_id,first_name,last_name,team_id,team_code,jersey_number,positions,bats,throws,source_url',
      `101,Åsa,Welin-Berger,901,EXE,0,P/OF,R,R,${site}/101`,
      `102,Bo,Ek,901,EXE,x,C,R,R,${site}/102`,
    ].join('\n');
    docs['players/103'] = { name: 'Old', clubId: '901', positions: [], active: true };
    docs['leagues/l1/teams/u1'] = { rosterV1: [{ playerId: '101', role: 'P' }] };
    await harness.navigateByUrl('/platform/players');
    const button = (text: string) =>
      [...page().querySelectorAll('button')].find((b) => b.textContent!.trim() === text);
    const preview = async () => {
      await vi.waitFor(() => expect(button('Preview')?.disabled).toBe(false));
      button('Preview')!.click();
    };

    const area = page().querySelector('textarea')!;
    area.value = csv;
    area.dispatchEvent(new Event('input'));
    await preview();
    await vi.waitFor(() => expect(page().textContent).toContain('Add the teams file'));
    expect(page().textContent).toContain('nothing can be imported');
    expect(button('Apply import')).toBeUndefined();

    const input = page().querySelector<HTMLInputElement>('input[type=file]')!;
    const file = { text: async () => 'team_id,team_code,name,elitserien\n901,EXE,Eagles,true' };
    Object.defineProperty(input, 'files', { value: [file] });
    input.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(page().textContent).not.toContain('Add the teams file'));
    await preview();
    await vi.waitFor(() => expect(button('Apply import')).toBeTruthy());
    expect(docs['players/101']).toBeUndefined();
    button('Apply import')!.click();
    await vi.waitFor(() => expect(page().textContent).toContain('Import done'));
    expect(page().textContent).toMatch(/1\s+New players/);
    expect(page().textContent).toMatch(/1\s+Skipped rows/);
    expect(page().textContent).toContain('Line 3: Jersey "x" is not a number.');
    expect(docs['clubs/901']).toEqual({ name: 'Eagles', shortName: 'EXE' });
    expect(docs['players/101']).toMatchObject({ name: 'Åsa Welin-Berger', jersey: null });
    expect(docs['players/102']).toBeUndefined();
    expect(docs['players/103']['active']).toBe(false);
    expect(docs['leagues/l1/teams/u1']).toEqual({ rosterV1: [{ playerId: '101', role: 'P' }] });

    await preview();
    await vi.waitFor(() => expect(page().textContent).toContain('Nothing to import.'));
  });

  it('imports a stats file into the table, and saves it once corrected', async () => {
    await setup(true);
    const player = (id: string, name: string) => ({ id, name, clubId: 'shk', active: true });
    docs['meta/playerPool'] = {
      clubs: [{ id: 'shk', name: 'Hawks', shortName: 'SHK' }],
      players: [player('101', 'Al'), player('102', 'Bo')],
    };
    docs['config/scoring'] = { ...DEFAULT_SCORING, gamesCapPerRound: null };
    docs['seasons/2027'] = {};
    docs['rounds/2027-1'] = { season: 2027, number: 1, revision: 0, publishedRevision: null };
    docs['games/g1'] = {
      ...{ season: 2027, roundId: '2027-1', startsAt: { toMillis: () => 0 } },
      ...{ homeClubId: 'shk', awayClubId: 'lek', status: 'scheduled' },
    };
    await harness.navigateByUrl('/platform/stats?game=g1');
    const button = (text: string) =>
      [...page().querySelectorAll('button')].find((b) => b.textContent!.trim() === text)!;
    const type = (el: HTMLInputElement | HTMLTextAreaElement, value: string) => {
      el.value = value;
      el.dispatchEvent(new Event('input'));
    };
    const importCsv = async (rows: string) => {
      type(page().querySelector('textarea')!, `player_id,AB,H,IP\n${rows}`);
      await vi.waitFor(() => expect(button('Put in the table').disabled).toBe(false));
      button('Put in the table').click();
    };
    await vi.waitFor(() => expect(page().querySelector('textarea')).toBeTruthy());

    await importCsv('101,4,2,\n999,1,0,');
    await vi.waitFor(() =>
      expect(page().textContent).toContain('Line 3: Player 999 is not in the player list.'),
    );
    expect(page().querySelector('tbody')).toBeNull();

    await importCsv('101,4,5,\n102,0,0,2.1');
    await vi.waitFor(() => expect(page().textContent).toContain('Al: H is more than AB.'));
    expect(button('Save stats').disabled).toBe(true);
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    await harness.navigateByUrl('/platform/games').catch(() => undefined);
    expect(confirm).toHaveBeenCalled(); // Unsaved stats: stays on the page.
    expect(url()).toContain('/platform/stats');

    type(page().querySelector('input[aria-label="Al H"]')!, '2');
    await vi.waitFor(() => expect(button('Save stats').disabled).toBe(false));
    const cells = [...page().querySelectorAll('tbody tr')].map((tr) =>
      [...tr.querySelectorAll('td')].slice(-3, -1).map((td) => td.textContent!.trim()),
    );
    expect(cells).toEqual([
      ['2', '0'],
      ['0', '7'],
    ]);

    button('Save stats').click();
    await vi.waitFor(() => expect(docs['gameStats/g1']).toBeDefined());
    expect(docs['gameStats/g1']['lines']).toMatchObject({
      '101': { batting: { atBat: 4, single: 2 } },
      '102': { pitching: { out: 7 } },
    });
    expect(docs['games/g1']['status']).toBe('played');
    expect(docs['rounds/2027-1']['revision']).toBe(1);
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

  it('publishes a round after confirming, and shows the result per league', async () => {
    await setup(true);
    const line = checkStatRows([{ playerId: 'shk-al', values: { IP: '2' } }], [], []).lines[0];
    docs['meta/playerPool'] = {
      clubs: [{ id: 'shk', name: 'Hawks', shortName: 'SHK' }],
      players: [],
    };
    docs['config/scoring'] = { ...DEFAULT_SCORING, gamesCapPerRound: null };
    docs['seasons/2027'] = {};
    docs['rounds/2027-1'] = {
      ...{ season: 2027, number: 1, startDate: '2027-04-24', endDate: '2027-04-30' },
      ...{ revision: 1, publishedRevision: null, publishedAt: null },
    };
    const game = {
      ...{ season: 2027, roundId: '2027-1', startsAt: { toMillis: () => 0 } },
      ...{ homeClubId: 'shk', awayClubId: 'lek' },
    };
    docs['games/g1'] = { ...game, status: 'played' };
    docs['games/g2'] = { ...game, status: 'scheduled' };
    docs['gameStats/g1'] = { lines: { 'shk-al': line } };
    docs['leagues/l1'] = { name: 'Friends', season: 2027, settings: {} };
    docs['leagues/l1/teams/t1'] = {
      ...{ name: 'Alfa', shortName: 'ALF', rosterV2: null, seasonPoints: 0 },
      rosterV1: [{ playerId: 'shk-al', role: 'P' }],
    };
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    await harness.navigateByUrl('/platform/games');
    const publish = () =>
      [...page().querySelectorAll('button')].find((b) => /^Publish/.test(b.textContent!.trim()));
    await vi.waitFor(() => expect(publish()?.disabled).toBe(false));
    expect(page().textContent).toContain('Not published');
    publish()!.click();
    expect(confirm.mock.calls[0][0]).toContain('Games without stats: 1.');
    expect(docs['roundPoints/2027-1']).toBeUndefined();

    confirm.mockReturnValue(true);
    publish()!.click();
    await vi.waitFor(() => expect(page().textContent).toContain('Published. The results'));
    expect(docs['leagues/l1/meta/standings']).toMatchObject({
      teams: [{ name: 'Alfa', points: 6, rank: 1 }],
    });
    expect(page().querySelector('app-action-log')!.textContent).toMatch(
      /Round 1, Friends\)[\s\S]*1 teams scored[\s\S]*1 without complete roles/,
    );
    expect(publish()!.textContent).toContain('Publish again');
  });
});
