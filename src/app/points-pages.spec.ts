import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { appConfig } from './app.config';
import { FIREBASE_AUTH, FirestoreLoader } from './core/firebase';
import { seasonTotals, standingsRows, teamRoundScore } from './core/points';
import { StatRow, checkStatRows } from './core/stats-import';
import { RoundPoints, RoundScores } from './models/scores';
import { DEFAULT_SCORING } from './models/scoring';

const user = { uid: 'u1', displayName: 'Test' };

vi.mock('firebase/auth', () => ({
  getAuth: vi.fn(),
  GoogleAuthProvider: class {},
  onAuthStateChanged: (_: unknown, l: (u: unknown) => void) => l(user),
}));

/** Firestore stub over `docs`, where `failing` paths can't be read; reads take a moment, like real ones, and are listed. */
function fakeFirestore(docs: Record<string, unknown>, reads: string[], failing: Set<string>) {
  const join = (_db: unknown, ...parts: string[]) => parts.join('/');
  const snap = (path: string) => {
    const data = docs[path] as Record<string, unknown> | undefined;
    return {
      id: path.split('/').pop()!,
      exists: () => !!data,
      data: () => data,
      get: (field: string) => data?.[field],
    };
  };
  const read = async (path: string) => {
    reads.push(path);
    await new Promise((r) => setTimeout(r, 5));
    if (failing.has(path)) throw new Error('offline');
  };
  const sdk = {
    doc: join,
    collection: join,
    where: (field: string, _op: string, value: unknown) => ({ field, value }),
    query: (path: string, filter: { field: string; value: unknown }) => ({ path, filter }),
    getDoc: async (path: string) => {
      await read(path);
      return snap(path);
    },
    getDocs: async (q: string | { path: string; filter: { field: string; value: unknown } }) => {
      const { path, filter } = typeof q === 'string' ? { path: q, filter: null } : q;
      await read(path);
      const found = Object.keys(docs).filter((p) => p.slice(0, p.lastIndexOf('/')) === path);
      return {
        docs: found.map(snap).filter((d) => !filter || d.get(filter.field) === filter.value),
      };
    },
    onSnapshot: () => () => undefined,
  };
  return { load: async () => ({ db: {}, sdk }) };
}

// Two rounds in a league with two teams. a–f are on Alfa (a and b pitch), g–l on Beta.
const IDS = 'abcdefghijkl';
const roster = (ids: string) =>
  [...ids].map((playerId, i) => ({ playerId, role: i < 2 ? ('P' as const) : ('B' as const) }));
const team = (id: string, name: string, ids: string) => ({
  ...{ id, ownerUid: id, name, shortName: name.slice(0, 3).toUpperCase(), slogan: '' },
  ...{ rosterV1: roster(ids), rosterV2: null, transfersUsed: 0, seasonPoints: 0 },
});
const teams = [team('u1', 'Alfa', 'abcdef'), team('u2', 'Beta', 'ghijkl')];
const p = (batting: number, pitching = 0, games = 1) => ({ batting, pitching, games });
const rounds: RoundPoints[] = [
  {
    season: 2027,
    number: 1,
    players: { a: p(1, 12), c: p(8), d: p(3), i: p(4), j: p(5), k: p(6), m: p(7, -2) },
  },
  { season: 2027, number: 2, players: { a: p(2, 4), g: p(0, 30), c: p(-1) } },
];
const scores: RoundScores[] = rounds.map(({ season, number, players }) => ({
  ...{ season, number },
  teams: Object.fromEntries(teams.map((t) => [t.id, teamRoundScore(t, number, null, players)])),
}));

