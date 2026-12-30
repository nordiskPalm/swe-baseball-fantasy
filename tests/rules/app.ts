import '@angular/compiler';
import { Injector, Type, runInInjectionContext } from '@angular/core';
import { RulesTestEnvironment, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import * as sdk from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import { FirestoreLoader } from '../../src/app/core/firebase';
import { LOGO_IDS, TeamLogo } from '../../src/app/core/team-logo';

/** The emulator with the project's rules; a project id of its own keeps test files apart. */
export function startEnv(name: string): Promise<RulesTestEnvironment> {
  return initializeTestEnvironment({
    projectId: `demo-swe-baseball-fantasy-${name}`,
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  });
}

/** Creates an app service that uses the emulator as this user, with the real SDK and rules. */
export function serviceAs<T>(
  env: RulesTestEnvironment,
  uid: string,
  service: Type<T>,
  providers: { provide: unknown; useValue: unknown }[] = [],
): T {
  const db = env.authenticatedContext(uid).firestore() as unknown as sdk.Firestore;
  const injector = Injector.create({
    providers: [
      { provide: FirestoreLoader, useValue: { load: async () => ({ db, sdk }) } },
      ...providers,
    ],
  });
  return runInInjectionContext(injector, () => new service());
}

const PEOPLE = ['boss', 'new', 'u1', 'u2', 'u3', 'u4', 'user1', 'user2'];

/** A logo of their own for each person in the tests, so that no team is refused for its logo. */
export function logoFor(uid: string): TeamLogo {
  const index = PEOPLE.indexOf(uid);
  if (index < 0) throw new Error(`Add ${uid} to PEOPLE`);
  return { id: LOGO_IDS[index], main: 'navy', secondary: 'white' };
}
