import { Injectable, inject, signal } from '@angular/core';
import { Club } from '../models/club';
import { Player } from '../models/player';
import { PlayerPool } from '../models/player-pool';
import { FirestoreLoader } from './firebase';
import { ParsedImport, diffImport, mergeImport } from './player-import';

/** Firestore allows at most 500 writes per batch. */
const BATCH_LIMIT = 500;

/**
 * The player pool. Everyone reads it from the single `meta/playerPool` doc (1 read);
 * the admin import writes the `clubs` and `players` collections and then rewrites that doc.
 */
@Injectable({ providedIn: 'root' })
export class PlayerPoolService {
  private readonly firestore = inject(FirestoreLoader);
  private loading?: Promise<PlayerPool>;

  /** undefined until loaded. */
  readonly pool = signal<PlayerPool | undefined>(undefined);

  /** Loads the pool once per session. Pass `force` to read it again. */
  load(force = false): Promise<PlayerPool> {
    if (force || !this.loading) {
      this.loading = this.readPool().then(
        (pool) => {
          this.pool.set(pool);
          return pool;
        },
        (err) => {
          this.loading = undefined; // Let the next call retry.
          throw err;
        },
      );
    }
    return this.loading;
  }

  /**
   * Admin only: reads the current clubs and players from their collections (the source
   * of truth, not the pool doc). Costs one read per document, so use it only on the admin page.
   */
  async readCollections(): Promise<{ clubs: Club[]; players: Player[] }> {
    const { db, sdk } = await this.firestore.load();
    const [clubs, players] = await Promise.all([
      sdk.getDocs(sdk.collection(db, 'clubs')),
      sdk.getDocs(sdk.collection(db, 'players')),
    ]);
    return {
      clubs: clubs.docs.map((d) => ({ ...(d.data() as Omit<Club, 'id'>), id: d.id })),
      players: players.docs.map((d) => ({ ...(d.data() as Omit<Player, 'id'>), id: d.id })),
    };
  }

  /**
   * Admin only: writes the clubs and players that changed (new, updated, deactivated),
   * then rewrites `meta/playerPool` from the full result. The pool doc is written last,
   * so re-running the same import after a failure fixes everything.
   */
  async applyImport(
    existing: { clubs: Club[]; players: Player[] },
    parsed: Pick<ParsedImport, 'clubs' | 'players'>,
  ): Promise<PlayerPool> {
    const { db, sdk } = await this.firestore.load();
    const diff = diffImport(existing.clubs, existing.players, parsed);
    const docs = [
      ...diff.clubsChanged.map(({ id, ...data }) => ({ ref: sdk.doc(db, 'clubs', id), data })),
      ...[...diff.added, ...diff.updated, ...diff.deactivated].map(({ id, ...data }) => ({
        ref: sdk.doc(db, 'players', id),
        data,
      })),
    ];
    for (let i = 0; i < docs.length; i += BATCH_LIMIT) {
      const batch = sdk.writeBatch(db);
      docs.slice(i, i + BATCH_LIMIT).forEach(({ ref, data }) => batch.set(ref, data));
      await batch.commit();
    }

    return this.writePool(mergeImport(existing.clubs, existing.players, parsed));
  }

  /** Admin only: rewrites `meta/playerPool` from the `clubs` and `players` collections. */
  async rebuild(): Promise<PlayerPool> {
    const { clubs, players } = await this.readCollections();
    const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'sv');
    return this.writePool({ clubs: clubs.sort(byName), players: players.sort(byName) });
  }

  private async writePool(data: Pick<PlayerPool, 'clubs' | 'players'>): Promise<PlayerPool> {
    const { db, sdk } = await this.firestore.load();
    const pool: PlayerPool = { updatedAt: Date.now(), ...data };
    await sdk.setDoc(sdk.doc(db, 'meta', 'playerPool'), pool);
    this.pool.set(pool);
    this.loading = Promise.resolve(pool);
    return pool;
  }

  private async readPool(): Promise<PlayerPool> {
    const { db, sdk } = await this.firestore.load();
    const snap = await sdk.getDoc(sdk.doc(db, 'meta', 'playerPool'));
    return snap.exists() ? (snap.data() as PlayerPool) : { updatedAt: 0, clubs: [], players: [] };
  }
}
