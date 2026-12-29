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

describe('header', () => {
  let fixture: ComponentFixture<App>;
  const header = () => (fixture.nativeElement as HTMLElement).querySelector('header')!;
  const nav = () =>
    [...header().querySelectorAll<HTMLAnchorElement>('nav a')].map((a) => [
      a.textContent?.trim(),
      a.getAttribute('href'),
    ]);
  const current = () => header().querySelector('nav [aria-current=page]')?.textContent?.trim();
  const select = () => header().querySelector('select');
  const shown = () => select()?.selectedOptions[0]?.textContent?.trim();
  const url = () => TestBed.inject(Router).url;
  const go = (path: string) => TestBed.inject(Router).navigateByUrl(path);
  const pick = (id: string) => {
    select()!.value = id;
    select()!.dispatchEvent(new Event('change'));
  };

  beforeEach(() => {
    localStorage.removeItem('league');
    document.title = 'app';
  });

  /** Starts the app directly on a page, like a refresh. */
  async function start(path: string, leagueIds: string[], platformAdmin = true) {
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
            ...(platformAdmin ? { 'admins/u1': {} } : {}),
            'users/u1': { leagueIds },
            'leagues/a': league('League A'),
            'leagues/b': { ...league('League B'), adminUids: ['u1'] },
            'leagues/c': league('League C'),
          }),
        },
      ],
    });
    fixture = TestBed.createComponent(App);
    fixture.autoDetectChanges();
    await go(path);
  }

  // Regression: the switcher was gone after a refresh on a page outside a league.
  it('shows the switcher on the platform page, and opens the picked league', async () => {
    await start('/platform', ['a', 'b']);
    await vi.waitFor(() => expect(shown()).toBe('League A'));
    pick('b');
    await vi.waitFor(() => expect(url()).toBe('/l/b/standings'));
    await vi.waitFor(() => expect(shown()).toBe('League B'));
  });

  it('keeps the page when switching on a league page', async () => {
    await start('/l/a/teams', ['a', 'b']);
    await vi.waitFor(() => expect(shown()).toBe('League A'));
    pick('b');
    await vi.waitFor(() => expect(url()).toBe('/l/b/teams'));
  });

  it('links to the open league on every page', async () => {
    await start('/l/b/teams', ['a', 'b']);
    const links = [
      ['Home', '/'],
      ['Standings', '/l/b/standings'],
      ['My team', '/l/b/team'],
      ['Teams', '/l/b/teams'],
      ['Players', '/players'],
    ].map(([label, href]) => [label, expect.stringContaining(href)]);
    await vi.waitFor(() => expect(nav()).toEqual(links));
    expect(current()).toBe('Teams');
    await go('/players');
    await vi.waitFor(() => expect(current()).toBe('Players'));
    expect(nav()).toEqual(links);
    expect(shown()).toBe('League B');
  });

  it('remembers the league opened last, also after a refresh', async () => {
    localStorage.setItem('league', 'b');
    await start('/players', ['a', 'b']);
    await vi.waitFor(() => expect(shown()).toBe('League B'));
    expect(nav()[1][1]).toContain('/l/b/standings');
  });

  it('does not use a remembered league the user is not in', async () => {
    localStorage.setItem('league', 'c');
    await start('/players', ['a', 'b']);
    await vi.waitFor(() => expect(shown()).toBe('League A'));
  });

  it('links to "My league" when there is only one', async () => {
    await start('/platform', ['a']);
    await vi.waitFor(() => expect(header().querySelector('a.league')).toBeTruthy());
    const link = header().querySelector<HTMLAnchorElement>('a.league')!;
    expect(link.textContent?.trim()).toBe('My league');
    expect(link.getAttribute('href')).toContain('/l/a/standings');
    expect(link.title).toBe('League A');
    expect(select()).toBeNull();
  });

  it('names a league the platform admin visits without being in it', async () => {
    await start('/l/c/teams', ['a']);
    await vi.waitFor(() => expect(shown()).toBe('League C'));
    expect([...select()!.options].map((o) => o.text)).toEqual(['League C', 'League A']);
  });

  it('shows Home and Players without leagues', async () => {
    await start('/players', []);
    await vi.waitFor(() => expect(nav().map(([label]) => label)).toEqual(['Home', 'Players']));
    expect(header().querySelector('.league')).toBeNull();
  });

  it('names each page in the title, and moves the focus to a new page', async () => {
    await start('/players', ['a', 'b']);
    await vi.waitFor(() => expect(document.title).toBe('Players · app'));
    await vi.waitFor(() => expect(shown()).toBe('League A'));
    expect(document.activeElement).toBe(document.body);
    await go('/l/a/teams');
    await vi.waitFor(() => expect(document.title).toBe('Teams · app'));
    const main = fixture.nativeElement.querySelector('main') as HTMLElement;
    await vi.waitFor(() => expect(document.activeElement).toBe(main));
    expect(main.getAttribute('aria-label')).toBe('Teams');

    // Arrow keys pick in the switcher, so it keeps the focus.
    select()!.focus();
    pick('b');
    await vi.waitFor(() => expect(url()).toBe('/l/b/teams'));
    await fixture.whenStable();
    expect(document.activeElement).toBe(select());
  });

  describe('start page', () => {
    const page = () => (fixture.nativeElement as HTMLElement).querySelector('main')!;
    const submit = async (code: string) => {
      const input = page().querySelector<HTMLInputElement>('.code-input')!;
      input.value = code;
      input.dispatchEvent(new Event('input'));
      page()
        .querySelector('form')!
        .dispatchEvent(new Event('submit', { cancelable: true }));
      await fixture.whenStable();
    };

    it('lets a new user join with a code or create a league', async () => {
      await start('/players', []);
      await go('/');
      await vi.waitFor(() =>
        expect([...page().querySelectorAll('h2')].map((h) => h.textContent)).toEqual([
          'Join a league',
          'Create a league',
        ]),
      );
      expect(page().querySelector('.choice a')?.getAttribute('href')).toContain('/create');

      await submit('abc');
      expect(page().querySelector('[role=alert]')?.textContent).toContain('Check the code');
      expect(url()).toBe('/');

      expect(page().querySelector('.code-input')?.getAttribute('aria-invalid')).toBe('true');

      await submit(' abc-234 ');
      await vi.waitFor(() => expect(url()).toBe('/join/ABC234'));
    });

    it('shows the current league, links to the others, and stays when switching', async () => {
      await start('/players', ['a', 'b']);
      await go('/');
      const others = () =>
        [...page().querySelectorAll('.leagues a')].map((a) => a.textContent.trim());
      await vi.waitFor(() => expect(others()).toEqual(['League B']));
      expect(current()).toBe('Home');
      expect(page().querySelector('form')).toBeNull();
      pick('b');
      await vi.waitFor(() => expect(others()).toEqual(['League A']));
      expect(url()).toBe('/');
      expect(shown()).toBe('League B');
    });
  });

  describe('account menu', () => {
    const toggle = () => header().querySelector<HTMLButtonElement>('button[aria-expanded]')!;
    const menu = () => header().querySelector<HTMLElement>('#account-menu')!;
    const items = () => [...menu().querySelectorAll('li')].map((li) => li.textContent?.trim());

    it('has the admin pages for admins only', async () => {
      await start('/l/a/teams', ['a', 'b'], false);
      await vi.waitFor(() => expect(shown()).toBe('League A'));
      expect(items()).toEqual(['My leagues', 'Rules and questions', 'Svenska', 'Log out']);
      pick('b');
      await vi.waitFor(() =>
        expect(items()).toEqual([
          'My leagues',
          'Rules and questions',
          'League admin',
          'Svenska',
          'Log out',
        ]),
      );
    });

    it('opens with the button, and closes with Escape or a press outside', async () => {
      await start('/players', ['a']);
      await vi.waitFor(() => expect(items()).toContain('Platform'));
      expect(menu().hidden).toBe(true);

      toggle().click();
      await vi.waitFor(() => expect(menu().hidden).toBe(false));
      expect(toggle().getAttribute('aria-expanded')).toBe('true');
      menu().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await vi.waitFor(() => expect(menu().hidden).toBe(true));

      toggle().click();
      await vi.waitFor(() => expect(menu().hidden).toBe(false));
      menu().querySelector('a')!.click();
      await vi.waitFor(() => expect(menu().hidden).toBe(true));
      // The page it opened gets the focus.
      await vi.waitFor(() => expect(document.activeElement?.tagName).toBe('MAIN'));

      toggle().click();
      await vi.waitFor(() => expect(menu().hidden).toBe(false));
      document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      await vi.waitFor(() => expect(menu().hidden).toBe(true));
    });
  });
});
