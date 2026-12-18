import { Injectable, computed, inject, signal } from '@angular/core';
import {
  GoogleAuthProvider,
  User,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import { FIREBASE_AUTH, FirestoreLoader } from './firebase';
import { StringKey, language } from '../i18n/strings';

/** Auth state for the whole app. `user` is undefined until Firebase has restored the session. */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly auth = inject(FIREBASE_AUTH);
  private readonly firestore = inject(FirestoreLoader);

  readonly user = signal<User | null | undefined>(undefined);
  readonly isAdmin = signal(false);
  readonly isLoggedIn = computed(() => !!this.user());
  readonly displayName = computed(() => {
    const u = this.user();
    return u ? u.displayName || u.email || '' : '';
  });

  /** The latest auth state being applied, so callers can wait for it. Deduped by uid. */
  private applying?: { uid: string | null; done: Promise<void> };

  constructor() {
    onAuthStateChanged(this.auth, (user) => void this.apply(user));
  }

  /**
   * Resolves once the current Firebase user (and its admin flag) is reflected in `user`.
   * Guards use this, so they never see a stale state right after a sign-in.
   */
  async whenReady(): Promise<User | null> {
    await this.auth.authStateReady();
    await this.apply(this.auth.currentUser);
    return this.user() ?? null;
  }

  async signInWithGoogle(): Promise<void> {
    const cred = await signInWithPopup(this.auth, new GoogleAuthProvider());
    await this.apply(cred.user);
  }

  async signInWithEmail(email: string, password: string): Promise<void> {
    const cred = await signInWithEmailAndPassword(this.auth, email, password);
    await this.apply(cred.user);
  }

  async signUpWithEmail(email: string, password: string, name: string): Promise<void> {
    const cred = await createUserWithEmailAndPassword(this.auth, email, password);
    if (name) {
      await updateProfile(cred.user, { displayName: name });
    }
    await this.apply(cred.user);
    this.user.set(this.auth.currentUser);
  }

  sendPasswordReset(email: string): Promise<void> {
    this.auth.languageCode = language(); // The email comes in this language.
    return sendPasswordResetEmail(this.auth, email);
  }

  signOut(): Promise<void> {
    return signOut(this.auth);
  }

  /**
   * Sets `user` and `isAdmin` for the given Firebase user. Both the auth listener and
   * the sign-in methods call this; a second call for the same uid reuses the first one.
   */
  private apply(user: User | null): Promise<void> {
    const uid = user?.uid ?? null;
    if (this.applying?.uid === uid) {
      return this.applying.done;
    }
    // Register this state before running: with no user there is no await, so the
    // body runs synchronously and must already see itself as the latest state.
    const entry: { uid: string | null; done: Promise<void> } = { uid, done: Promise.resolve() };
    this.applying = entry;
    entry.done = (async () => {
      const admin = user ? await this.checkAdmin(user.uid) : false;
      if (this.applying !== entry) {
        return; // A newer auth state arrived while the admin check was running.
      }
      this.isAdmin.set(admin);
      this.user.set(user);
    })();
    return entry.done;
  }

  /** One read per login: existence of admins/{uid} means admin. */
  private async checkAdmin(uid: string): Promise<boolean> {
    try {
      const { db, sdk } = await this.firestore.load();
      return (await sdk.getDoc(sdk.doc(db, 'admins', uid))).exists();
    } catch {
      return false;
    }
  }
}

/** Maps a Firebase auth error to a translatable message key. */
export function authErrorKey(err: unknown): StringKey {
  const code = (err as { code?: unknown } | null)?.code;
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
    case 'auth/invalid-email':
      return 'auth.error.invalidCredentials';
    case 'auth/email-already-in-use':
      return 'auth.error.emailInUse';
    case 'auth/weak-password':
      return 'auth.error.weakPassword';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'auth.error.popupClosed';
    case 'auth/too-many-requests':
      return 'auth.error.tooManyRequests';
    case 'auth/network-request-failed':
      return 'auth.error.network';
    default:
      console.error('Unexpected sign-in error', err);
      return 'auth.error.generic';
  }
}
