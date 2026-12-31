import { Location } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { App } from './app';
import { appConfig } from './app.config';
import { FIREBASE_AUTH, FirestoreLoader } from './core/firebase';
import { SwUpdate, VersionEvent } from '@angular/service-worker';
import { Subject } from 'rxjs';
import { PAGE_RELOAD } from './core/app-update';
import { PointsService } from './core/points.service';

// How the app feels on a phone: the tab bar, back links, the start, and pages that keep
// what they showed last time.

const user = { uid: 'u1', displayName: 'Test' };

vi.mock('firebase/auth', () => ({
  getAuth: vi.fn(),
  GoogleAuthProvider: class {},
  onAuthStateChanged: (_: unknown, l: (u: unknown) => void) => l(user),
}));

const league = (name: string) => ({ name, season: 2027, adminUids: ['x'], settings: {} });
const standings = {
  season: 2027,
  rounds: [1],
  teams: [{ id: 'u1', points: 34, games: 15, rank: 1, rounds: { 1: 34 } }],
};
const team = {
  ownerUid: 'u1',
  name: 'Dans på tredje bas',
  shortName: 'DTB',
  slogan: '',
  logo: { id: 'moose', main: 'green', secondary: 'sand' },
  rosterV1: null,
  rosterV2: null,
  transfersUsed: 0,
  seasonPoints: 34,
};

