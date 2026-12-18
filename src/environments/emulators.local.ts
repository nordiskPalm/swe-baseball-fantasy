import { Auth, connectAuthEmulator } from 'firebase/auth';
import type { Firestore } from 'firebase/firestore';

type Sdk = typeof import('firebase/firestore');

// Test mode (`npm run start:test`): the Firebase emulators on this computer, with the ports
// from `firebase.local.json`.

export function useLocalAuth(auth: Auth): Auth {
  connectAuthEmulator(auth, 'http://127.0.0.1:9199', { disableWarnings: true });
  document.title = `TEST: ${document.title}`;
  return auth;
}

export function useLocalFirestore(db: Firestore, sdk: Sdk): Firestore {
  sdk.connectFirestoreEmulator(db, '127.0.0.1', 8180);
  return db;
}
