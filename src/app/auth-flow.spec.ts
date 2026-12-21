import { TestBed } from '@angular/core/testing';
import {
  Router,
  provideRouter,
  withComponentInputBinding,
  withHashLocation,
} from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { FIREBASE_AUTH, FirestoreLoader } from './core/firebase';
import { routes } from './app.routes';
import { AuthService } from './core/auth.service';
import { Login } from './pages/login/login';
import { App } from './app';

// Like the real SDK: sign-in/out notify listeners, then resolve.
vi.mock('firebase/auth', () => ({
  getAuth: vi.fn(),
  GoogleAuthProvider: class {},
  createUserWithEmailAndPassword: vi.fn(),
  sendPasswordResetEmail: vi.fn(),
  signInWithEmailAndPassword: vi.fn(),
  signOut: async (a: FakeAuth) => a.setUser(null),
  updateProfile: vi.fn(),
  onAuthStateChanged: (a: FakeAuth, l: Listener) => a.listen(l),
  signInWithPopup: async (a: FakeAuth) => {
    const user = { uid: 'u1', displayName: 'Test' };
    a.setUser(user);
    return { user };
  },
}));

type Listener = (u: unknown) => void;

class FakeAuth {
  currentUser: unknown = null;
  private listeners: Listener[] = [];
  authStateReady = () => Promise.resolve();
  listen(l: Listener) {
    this.listeners.push(l);
    l(this.currentUser);
    return () => {};
  }
  setUser(user: unknown) {
    this.currentUser = user;
    this.listeners.forEach((l) => l(user));
  }
}

/** Firestore stub where admins/{uid} does not exist and the read takes a while. */
const slowFirestore = {
  load: async () => ({
    db: {},
    sdk: {
      doc: () => ({}),
      getDoc: () => new Promise((r) => setTimeout(() => r({ exists: () => false }), 50)),
    },
  }),
};

function setup() {
  TestBed.configureTestingModule({
    providers: [
      provideRouter(routes, withHashLocation(), withComponentInputBinding()),
      { provide: FIREBASE_AUTH, useValue: new FakeAuth() },
      { provide: FirestoreLoader, useValue: slowFirestore },
    ],
  });
  return TestBed.inject(AuthService);
}

describe('auth flow', () => {
  // Regression: the guard ran before the admin check finished, saw no user and
  // kept the login page open after a successful Google sign-in.
  it('goes to the return url right after Google sign-in', async () => {
    setup();
    const harness = await RouterTestingHarness.create();
    const login = (await harness.navigateByUrl('/login?returnUrl=%2Fjoin', Login)) as unknown as {
      google(): Promise<void>;
      error(): unknown;
    };

    await login.google();
    await harness.fixture.whenStable();

    expect(login.error()).toBeNull();
    // This user has no app code yet, so that comes first, and /join after it.
    expect(TestBed.inject(Router).url).toBe('/access?returnUrl=%2Fjoin');
  });

  // Regression: the header's "Log in" dropped the return url, and with it the league's code.
  it('keeps the invite for a new user from a shared link', async () => {
    setup();
    const fixture = TestBed.createComponent(App);
    fixture.autoDetectChanges();
    await TestBed.inject(Router).navigateByUrl('/join/ABC234');
    const app = fixture.nativeElement as HTMLElement;
    await vi.waitFor(() => expect(app.querySelector('h1')?.textContent).toBe('Create an account'));
    expect(TestBed.inject(Router).url).toContain('returnUrl=%2Fjoin%2FABC234');
    expect(app.querySelector('main')?.textContent).toContain('to join.');
    expect(app.querySelector('header a[href*=login]')).toBeNull();
  });

  // Regression: with no user there is no await in apply(), so the "is this still the
  // latest state" check ran before the state was registered and the user was never cleared.
  it('resolves to logged out on a first visit without a session', async () => {
    const auth = setup();
    expect(await auth.whenReady()).toBeNull();
    expect(auth.user()).toBeNull();
  });

  it('logs out from the header and goes home', async () => {
    const auth = setup();
    const harness = await RouterTestingHarness.create();
    await auth.signInWithGoogle();
    await harness.navigateByUrl('/join');

    const app = TestBed.createComponent(App);
    app.autoDetectChanges();
    await app.whenStable();
    const header = (app.nativeElement as HTMLElement).querySelector('header')!;
    [...header.querySelectorAll('button')]
      .find((b) => b.textContent?.trim() === 'Log out')!
      .click();
    await vi.waitFor(() => expect(auth.user()).toBeNull());
    await harness.fixture.whenStable();

    expect(auth.isLoggedIn()).toBe(false);
    expect(TestBed.inject(Router).url).toBe('/');
  });

  it('shows the menu only to people who are logged in', async () => {
    const auth = setup();
    const fixture = TestBed.createComponent(App);
    fixture.autoDetectChanges();
    const app = fixture.nativeElement as HTMLElement;
    for (const url of ['/login', '/players']) {
      await TestBed.inject(Router).navigateByUrl(url);
      await vi.waitFor(() => expect(app.querySelector('header')).not.toBeNull());
      expect(app.querySelector('nav')).toBeNull();
      expect(app.querySelector('main')?.classList).not.toContain('with-nav');
    }
    await auth.signInWithGoogle();
    await vi.waitFor(() => expect(app.querySelectorAll('nav a').length).toBeGreaterThan(0));
    expect(app.querySelector('main')?.classList).toContain('with-nav');
  });
});
