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
import { FirebaseError } from 'firebase/app';
import { FIREBASE_AUTH, FirestoreLoader } from './firebase';
import { StringKey } from '../i18n/strings';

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

  private readonly ready: Promise<void>;

  constructor() {
    let resolveReady!: () => void;
    this.ready = new Promise((r) => (resolveReady = r));
    onAuthStateChanged(this.auth, async (user) => {
      this.isAdmin.set(user ? await this.checkAdmin(user.uid) : false);
      this.user.set(user);
      resolveReady();
    });
  }

  /** Resolves once the initial auth state (and admin flag) is known. */
  async whenReady(): Promise<User | null> {
    await this.ready;
    return this.user() ?? null;
  }

  signInWithGoogle(): Promise<unknown> {
    return signInWithPopup(this.auth, new GoogleAuthProvider());
  }

  signInWithEmail(email: string, password: string): Promise<unknown> {
    return signInWithEmailAndPassword(this.auth, email, password);
  }

  async signUpWithEmail(email: string, password: string, name: string): Promise<void> {
    const cred = await createUserWithEmailAndPassword(this.auth, email, password);
    if (name) {
      await updateProfile(cred.user, { displayName: name });
      this.user.set(this.auth.currentUser);
    }
  }

  sendPasswordReset(email: string): Promise<void> {
    return sendPasswordResetEmail(this.auth, email);
  }

  signOut(): Promise<void> {
    return signOut(this.auth);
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
  const code = err instanceof FirebaseError ? err.code : '';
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
      return 'auth.error.generic';
  }
}
