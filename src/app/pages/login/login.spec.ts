import { TestBed } from '@angular/core/testing';
import {
  Router,
  provideRouter,
  withComponentInputBinding,
  withHashLocation,
} from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { FIREBASE_AUTH, FirestoreLoader } from '../../core/firebase';
import { routes } from '../../app.routes';
import { Login } from './login';

// Like the real SDK: sign-in notifies listeners and resolves with the credential.
vi.mock('firebase/auth', () => ({
  getAuth: vi.fn(),
  GoogleAuthProvider: class {},
  createUserWithEmailAndPassword: vi.fn(),
  sendPasswordResetEmail: vi.fn(),
  signInWithEmailAndPassword: vi.fn(),
  signOut: vi.fn(),
  updateProfile: vi.fn(),
  onAuthStateChanged: (a: FakeAuth, l: Listener) => a.listen(l),
  signInWithPopup: async (a: FakeAuth) => {
    const user = { uid: 'u1', displayName: 'Test' };
    a.signIn(user);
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
  signIn(user: unknown) {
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

describe('Login', () => {
  // Regression: the guard ran before the admin check finished, saw no user and
  // kept the login page open after a successful Google sign-in.
  it('goes to the return url right after Google sign-in', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes, withHashLocation(), withComponentInputBinding()),
        { provide: FIREBASE_AUTH, useValue: new FakeAuth() },
        { provide: FirestoreLoader, useValue: slowFirestore },
      ],
    });
    const harness = await RouterTestingHarness.create();
    const login = (await harness.navigateByUrl('/login?returnUrl=%2Fteam', Login)) as unknown as {
      google(): Promise<void>;
      error(): unknown;
    };

    await login.google();
    await harness.fixture.whenStable();

    expect(login.error()).toBeNull();
    expect(TestBed.inject(Router).url).toBe('/team');
  });
});
