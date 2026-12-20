import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { appConfig } from './app.config';
import { FIREBASE_AUTH, FirestoreLoader } from './core/firebase';
import { setLanguage } from './i18n/strings';
import { DEFAULT_SCORING, Scoring } from './models/scoring';

vi.mock('firebase/auth', () => ({
  getAuth: vi.fn(),
  GoogleAuthProvider: class {},
  onAuthStateChanged: (_: unknown, l: (u: unknown) => void) => l(null),
}));

describe('rules page, logged out', () => {
  let harness: RouterTestingHarness;
  let scoring: Scoring | null;
  let offline: boolean;
  let reads: string[];
  const page = () => harness.routeNativeElement!;
  const rows = () =>
    [...page().querySelectorAll('tbody tr')].map((tr) =>
      [...tr.querySelectorAll('td')].map((td) => td.textContent!.trim()),
    );

  async function open(): Promise<void> {
    reads = [];
    const sdk = {
      doc: (_db: unknown, path: string) => path,
      getDoc: async (path: string) => {
        reads.push(path);
        if (offline) throw new Error('offline');
        return { exists: () => !!scoring, data: () => scoring };
      },
    };
    TestBed.configureTestingModule({
      providers: [
        ...appConfig.providers,
        {
          provide: FIREBASE_AUTH,
          useValue: { currentUser: null, authStateReady: () => Promise.resolve() },
        },
        { provide: FirestoreLoader, useValue: { load: async () => ({ db: {}, sdk }) } },
      ],
    });
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/rules');
  }

  beforeEach(() => {
    scoring = null;
    offline = false;
  });
  afterEach(() => vi.restoreAllMocks());

  it('shows the saved point values and the games cap, with 1 read', async () => {
    scoring = {
      batting: { ...DEFAULT_SCORING.batting, homeRun: 7 },
      pitching: { ...DEFAULT_SCORING.pitching, loss: -2.5 },
      gamesCapPerRound: 3,
    };
    await open();
    expect(TestBed.inject(Router).url).toBe('/rules');
    await vi.waitFor(() => expect(rows()).toHaveLength(21));
    expect(rows()).toContainEqual(['Home run', '7']);
    expect(rows()).toContainEqual(['Loss (L)', '−2.5']);
    expect(page().textContent).toContain('first 3 games in each round');
    expect(page().textContent).not.toContain('preliminary');
    expect(reads).toEqual(['config/scoring']);
  });

  it('shows the defaults as preliminary when no values are saved', async () => {
    await open();
    await vi.waitFor(() => expect(page().textContent).toContain('preliminary'));
    expect(rows()).toContainEqual(['Home run', '4']);
    expect(page().textContent).not.toContain('games in each round count');
  });

  it('keeps the rules and questions when the values cannot be read, and tries again', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    offline = true;
    await open();
    await vi.waitFor(() => expect(page().querySelector('[role=alert]')).toBeTruthy());
    expect(page().querySelectorAll('details')).toHaveLength(8);
    expect(rows()).toEqual([]);
    offline = false;
    page().querySelector<HTMLButtonElement>('app-message button')!.click();
    await vi.waitFor(() => expect(rows()).toHaveLength(21));
  });

  it('says what is saved about people, where, and how to be removed', async () => {
    await open();
    const section = [...page().querySelectorAll('section')].at(-1)!;
    expect(section.querySelector('h2')?.textContent).toBe('Your data');
    expect([...section.querySelectorAll('li strong')].map((b) => b.textContent)).toEqual([
      'What is saved?',
      'Who can see it?',
      'Where is it?',
      'Want to be removed?',
    ]);
  });

  it('follows the language, with the important words in bold', async () => {
    await open();
    const bold = () => page().querySelector('strong')?.textContent;
    expect(bold()).toBe('2 for Pitching and 4 for Hitting');
    expect(page().querySelector('li')?.textContent?.trim()).toBe(
      '6 players: 2 for Pitching and 4 for Hitting.',
    );
    await setLanguage('sv');
    await vi.waitFor(() => expect(bold()).toBe('2 för Pitching och 4 för Hitting'));
    expect(page().textContent).not.toContain('**');
    await setLanguage('en');
  });
});