const baseDocs = () => ({
  'leagues/l1': { name: 'League', season: 2027, adminUids: ['x'], settings: {} },
  'users/u1': { leagueIds: ['l1'] },
  'seasons/2027': {},
  'leagues/l1/teams/u1': teams[0],
  'leagues/l1/teams/u2': teams[1],
  'meta/playerPool': {
    clubs: [{ id: 'exe', name: 'Eagles', shortName: 'EXE' }],
    players: [...IDS, 'm'].map((id) => ({
      ...{ id, name: `Player ${id}`, clubId: 'exe', positions: ['OF'], jersey: 1, active: true },
    })),
  },
});
const published = () => ({
  ...baseDocs(),
  'leagues/l1/meta/standings': {
    ...{ season: 2027, rounds: [1, 2] },
    teams: standingsRows(teams, scores),
  },
  'leagues/l1/roundScores/2027-1': scores[0],
  'leagues/l1/roundScores/2027-2': scores[1],
  'roundPoints/2027-1': rounds[0],
  'roundPoints/2027-2': rounds[1],
  'playerTotals/2027': seasonTotals(2027, rounds),
});

describe('pages with points', () => {
  let harness: RouterTestingHarness;
  let reads: string[];
  const page = () => harness.routeNativeElement!;
  const text = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, ' ').trim();
  const rows = (table: string) =>
    [...page().querySelectorAll(`${table} tbody tr`)].map((tr) =>
      [...tr.querySelectorAll('td')].map((td) => text(td)),
    );

  async function open(path: string, docs: Record<string, unknown>, failing = new Set<string>()) {
    reads = [];
    TestBed.configureTestingModule({
      providers: [
        ...appConfig.providers,
        {
          provide: FIREBASE_AUTH,
          useValue: { currentUser: user, authStateReady: () => Promise.resolve() },
        },
        { provide: FirestoreLoader, useValue: fakeFirestore(docs, reads, failing) },
      ],
    });
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(path);
  }

  describe('standings', () => {
    const choose = (value: string) => {
      const select = page().querySelector<HTMLSelectElement>('.round select')!;
      select.value = value;
      select.dispatchEvent(new Event('change'));
    };

    it('are the first page of a league, for the season', async () => {
      await open('/l/l1', published());
      expect(TestBed.inject(Router).url).toBe('/l/l1/standings');
      await vi.waitFor(() =>
        expect(rows('.league-table')).toEqual([
          ['1 1 up since the round before', 'BET Beta', '45'], // i, j and k in round 1, g in round 2.
          ['2 1 down since the round before', 'ALF Alfa Your team', '26'],
        ]),
      );
      const [batting, pitching] = ['batting', 'pitching'].map((k) => `[kind=${k}]`);
      expect(rows(batting).map((r) => [r[0], r[2]])).toEqual([
        ['1', '7'],
        ['1', '7'],
        ['3', '6'],
        ['4', '5'],
        ['5', '4'],
      ]);
      expect(rows(batting)[0][1]).toBe('Player m EXE · Free agent'); // 1 game, c has 2.
      expect(rows(batting)[1][1]).toBe('Player c EXE · Alfa');
      expect(rows(pitching).map((r) => r.slice(0, 1).concat(r.slice(2)))).toEqual([
        ['1', '30', '1'],
        ['2', '16', '2'],
      ]);

      const buttons = page().querySelectorAll<HTMLButtonElement>('app-leaderboard button');
      expect(buttons).toHaveLength(1); // Two pitchers: nothing more to show.
      buttons[0].click();
      await vi.waitFor(() => expect(rows(batting)).toHaveLength(7));
    });

    it('show one round when chosen, and read it once', async () => {
      await open('/l/l1/standings', published());
      await vi.waitFor(() => expect(page().querySelectorAll('select')).toHaveLength(2));
      const options = [...page().querySelectorAll('select')].map((s) => [...s.options].map(text));
      expect(options).toEqual([['2027'], ['Whole season', '1', '2']]);
      for (const [value, first] of [
        ['1', ['1', 'ALF Alfa Your team', '23']],
        ['2', ['1', 'BET Beta', '30']],
        ['1', ['1', 'ALF Alfa Your team', '23']],
      ] as const) {
        choose(value);
        await vi.waitFor(() => expect(rows('.league-table')[0]).toEqual(first));
        expect(text(page().querySelector('[role=status]'))).toBe(`Showing round ${value}`);
      }
      expect(rows('[kind=pitching]').map((r) => r[2])).toEqual(['12']);
      expect(reads.filter((r) => r === 'roundPoints/2027-1')).toHaveLength(1);
      choose('');
      await vi.waitFor(() => expect(rows('.league-table')[0][2]).toBe('45'));
    });

    it('keep the table shown while a round loads', async () => {
      await open('/l/l1/standings', published());
      await vi.waitFor(() => expect(rows('.league-table')).toHaveLength(2));
      choose('1');
      await vi.waitFor(() => expect(page().querySelector('[aria-busy=true]')).toBeTruthy(), {
        interval: 1,
      });
      expect(rows('.league-table')[0][2]).toBe('45');
      await vi.waitFor(() => expect(rows('.league-table')[0][2]).toBe('23'));
      expect(page().querySelector('[aria-busy=true]')).toBeNull();
      expect(page().querySelector('.move')).toBeNull(); // Arrows are for the season.
    });

    it('explain that no round is published yet', async () => {
      await open('/l/l1/standings', baseDocs());
      await vi.waitFor(() => expect(text(page())).toContain('No round has been published yet'));
      expect(page().querySelector('a.btn')?.getAttribute('href')).toContain('/l/l1/team');
    });
  });

  describe('team points', () => {
    const details = () => [...page().querySelectorAll('app-team-points details')];

    for (const [name, path] of [
      ['the team page', '/l/l1/teams/u1'],
      ['My team', '/l/l1/team'],
    ]) {
      it(`show the season and each round with its roster on ${name}`, async () => {
        await open(path, published());
        await vi.waitFor(() => expect(details()).toHaveLength(2));
        expect([...page().querySelectorAll('app-team-field dl > div')].map(text)).toEqual([
          'Points26',
          'Place2 of 2',
          'Games played5',
        ]);
        expect(reads.filter((r) => r === 'leagues/l1/meta/standings')).toHaveLength(1);
        expect(details().map((d) => text(d.querySelector('summary')))).toEqual([
          'Round 2 3 points 2 games played',
          'Round 1 23 points 3 games played',
        ]);
        expect(reads).not.toContain('leagues/l1/roundScores/2027-1');

        const round = details()[1] as HTMLDetailsElement;
        round.open = true;
        round.dispatchEvent(new Event('toggle'));
        await vi.waitFor(() => expect(round.querySelectorAll('li')).toHaveLength(6));
        expect([...round.querySelectorAll('li')].map(text).slice(0, 3)).toEqual([
          'Player a Pitching 12 points 1 games played',
          'Player b Pitching 0 points 0 games played',
          'Player c Hitting 8 points 1 games played',
        ]);
      });
    }

    it('are left out until a round is published', async () => {
      await open('/l/l1/teams/u1', baseDocs());
      await vi.waitFor(() => expect(text(page())).toContain('Player a'));
      expect(page().querySelector('app-team-points')?.textContent).toBe('');
      expect(page().querySelector('app-team-field dl')).toBeNull();
    });

    it('can load a round again after an error', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const failing = new Set(['leagues/l1/roundScores/2027-1']);
      await open('/l/l1/team', published(), failing);
      await vi.waitFor(() => expect(details()).toHaveLength(2));
      const round = details()[1] as HTMLDetailsElement;
      round.open = true;
      round.dispatchEvent(new Event('toggle'));
      await vi.waitFor(() =>
        expect(text(round.querySelector('[role=alert]'))).toBe('Could not load the round.'),
      );
      failing.clear();
      round.querySelector<HTMLButtonElement>('app-message button')!.click();
      await vi.waitFor(() => expect(round.querySelectorAll('li')).toHaveLength(6));
    });

    it('have a real minus sign and a colour below zero', async () => {
      const docs = published();
      const [beta, alfa] = docs['leagues/l1/meta/standings'].teams;
      docs['leagues/l1/meta/standings'].teams = [
        beta,
        { ...alfa, points: -3, rounds: { 1: 2, 2: -5 } },
      ];
      await open('/l/l1/teams/u1', docs);
      await vi.waitFor(() => expect(details()).toHaveLength(2));
      expect(text(page().querySelector('app-team-field dd'))).toBe('\u22123');
      const points = details().map((d) => d.querySelector('summary .points')!);
      expect(points.map(text)).toEqual(['\u22125 points', '2 points']);
      expect(points.map((p) => p.classList.contains('negative'))).toEqual([true, false]);
    });
  });

  describe('a new round', () => {
    const table = () => rows('.league-table').map((r) => [r[0], r[2]]);
    const field = () => text(page().querySelector('app-team-field dl'));
    let less: boolean;

    beforeEach(() => {
      localStorage.removeItem('seenRounds');
      less = false;
      vi.stubGlobal('matchMedia', () => ({ matches: less, addEventListener: () => undefined }));
      Element.prototype.animate = vi.fn(() => ({}) as Animation);
    });
    afterEach(() => {
      vi.unstubAllGlobals();
      delete (Element.prototype as Partial<Element>).animate;
      localStorage.removeItem('seenRounds');
    });

    it('comes in once in the table: first the one before it, then the new one', async () => {
      await open('/l/l1/standings', published());
      await vi.waitFor(() =>
        expect(table()).toEqual([
          ['1', '23'],
          ['2', '15'],
        ]),
      );
      await vi.waitFor(
        () =>
          expect(table()).toEqual([
            ['1 1 up since the round before', '45'],
            ['2 1 down since the round before', '26'],
          ]),
        3000,
      );
      TestBed.resetTestingModule();
      await open('/l/l1/standings', published());
      await vi.waitFor(() => expect(table()[0]?.[1]).toBe('45'));
    });

    it('comes in once in the blue field too', async () => {
      await open('/l/l1/team', published());
      await vi.waitFor(() => expect(field()).toBe('Points23Place1 of 2Games played3'));
      await vi.waitFor(() => expect(field()).toBe('Points26Place2 of 2Games played5'), 3000);
      TestBed.resetTestingModule();
      await open('/l/l1/team', published());
      await vi.waitFor(() => expect(field()).toBe('Points26Place2 of 2Games played5'));
    });

    it('brings a ball when your team takes the lead', async () => {
      const docs = published();
      const standings = docs['leagues/l1/meta/standings'];
      const [beta, alfa] = standings.teams;
      standings.teams = [
        { ...alfa, rank: 1, points: 50, rounds: { 1: 5, 2: 45 } },
        { ...beta, rank: 2 },
      ];
      await open('/l/l1/team', docs);
      await vi.waitFor(() => expect(field()).toBe('Points5Place2 of 2Games played3'));
      expect(page().querySelector('.ball')).toBeNull();
      await vi.waitFor(() => expect(page().querySelector('.ball')).toBeTruthy(), 3000);
      await vi.waitFor(() => expect(field()).toBe('Points50Place1 of 2Games played5'), 3000);
      expect(page().querySelector('.ball')).toBeNull();
    });

    it('is there at once with less motion', async () => {
      less = true;
      await open('/l/l1/standings', published());
      await vi.waitFor(() => expect(table()[0]?.[1]).toBe('45'));
      expect(Element.prototype.animate).not.toHaveBeenCalled();
    });
  });

  describe('players on My team', () => {
    const rows = (inside: string) => [...page().querySelectorAll(`${inside} .rows > li`)].map(text);

    it('show what each has given the team, in the role that counted', async () => {
      const docs = published();
      const rosterLock = 'locked';
      await open('/l/l1/team', {
        ...docs,
        'leagues/l1': { ...docs['leagues/l1'], settings: { rosterLock } },
      });
      await vi.waitFor(() => expect(rows('app-roster')[0]).toContain('points'));
      // a also has 3 hitting points, which don't count for a pitcher.
      expect(rows('app-roster').slice(0, 3)).toEqual([
        'Player a EXE · OF 16 points · 2 G Pitching',
        'Player b EXE · OF 0 points · 0 G Pitching',
        'Player c EXE · OF 7 points · 2 G Hitting',
      ]);
      expect(reads.filter((r) => r.includes('roundScores'))).toEqual([]);
    });

    it('have no points when the last publish did not save them', async () => {
      const docs = published();
      const standings = docs['leagues/l1/meta/standings'];
      standings.teams = standings.teams.map((row) => ({ ...row, players: undefined }));
      await open('/l/l1/team', docs);
      await vi.waitFor(() => expect(rows('app-roster')).toHaveLength(6));
      await vi.waitFor(() => expect(page().querySelector('app-team-field dl')).toBeTruthy());
      expect(rows('app-roster')[0]).not.toContain('points');
    });

    it('are folded away in the transfer window, where only free agents are offered', async () => {
      const docs = published();
      await open('/l/l1/team', {
        ...docs,
        'leagues/l1': { ...docs['leagues/l1'], settings: { transferPhase: 'open' } },
        ...Object.fromEntries(
          teams.flatMap((t) =>
            t.rosterV1.map((e) => [`leagues/l1/ownership/${e.playerId}`, { uid: t.id }]),
          ),
        ),
      });
      await vi.waitFor(() => expect(rows('app-team-transfers')).toHaveLength(6));
      await vi.waitFor(() => expect(rows('app-team-transfers')[0]).toContain('16 points · 2 G'));
      const folded = page().querySelector<HTMLDetailsElement>('app-roster > details')!;
      expect(folded.open).toBe(false);
      expect(text(folded.querySelector('summary'))).toBe('Roster');

      page().querySelector<HTMLButtonElement>('app-team-transfers .replace')!.click();
      const offered = () => [...page().querySelectorAll('app-player-picker li')].map(text);
      await vi.waitFor(() => expect(offered()).toEqual(['Player m EXE · OF']));
    });
  });

  describe('the checklist on My team', () => {
    const steps = () =>
      [...page().querySelectorAll('app-checklist li')].map((li) => [
        li.className,
        text(li.querySelector('strong')),
      ]);
    const withRoster = (rosterV1: unknown) => ({
      ...baseDocs(),
      'leagues/l1/teams/u1': { ...teams[0], rosterV1 },
    });

    it('waits for the draft first', async () => {
      await open('/l/l1/team', withRoster(null));
      await vi.waitFor(() =>
        expect(steps()).toEqual([
          ['done', 'Create your team'],
          ['next', 'Get your players'],
          ['later', 'Choose roles'],
          ['later', 'Opening day'],
        ]),
      );
      const next = page().querySelector('app-checklist [aria-current=step]')!;
      expect(text(next)).toContain('Next step');
      expect(text(next)).toContain('enters your 6 players');
    });

    it('then asks for roles, then waits for opening day', async () => {
      await open('/l/l1/team', withRoster(roster('abcdef').map((e) => ({ ...e, role: null }))));
      await vi.waitFor(() => expect(steps()[2]).toEqual(['next', 'Choose roles']));
    });

    it('says when the admin has locked the roles', async () => {
      const docs = withRoster(roster('abcdef').map((e) => ({ ...e, role: null })));
      const settings = { rosterLock: 'locked' };
      await open('/l/l1/team', { ...docs, 'leagues/l1': { ...docs['leagues/l1'], settings } });
      await vi.waitFor(() =>
        expect(text(page().querySelector('app-checklist [aria-current=step]'))).toContain(
          'Rosters are locked',
        ),
      );
    });

    it('has only opening day left when the roles are chosen', async () => {
      await open('/l/l1/team', baseDocs());
      await vi.waitFor(() => expect(steps()[3]).toEqual(['next', 'Opening day']));
      expect(steps().filter(([state]) => state === 'done')).toHaveLength(3);
    });

    it('is gone once the season has started', async () => {
      const openingDay = { toMillis: () => Date.now() - 1000 };
      await open('/l/l1/team', { ...baseDocs(), 'seasons/2027': { openingDay } });
      await vi.waitFor(() => expect(text(page())).toContain('The season has started'));
      expect(page().querySelector('app-checklist')).toBeNull();
    });
  });

  describe('roles on My team', () => {
    const undecided = () => {
      const docs = baseDocs();
      const rosterV1 = roster('abcdef').map((e) => ({ ...e, role: null }));
      return { ...docs, 'leagues/l1/teams/u1': { ...teams[0], rosterV1 } };
    };
    const choose = (player: string, role: 'P' | 'B') => {
      const row = [...page().querySelectorAll('app-roster li')].find((li) =>
        text(li)?.includes(`Player ${player} `),
      )!;
      row.querySelector<HTMLInputElement>(`input[value=${role}]`)!.click();
      return harness.fixture.whenStable();
    };
    const button = (label: string) =>
      [...page().querySelectorAll<HTMLButtonElement>('app-roster button')].find(
        (b) => text(b) === label,
      );
    const count = () => text(page().querySelector('app-roster .count'));
    const checked = () => page().querySelectorAll('app-roster input:checked').length;

    it('switch freely, and can be saved only with 2 and 4', async () => {
      await open('/l/l1/team', undecided());
      await vi.waitFor(() =>
        expect(text(page().querySelector('app-roster legend'))).toBe('Role for Player a'),
      );
      expect(checked()).toBe(0);
      expect(count()).toBe('Pitching 0/2 · Hitting 0/4');
      expect(text(page())).toContain('Choose roles for your players before rosters lock.');
      expect(button('Save roles')!.disabled).toBe(true);
      expect(button('Cancel')).toBeUndefined();

      for (const id of 'abc') await choose(id, 'P');
      for (const id of 'def') await choose(id, 'B');
      expect(count()).toBe('Pitching 3/2 · Hitting 3/4 Switch someone to Hitting.');
      expect(button('Save roles')!.disabled).toBe(true);

      await choose('a', 'B');
      expect(count()).toBe('Pitching 2/2 · Hitting 4/4');
      expect(button('Save roles')!.disabled).toBe(false);

      button('Cancel')!.click();
      await harness.fixture.whenStable();
      expect(checked()).toBe(0);
      expect(button('Save roles')!.disabled).toBe(true);
    });

    it('have nothing to save when they are back to the saved ones', async () => {
      await open('/l/l1/team', baseDocs());
      await vi.waitFor(() => expect(checked()).toBe(6));
      expect(button('Save roles')!.disabled).toBe(true);
      await choose('a', 'B');
      expect(button('Cancel')).toBeDefined();
      await choose('a', 'P');
      expect(count()).toBe('Pitching 2/2 · Hitting 4/4');
      expect(button('Save roles')!.disabled).toBe(true);
      expect(button('Cancel')).toBeUndefined();
    });
  });

  describe('players', () => {
    const game = (id: string, number: number, day: number, status = 'played') => ({
      ...{ season: 2027, roundId: `2027-${number}`, status },
      ...{ startsAt: { toMillis: () => Date.UTC(2027, 3, day, 12) } },
      ...{ homeClubId: 'exe', awayClubId: 'fik' },
      id,
    });
    const stats = (playerId: string, values: StatRow['values']) => ({
      lines: { [playerId]: checkStatRows([{ playerId, values }], [], []).lines[0] },
    });
    const withGames = (cap: number | null = null) => ({
      ...published(),
      'config/scoring': { ...DEFAULT_SCORING, gamesCapPerRound: cap },
      'games/g2': game('g2', 1, 25),
      'games/g1': game('g1', 1, 24),
      'games/g3': game('g3', 1, 26, 'scheduled'),
      'games/g4': game('g4', 2, 30),
      'gameStats/g1': stats('a', { AB: '4', IP: '5.1', K: '3' }),
      'gameStats/g2': stats('a', { AB: '3', H: '2', HR: '1', R: '1', RBI: '1' }),
      'gameStats/g4': stats('a', { IP: '1' }),
    });
    const openRound = async (index: number) => {
      await vi.waitFor(() => expect(page().querySelectorAll('details')).toHaveLength(2));
      const round = page().querySelectorAll('details')[index];
      round.open = true;
      round.dispatchEvent(new Event('toggle'));
      await vi.waitFor(() => expect(round.querySelector('li')).toBeTruthy());
      return [...round.querySelectorAll('li')].map(text);
    };

    it('have a page with the season, each round and the stats of its games', async () => {
      await open('/players/a', withGames());
      const items = await openRound(1);
      expect(text(page().querySelector('h1'))).toBe('Player a');
      expect(text(page().querySelector('dl'))).toBe('Hitting3Pitching16Games played2');
      expect([...page().querySelectorAll('summary')].map(text)).toEqual([
        'Round 2 Hitting 2 Pitching 4 1 games played',
        'Round 1 Hitting 1 Pitching 12 1 games played',
      ]);
      expect(items).toEqual([
        'Eagles – fik 2027-04-24 Hitting 0 Pitching 19 1 games played ' +
          'Hitting: AB 4 · H 0 Pitching: IP 5.1 · K 3 · ER 0',
        'Eagles – fik 2027-04-25 Hitting 7 Pitching 0 1 games played ' +
          'Hitting: AB 3 · H 2 · HR 1 · R 1 · RBI 1',
      ]);
      expect(reads).not.toContain('gameStats/g4');
    });

    it('mark games over the games cap', async () => {
      await open('/players/a', withGames(1));
      const items = await openRound(1);
      expect(items.map((i) => i!.includes('does not count'))).toEqual([false, true]);
      expect(items.map((i) => /(\d) games played/.exec(i!)![1])).toEqual(['1', '0']);
      expect(text(page())).toContain('at most 1.');
    });

    it('show their fantasy team, also after a refresh', async () => {
      await open('/players/a', withGames());
      await vi.waitFor(() => expect(text(page())).toContain('Fantasy team: Alfa'));
      await harness.navigateByUrl('/players/m');
      await vi.waitFor(() => expect(text(page())).toContain('Fantasy team: Free agent'));
    });

    it('say so without points, or when unknown', async () => {
      await open('/players/b', withGames());
      await vi.waitFor(() => expect(text(page())).toContain('No points yet this season'));
      await harness.navigateByUrl('/players/nobody');
      await vi.waitFor(() => expect(text(page())).toContain('Player not found'));
    });

    it('are listed with season points, most first when sorted by them', async () => {
      await open('/players', withGames());
      const button = () => page().querySelector<HTMLButtonElement>('.col-pitching');
      await vi.waitFor(() => expect(button()).toBeTruthy());
      button()!.click();
      const first = () =>
        [...page().querySelectorAll('.list li')]
          .slice(0, 2)
          .map((li) => [text(li.querySelector('.name')), text(li.querySelector('.season'))]);
      await vi.waitFor(() =>
        expect(first()).toEqual([
          ['Player g', 'Hitting 0 Pitching 30 Total 30 G 1'],
          ['Player a', 'Hitting 3 Pitching 16 Total 19 G 2'],
        ]),
      );
    });

    it('are sorted with a dropdown and a direction button on small screens', async () => {
      await open('/players', withGames());
      const select = () => page().querySelector<HTMLSelectElement>('.sort-pick select')!;
      const direction = () => page().querySelector<HTMLButtonElement>('.sort-pick button')!;
      const names = () => [...page().querySelectorAll('.list .name')].map(text);
      await vi.waitFor(() =>
        expect([...(select()?.options ?? [])].map((o) => text(o))).toEqual([
          ...['Jersey number', 'Name', 'Club', 'Position', 'Fantasy team'],
          ...['Hitting', 'Pitching', 'Total', 'Games played'],
        ]),
      );
      expect(select().value).toBe('name');
      expect(text(direction())).toContain('Ascending');

      select().value = 'total';
      select().dispatchEvent(new Event('change'));
      await vi.waitFor(() => expect(names().slice(0, 2)).toEqual(['Player g', 'Player a']));
      expect(text(direction())).toContain('Descending, change order');
      expect(text(page().querySelector('[role=status]'))).toBe('Sorted by Total, descending');

      direction().click();
      await vi.waitFor(() => expect(names().slice(0, 2)).not.toContain('Player g'));
      expect(select().value).toBe('total');
      expect(page().querySelector('.col-total')?.getAttribute('aria-pressed')).toBe('true');
    });

    it('have a real minus sign and a colour below zero', async () => {
      const docs = withGames();
      docs['playerTotals/2027'].players['a'] = p(-3, 2);
      docs['roundPoints/2027-2'] = { season: 2027, number: 2, players: { a: p(-6, 4) } };
      await open('/players', docs);
      const row = () =>
        [...page().querySelectorAll('.list li')].find((li) => text(li)?.includes('Player a'));
      await vi.waitFor(() =>
        expect(text(row()?.querySelector('.season'))).toBe(
          'Hitting \u22123 Pitching 2 Total \u22121 G 1',
        ),
      );
      expect([...row()!.querySelectorAll('.negative')].map(text)).toEqual(['\u22123', '\u22121']);

      await harness.navigateByUrl('/players/a');
      await vi.waitFor(() =>
        expect(text(page().querySelector('summary'))).toContain('Hitting \u22126 Pitching 4'),
      );
      expect(text(page().querySelector('dd'))).toBe('\u22125');
      expect(page().querySelectorAll('summary .negative')).toHaveLength(1);
    });

    it('can be loaded again after an error', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const docs: Record<string, unknown> = withGames();
      const failing = new Set(['meta/playerPool']);
      await open('/players', docs, failing);
      const retry = (inside = 'app-message') =>
        page().querySelector<HTMLButtonElement>(`${inside} button`);
      await vi.waitFor(() =>
        expect(text(page().querySelector('[role=alert]'))).toContain('Could not load the players'),
      );
      failing.clear();
      retry()!.click();
      await vi.waitFor(() => expect(page().querySelectorAll('.list li')).toHaveLength(13));
      expect(page().querySelector('[role=alert]')).toBeNull();

      failing.add('games');
      await harness.navigateByUrl('/players/a');
      await vi.waitFor(() => expect(page().querySelectorAll('details')).toHaveLength(2));
      const round = page().querySelectorAll('details')[1];
      round.open = true;
      round.dispatchEvent(new Event('toggle'));
      await vi.waitFor(() =>
        expect(text(round.querySelector('[role=alert]'))).toBe('Could not load the round.'),
      );
      failing.clear();
      retry('details')!.click();
      await vi.waitFor(() => expect(round.querySelectorAll('li')).toHaveLength(2));
    });

    it('are listed without points when those fail, with a way to try again', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const failing = new Set(['playerTotals/2027']);
      await open('/players', withGames(), failing);
      await vi.waitFor(() =>
        expect(text(page().querySelector('[role=alert]'))).toBe('Could not load the points.'),
      );
      expect(page().querySelectorAll('.list li')).toHaveLength(13);
      failing.clear();
      page().querySelector<HTMLButtonElement>('app-message button')!.click();
      await vi.waitFor(() => expect(page().querySelector('.season')).toBeTruthy());
    });

    it('are listed without points until a round is published', async () => {
      await open('/players', baseDocs());
      await vi.waitFor(() => expect(text(page())).toContain('Player a'));
      expect(page().querySelector('.col-pitching')).toBeNull();
      expect(page().querySelector('.season')).toBeNull();
    });
  });
});
