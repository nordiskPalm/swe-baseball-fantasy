import { TestBed } from '@angular/core/testing';
import { RouterTestingHarness } from '@angular/router/testing';
import { appConfig } from './app.config';
import { FIREBASE_AUTH, FirestoreLoader } from './core/firebase';

// The start page for someone in a league. Without one: header-leagues and access-pages.

const user = { uid: 'u1', displayName: 'Olle Lagägare' };

vi.mock('firebase/auth', () => ({
  getAuth: vi.fn(),
  GoogleAuthProvider: class {},
  onAuthStateChanged: (_: unknown, l: (u: unknown) => void) => l(user),
}));

type Docs = Record<string, Record<string, unknown>>;

const DAY = 86_400_000;
const roster = (role: string | null) =>
  Array.from({ length: 6 }, (_, i) => ({ playerId: String(i), role: role && (i < 2 ? 'P' : 'B') }));
const team = (change = {}) => ({
  ...{ ownerUid: 'u1', name: 'Dans på tredje bas', shortName: 'DTB', slogan: '' },
  ...{ rosterV1: roster('x'), rosterV2: null, transfersUsed: 0, seasonPoints: 0, ...change },
});
const league = (settings = {}) => ({ name: 'Ligan', season: 2027, adminUids: ['x'], settings });
const row = (id: string, name: string, rank: number, one: number, two: number) => ({
  ...{ id, name, shortName: name.slice(0, 3).toUpperCase(), rank, points: one + two, games: 9 },
  ...{ rounds: { 1: one, 2: two }, roundGames: { 1: 3, 2: 6 } },
});
const score = (playerId: string) => ({
  ...{ points: 0, games: 0, source: 'rosterV1' },
  roster: [{ playerId, role: 'B', points: 0, games: 0 }],
});
const season: Docs = {
  'leagues/a/meta/standings': {
    season: 2027,
    rounds: [1, 2],
    teams: [row('u1', 'Dans på tredje bas', 1, 5, 21), row('u2', 'Ekorrarna', 2, 10, 2)],
  },
  'roundPoints/2027-2': {
    season: 2027,
    number: 2,
    players: {
      7: { batting: 17, pitching: 0, games: 2 },
      8: { batting: 3, pitching: 14, games: 1 },
    },
  },
  'leagues/a/roundScores/2027-2': {
    ...{ season: 2027, number: 2 },
    teams: { u1: score('7'), u2: score('8') },
  },
};

describe('start page in a league', () => {
  let harness: RouterTestingHarness;
  let docs: Docs;
  let reads: string[];
  let failing: string[];
  const page = () => harness.routeNativeElement!;
  const text = () => page().textContent!.replace(/\s+/g, ' ');
  const step = () => page().querySelector('.step')?.textContent?.replace(/\s+/g, ' ') ?? '';

  async function open(extra: Docs, without: string[] = []) {
    docs = {
      'users/u1': { leagueIds: ['a'] },
      'leagues/a': league(),
      'leagues/a/teams/u1': team(),
      'meta/playerPool': {
        updatedAt: 1,
        clubs: [{ id: '1', name: 'Klubben', shortName: 'KLU' }],
        players: ['7 Dana Öhman', '8 Erik Björk'].map((p) => ({
          ...{ id: p[0], name: p.slice(2), clubId: '1', positions: ['P'], active: true },
        })),
      },
      ...extra,
    };
    for (const path of without) delete docs[path];
    reads = [];
    const join = (_db: unknown, ...parts: string[]) => parts.join('/');
    const sdk = {
      doc: join,
      collection: join,
      getDoc: async (path: string) => {
        reads.push(path);
        if (failing.includes(path)) throw new Error('offline');
        return {
          exists: () => path in docs,
          data: () => docs[path],
          get: (field: string) => docs[path]?.[field],
        };
      },
      getDocs: async () => ({ docs: [], size: 0 }),
    };
    TestBed.configureTestingModule({
      providers: [
        ...appConfig.providers,
        {
          provide: FIREBASE_AUTH,
          useValue: { currentUser: user, authStateReady: () => Promise.resolve() },
        },
        { provide: FirestoreLoader, useValue: { load: async () => ({ db: {}, sdk }) } },
      ],
    });
    const { LeagueService } = await import('./core/league.service');
    void TestBed.inject(LeagueService).ensureMyLeagues('u1'); // As the header does.
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/');
  }

  beforeEach(() => {
    localStorage.removeItem('league');
    failing = [];
  });

  it('shows the team and the latest round during the season', async () => {
    await open(season);
    await vi.waitFor(() => expect(text()).toContain('Best of the round'));
    expect(page().querySelector('h1')?.textContent).toBe('Hi Olle!');
    expect(text()).toContain('Dans på tredje bas');
    expect(text()).toContain('+21 points in round 2 6 games played');
    expect(text()).toContain('Up 1 place');
    const best = [...page().querySelectorAll('.best li')].map((li) =>
      li.textContent!.replace(/\s+/g, ' ').trim(),
    );
    expect(best[0]).toContain('Hitting Dana Öhman KLU · On your team');
    expect(best[0]).toContain('17 points 2 G');
    expect(best[1]).toContain('Pitching Erik Björk KLU · Ekorrarna');
    expect(step()).toBe('');
    // The table has the team: it is not read by itself. What the page adds is read once.
    expect(reads).not.toContain('leagues/a/teams/u1');
    const added = [...Object.keys(season), 'meta/playerPool'];
    expect(reads.filter((r) => added.includes(r)).sort()).toEqual(added.sort());
  });

  it('counts down to opening day and shows the next step before the season', async () => {
    const openingDay = { toMillis: () => Date.now() + 23 * DAY };
    await open({
      'seasons/2027': { openingDay },
      'leagues/a/teams/u1': team({ rosterV1: roster(null) }),
    });
    await vi.waitFor(() => expect(step()).toContain('Choose roles'));
    expect(page().querySelector('.days')?.textContent).toContain('23');
    expect(page().querySelector('.step')?.getAttribute('href')).toContain('/l/a/team');
    expect(text()).not.toContain('Latest round');
  });

  it('leads to the transfer window while it is open', async () => {
    await open({ ...season, 'leagues/a': league({ transferPhase: 'open' }) });
    await vi.waitFor(() => expect(step()).toContain('The transfer window is open'));
    expect(text()).toContain('Latest round');
  });

  it('works for a league admin without a team', async () => {
    await open({}, ['leagues/a/teams/u1']);
    await vi.waitFor(() => expect(text()).toContain('Points arrive when'));
    expect(page().querySelector('.league')?.textContent).toBe('Ligan');
    expect(step()).toBe('');
  });

  it('keeps the links when the league table fails, and can try again', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    failing = ['leagues/a/meta/standings'];
    await open(season);
    await vi.waitFor(() => expect(text()).toContain('Could not load the league'));
    expect(text()).toContain('Create a league');
    failing = [];
    page().querySelector<HTMLButtonElement>('app-message button')!.click();
    await vi.waitFor(() => expect(text()).toContain('Best of the round'));
  });

  it("keeps the team's round when only the best players fail", async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    failing = ['roundPoints/2027-2'];
    await open(season);
    await vi.waitFor(() => expect(text()).toContain("Could not load the round's best players"));
    expect(text()).toContain('+21');
    expect(text()).toContain('Create a league');
  });
});
