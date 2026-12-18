import { Injectable, InjectionToken, inject } from '@angular/core';
import { FirebaseApp, initializeApp } from 'firebase/app';
import { Auth, getAuth } from 'firebase/auth';
import type { Firestore } from 'firebase/firestore';
import { useLocalAuth, useLocalFirestore } from '../../environments/emulators';
import { environment } from '../../environments/environment';
import { Usage, countUsage } from './usage';

export const FIREBASE_APP = new InjectionToken<FirebaseApp>('FIREBASE_APP', {
  providedIn: 'root',
  factory: () => initializeApp(environment.firebase),
});

export const FIREBASE_AUTH = new InjectionToken<Auth>('FIREBASE_AUTH', {
  providedIn: 'root',
  factory: () => useLocalAuth(getAuth(inject(FIREBASE_APP))),
});

/**
 * Firestore is large, so it is loaded on first use instead of in the initial bundle.
 * Usage: `const { db, sdk } = await inject(FirestoreLoader).load();`
 */
@Injectable({ providedIn: 'root' })
export class FirestoreLoader {
  private readonly app = inject(FIREBASE_APP);
  private readonly usage = inject(Usage);
  private loading?: Promise<{ db: Firestore; sdk: typeof import('firebase/firestore') }>;

  load() {
    return (this.loading ??= import('firebase/firestore').then((sdk) => ({
      db: useLocalFirestore(sdk.getFirestore(this.app), sdk),
      sdk: countUsage(sdk, this.usage),
    })));
  }
}