describe('app feel', () => {
  let fixture: ComponentFixture<App>;
  let reads: string[];
  const el = () => fixture.nativeElement as HTMLElement;
  const tab = (label: string) =>
    [...el().querySelectorAll<HTMLAnchorElement>('nav a')].find(
      (a) => a.textContent?.trim() === label,
    )!;
  const chosen = () => [...el().querySelectorAll('nav a.active')].map((a) => a.textContent?.trim());
  const url = () => TestBed.inject(Router).url;
  const go = (path: string) => TestBed.inject(Router).navigateByUrl(path);

  beforeEach(() => localStorage.removeItem('league'));

  let sw: {
    isEnabled: boolean;
    versionUpdates: Subject<VersionEvent>;
    unrecoverable: Subject<unknown>;
    checkForUpdate: () => Promise<boolean>;
    activateUpdate: () => Promise<boolean>;
  };

  let reload: () => void;

  async function start(path: string, leagueIds = ['a', 'b']) {
    reload = vi.fn();
    sw = {
      isEnabled: true,
      versionUpdates: new Subject(),
      unrecoverable: new Subject(),
      checkForUpdate: vi.fn(async () => false),
      activateUpdate: vi.fn(async () => true),
    };
    reads = [];
    const docs: Record<string, Record<string, unknown>> = {
      'users/u1': { leagueIds },
      'leagues/a': league('League A'),
      'leagues/b': league('League B'),
      'leagues/a/meta/standings': standings,
      'leagues/a/teams/u1': team,
      'meta/playerPool': {
        updatedAt: 1,
        clubs: [{ id: '1', name: 'Klubben', shortName: 'KLU' }],
        players: [
          { id: '7', name: 'Anna Ek', clubId: '1', positions: ['P'], jersey: 7, active: true },
        ],
      },
    };
    const join = (_db: unknown, ...parts: string[]) => parts.join('/');
    const sdk = {
      doc: join,
      collection: join,
      getDoc: async (path: string) => {
        reads.push(path);
        await new Promise((r) => setTimeout(r, 20));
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
        { provide: SwUpdate, useValue: sw },
        { provide: PAGE_RELOAD, useValue: reload },
      ],
    });
    fixture = TestBed.createComponent(App);
    fixture.autoDetectChanges();
    await go(path);
  }

  it('opens the app from the home screen on the table of the current league', async () => {
    localStorage.setItem('league', 'b');
    await start('/open');
    await vi.waitFor(() => expect(url()).toBe('/l/b/standings'));
  });

  it('opens the start page from the home screen without a league', async () => {
    await start('/open', []);
    await vi.waitFor(() => expect(url()).toBe('/'));
  });

  it('shows a tapped tab as chosen at once, before its page is ready', async () => {
    await start('/l/a/teams');
    await vi.waitFor(() => expect(chosen()).toEqual(['Teams']));
    tab('Standings').click();
    fixture.detectChanges();
    // At the tap, also where the page change is animated.
    expect(chosen()).toEqual(['Standings']);
    await vi.waitFor(() => expect(url()).toBe('/l/a/standings'));
    await vi.waitFor(() =>
      expect(el().querySelector('nav [aria-current=page]')?.textContent?.trim()).toBe('Standings'),
    );
    expect(chosen()).toEqual(['Standings']);
  });

  it('moves one bubble, with no icon in it, straight to the last tab tapped', async () => {
    await start('/l/a/teams');
    const bubble = () => el().querySelector<HTMLElement>('nav .bubble');
    const place = () => bubble()?.style.getPropertyValue('--tab');
    await vi.waitFor(() => expect(place()).toBe('3'));
    const same = bubble();
    expect(el().querySelectorAll('nav .bubble').length).toBe(1);
    expect(same?.querySelector('svg, img, app-team-logo')).toBeNull();
    // Quick taps: the first page is given up, and the bubble doesn't turn back on the way.
    const places: (string | undefined)[] = [];
    const seen = new MutationObserver(() => places.push(place()));
    seen.observe(same!, { attributes: true });
    tab('Players').click();
    fixture.detectChanges();
    tab('Standings').click();
    await vi.waitFor(() => expect(url()).toBe('/l/a/standings'));
    await fixture.whenStable();
    seen.disconnect();
    expect(new Set(places)).toEqual(new Set(['4', '1']));
    expect(bubble()).toBe(same);
    // A page outside the menu has no bubble.
    await go('/rules');
    await vi.waitFor(() => expect(bubble()).toBeNull());
  });

  it('keeps the table while it is read again, and forgets it in another league', async () => {
    await start('/l/a/standings');
    const points = TestBed.inject(PointsService);
    await vi.waitFor(() => expect(points.lastStandings('a')).toEqual(standings));
    await go('/l/a/teams');
    await go('/l/a/standings');
    // Shown at once: no loading message while the table is read again.
    expect(el().textContent).not.toContain('Loading the standings');
    await go('/l/b/standings');
    await vi.waitFor(() => expect(url()).toBe('/l/b/standings'));
    expect(points.lastStandings('a')).toBeUndefined();
  });

  it('goes back to the list it came from, else follows the link', async () => {
    await start('/players');
    await go('/players/7');
    const back = vi.spyOn(TestBed.inject(Location), 'back').mockImplementation(() => undefined);
    const link = () => el().querySelector<HTMLAnchorElement>('a.back')!;
    await vi.waitFor(() => expect(link()).toBeTruthy());
    link().click();
    expect(back).toHaveBeenCalledOnce();
    expect(url()).toBe('/players/7');

    await go('/l/a/teams');
    await go('/players/7');
    await vi.waitFor(() => expect(link()).toBeTruthy());
    link().click();
    await vi.waitFor(() => expect(url()).toBe('/players'));
    expect(back).toHaveBeenCalledOnce();
  });

  it('keeps the search on the player list while the user is elsewhere', async () => {
    await start('/players');
    const search = () => el().querySelector<HTMLInputElement>('input[type=search]')!;
    await vi.waitFor(() => expect(search()).toBeTruthy());
    search().value = 'anna';
    search().dispatchEvent(new Event('input'));
    await go('/l/a/teams');
    await go('/players');
    await vi.waitFor(() => expect(search().value).toBe('anna'));
  });

  it('shows my team on the first visit only when its points are there too', async () => {
    await start('/l/a/team');
    const parts = () => el().querySelector<HTMLElement>('.parts');
    await vi.waitFor(() => expect(parts()?.hidden).toBe(false));
    expect(el().querySelector('app-team-field')?.textContent).toContain('34');
    expect(el().textContent).not.toContain('Loading your team');
  });

  // Regression: the points box read its team before it was given it, and the page stayed empty.
  it('shows my team at once on a second visit, with its points', async () => {
    const errors = vi.spyOn(console, 'error');
    await start('/l/a/team');
    const field = () => el().querySelector('app-team-field')?.textContent ?? '';
    await vi.waitFor(() => expect(field()).toContain('34'));
    await go('/l/a/teams');
    const before = reads.length;
    await go('/l/a/team');
    await fixture.whenStable();
    expect(field()).toContain('Dans på tredje bas');
    expect(field()).toContain('34');
    // Drawn from what was read before: the new reads have not come back yet.
    expect(reads.length - before).toBeLessThan(3);
    expect(errors).not.toHaveBeenCalled();
  });

  it('says when the connection is lost, and stops when it is back', async () => {
    await start('/l/a/standings');
    const notice = () => el().querySelector('main .notice')?.textContent ?? '';
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    window.dispatchEvent(new Event('offline'));
    await fixture.whenStable();
    expect(notice()).toContain('No connection');
    onLine.mockReturnValue(true);
    window.dispatchEvent(new Event('online'));
    await fixture.whenStable();
    expect(notice()).toBe('');
  });

  it('offers a new version once it is downloaded, and looks for one when the app is back', async () => {
    await start('/l/a/standings');
    const notice = () => el().querySelector('main .update');
    await fixture.whenStable();
    expect(notice()).toBeNull();
    document.dispatchEvent(new Event('pointerdown')); // In use: no restart in the middle.
    sw.versionUpdates.next({
      type: 'VERSION_READY',
      currentVersion: { hash: 'a' },
      latestVersion: { hash: 'b' },
    });
    await fixture.whenStable();
    expect(notice()?.textContent).toContain('A new version of the app is ready.');
    expect(reload).not.toHaveBeenCalled();
    document.dispatchEvent(new Event('visibilitychange'));
    expect(sw.checkForUpdate).toHaveBeenCalled();
  });

  it('moves the bottom bar aside while a text field is in use', async () => {
    await start('/players');
    const bar = () => el().querySelector('nav')!;
    const search = () => el().querySelector<HTMLInputElement>('input[type=search]')!;
    await vi.waitFor(() => expect(search()).toBeTruthy());
    search().focus();
    await fixture.whenStable();
    expect(bar().classList).toContain('typing');
    // To another field: the keyboard stays, and so does the bar's place.
    const select = el().querySelector<HTMLSelectElement>('main select')!;
    select.focus();
    await fixture.whenStable();
    expect(bar().classList).toContain('typing');
    select.blur();
    await fixture.whenStable();
    expect(bar().classList).not.toContain('typing');
  });

  it('shows the logo of my team in the menu, and remembers it on the phone', async () => {
    localStorage.removeItem('teamLogo');
    await start('/l/a/standings');
    const logo = () => tab('My team').querySelector<HTMLElement>('app-team-logo');
    await vi.waitFor(() => expect(logo()?.querySelector('.s')).toBeTruthy());
    expect(logo()!.style.getPropertyValue('--logo-main')).toBe('var(--team-green)');
    expect(reads.filter((p) => p === 'leagues/a/teams/u1')).toHaveLength(1);
    expect(JSON.parse(localStorage.getItem('teamLogo')!)).toMatchObject({
      ...{ uid: 'u1', leagueId: 'a', logo: team.logo },
    });

    // No team in this league: the shirt, and not the logo from the other one.
    await go('/l/b/standings');
    await vi.waitFor(() => expect(url()).toBe('/l/b/standings'));
    await vi.waitFor(() => expect(logo()).toBeNull());
    expect(tab('My team').querySelector('.icon')).toBeTruthy();
  });
});
