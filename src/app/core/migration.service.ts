import { Injectable, inject } from '@angular/core';
import { FirestoreLoader } from './firebase';
import {
  DEFAULT_LEAGUE_ID,
  LegacyData,
  MigrationPlan,
  MigrationWrite,
  SERVER_TIME,
  planMigration,
} from './migration';

/** Firestore allows at most 500 writes per batch. */
const BATCH_LIMIT = 450;

/**
 * Platform admin: moves the single-league data into `leagues/default` (Milestone 4).
 * Reads the legacy collections (a few reads per team), then writes the plan. The legacy
 * docs stay until they are removed in a later step.
 */
@Injectable({ providedIn: 'root' })
export class MigrationService {
  private readonly firestore = inject(FirestoreLoader);

  /** Reads only. A repeat keeps the join code the league already has. */
  async preview(me: string, name: string, joinCode: string): Promise<MigrationPlan> {
    const { db, sdk } = await this.firestore.load();
    const [legacy, existing] = await Promise.all([
      this.readLegacy(),
      sdk.getDoc(sdk.doc(db, 'leagues', DEFAULT_LEAGUE_ID)),
    ]);
    const code = (existing.get('joinCode') as string | undefined) ?? joinCode;
    return planMigration(legacy, me, name, code);
  }

  /** Writes the plan: the league and its code first, then the rest in batches. */
  async run(plan: MigrationPlan): Promise<void> {
    const { db, sdk } = await this.firestore.load();
    const write = async (writes: MigrationWrite[]) => {
      for (let i = 0; i < writes.length; i += BATCH_LIMIT) {
        const batch = sdk.writeBatch(db);
        for (const w of writes.slice(i, i + BATCH_LIMIT)) {
          const [first, ...rest] = w.path;
          const data = Object.fromEntries(
            Object.entries(w.data).map(([k, v]) => [
              k,
              v === SERVER_TIME ? sdk.serverTimestamp() : v,
            ]),
          );
          const ref = sdk.doc(db, first, ...rest);
          if (first === 'users') {
            // Keep leagues the user may already be in.
            batch.set(
              ref,
              { leagueIds: sdk.arrayUnion(...(data['leagueIds'] as string[])) },
              { merge: true },
            );
          } else {
            batch.set(ref, data);
          }
        }
        await batch.commit();
      }
    };
    await write(plan.first);
    await write(plan.rest);
  }

  /** True once `leagues/default` exists (the migration has run). */
  async done(leagueId: string): Promise<boolean> {
    const { db, sdk } = await this.firestore.load();
    return (await sdk.getDoc(sdk.doc(db, 'leagues', leagueId))).exists();
  }

  private async readLegacy(): Promise<LegacyData> {
    const { db, sdk } = await this.firestore.load();
    const docs = async (name: string) =>
      (await sdk.getDocs(sdk.collection(db, name))).docs.map((d) => ({ id: d.id, data: d.data() }));
    const [season, reservations, teams, teamCodes, ownership] = await Promise.all([
      sdk.getDoc(sdk.doc(db, 'config', 'season')),
      sdk.getDoc(sdk.doc(db, 'config', 'reservations')),
      docs('fantasyTeams'),
      docs('teamCodes'),
      docs('ownership'),
    ]);
    return {
      season: season.exists() ? season.data() : null,
      reservations: reservations.exists() ? reservations.data() : null,
      teams,
      teamCodes,
      ownership,
    };
  }
}
