import type { Auth } from 'firebase/auth';
import type { Firestore } from 'firebase/firestore';

type Sdk = typeof import('firebase/firestore');

// Does nothing: the app uses the real Firebase. `npm run start:test` replaces this file with
// `emulators.local.ts`, so no emulator code ends up in the live site.

export function useLocalAuth(auth: Auth): Auth {
  return auth;
}

export function useLocalFirestore(db: Firestore, _sdk: Sdk): Firestore {
  return db;
}
