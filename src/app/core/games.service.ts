import { Injectable, inject, signal } from '@angular/core';
import type { Timestamp } from 'firebase/firestore';
import { Game, Round, roundId } from '../models/game';
import { StatLine } from '../models/stats';
import { FirestoreLoader } from './firebase';

/** What the admin fills in for a game. */
export type GameInput = Pick<Game, 'season' | 'roundId' | 'startsAt' | 'homeClubId' | 'awayClubId'>;

/** The change was refused, because it would lose stats or points. */
export class GameInUseError extends Error {}

/** Rounds and games, shared by all leagues. Only the platform admin writes them. */
@Injectable({ providedIn: 'root' })
export class GamesService {
  private readonly firestore = inject(FirestoreLoader);

  /** The season chosen in the console, kept while moving between its pages. */
  readonly season = signal<number | null>(null);

  /** A season's rounds and games, in order (1 read each). */
  async loadSeason(season: number): Promise<{ rounds: Round[]; games: Game[] }> {
    const { db, sdk } = await this.firestore.load();
    const inSeason = (name: string) =>
      sdk.getDocs(sdk.query(sdk.collection(db, name), sdk.where('season', '==', season)));
    const [rounds, games] = await Promise.all([inSeason('rounds'), inSeason('games')]);
    return {
      rounds: rounds.docs.map((d) => toRound(d.id, d.data())).sort((a, b) => a.number - b.number),
      games: games.docs.map((d) => toGame(d.id, d.data())).sort(byStart),
    };
  }

  /** Creates a round. The caller checks that the number is free. */
  async addRound(
    input: Pick<Round, 'season' | 'number' | 'startDate' | 'endDate'>,
  ): Promise<Round> {
    const data = { ...input, revision: 0, publishedRevision: null, publishedAt: null };
    const { db, sdk } = await this.firestore.load();
    const id = roundId(input.season, input.number);
    const ref = sdk.doc(db, 'rounds', id);
    if ((await sdk.getDoc(ref)).exists()) throw new GameInUseError('The round already exists');
    await sdk.setDoc(ref, data);
    return { id, ...data };
  }

  /** The dates are only informative, so this doesn't affect the points. */
  async setRoundDates(id: string, startDate: string, endDate: string): Promise<void> {
    const { db, sdk } = await this.firestore.load();
    await sdk.updateDoc(sdk.doc(db, 'rounds', id), { startDate, endDate });
  }

  /** Deletes a round that has no games and was never published. */
  async deleteRound(round: Round): Promise<void> {
    const { db, sdk } = await this.firestore.load();
    const ref = sdk.doc(db, 'rounds', round.id);
    const [saved, games] = await Promise.all([
      sdk.getDoc(ref),
      sdk.getDocs(
        sdk.query(sdk.collection(db, 'games'), sdk.where('roundId', '==', round.id), sdk.limit(1)),
      ),
    ]);
    if (games.docs.length || (saved.get('publishedRevision') ?? null) !== null) {
      throw new GameInUseError('The round has games or points');
    }
    await sdk.deleteDoc(ref);
  }

  async addGame(input: GameInput): Promise<Game> {
    const { db, sdk } = await this.firestore.load();
    const ref = sdk.doc(sdk.collection(db, 'games'));
    await sdk.setDoc(ref, {
      ...input,
      startsAt: sdk.Timestamp.fromMillis(input.startsAt),
      status: 'scheduled',
    });
    return { id: ref.id, ...input, status: 'scheduled' };
  }

  /**
   * Changes a game, e.g. moves a postponed one to the round when it is played. A game with
   * stats also changes the points of its old and new round, so both need publishing again.
   */
  async updateGame(id: string, input: GameInput): Promise<void> {
    const { db, sdk } = await this.firestore.load();
    const ref = sdk.doc(db, 'games', id);
    const saved = toGame(id, (await sdk.getDoc(ref)).data() ?? {});
    const batch = sdk.writeBatch(db);
    batch.update(ref, { ...input, startsAt: sdk.Timestamp.fromMillis(input.startsAt) });
    if (saved.status === 'played') {
      for (const round of new Set([saved.roundId, input.roundId])) {
        batch.update(sdk.doc(db, 'rounds', round), { revision: sdk.increment(1) });
      }
    }
    await batch.commit();
  }

  /** Deletes a game without stats. */
  async deleteGame(id: string): Promise<void> {
    const { db, sdk } = await this.firestore.load();
    if ((await sdk.getDoc(sdk.doc(db, 'gameStats', id))).exists()) {
      throw new GameInUseError('The game has stats');
    }
    await sdk.deleteDoc(sdk.doc(db, 'games', id));
  }

  /** The saved stats of a game (1 read); empty = none yet. */
  async loadStats(gameId: string): Promise<StatLine[]> {
    const { db, sdk } = await this.firestore.load();
    return toStatLines((await sdk.getDoc(sdk.doc(db, 'gameStats', gameId))).data());
  }

  /** Replaces all stats of a game. Its round then needs publishing (again). */
  saveStats(gameId: string, lines: StatLine[]): Promise<void> {
    return this.writeStats(gameId, lines);
  }

  /** Removes a game's stats, e.g. when they were entered for the wrong game. */
  removeStats(gameId: string): Promise<void> {
    return this.writeStats(gameId, null);
  }

  private async writeStats(gameId: string, lines: StatLine[] | null): Promise<void> {
    const { db, sdk } = await this.firestore.load();
    const gameRef = sdk.doc(db, 'games', gameId);
    const statsRef = sdk.doc(db, 'gameStats', gameId);
    // The game may have been moved since the page was loaded.
    const game = toGame(gameId, (await sdk.getDoc(gameRef)).data() ?? {});
    const batch = sdk.writeBatch(db);
    batch.update(gameRef, { status: lines ? 'played' : 'scheduled' });
    batch.update(sdk.doc(db, 'rounds', game.roundId), { revision: sdk.increment(1) });
    if (lines) {
      batch.set(statsRef, {
        lines: Object.fromEntries(lines.map(({ playerId, ...stats }) => [playerId, stats])),
      });
    } else batch.delete(statsRef);
    await batch.commit();
  }
}

/** The lines of a `gameStats` doc. */
export function toStatLines(data: Record<string, unknown> | undefined): StatLine[] {
  const lines = (data?.['lines'] ?? {}) as Record<string, Omit<StatLine, 'playerId'>>;
  return Object.entries(lines).map(([playerId, stats]) => ({ playerId, ...stats }));
}

/** By start time; games at the same time in a fixed order. */
export function byStart(a: Game, b: Game): number {
  return a.startsAt - b.startsAt || (a.id < b.id ? -1 : 1);
}

export function toRound(id: string, data: Record<string, unknown>): Round {
  return {
    ...(data as unknown as Round),
    id,
    publishedAt: (data['publishedAt'] as Timestamp | null | undefined)?.toMillis() ?? null,
  };
}

export function toGame(id: string, data: Record<string, unknown>): Game {
  return {
    ...(data as unknown as Game),
    id,
    startsAt: (data['startsAt'] as Timestamp | undefined)?.toMillis() ?? 0,
  };
}

/** The season to show first: this year's, else the latest. `years` is latest first. */
export function defaultSeason(years: number[], thisYear = new Date().getFullYear()): number | null {
  return years.includes(thisYear) ? thisYear : (years[0] ?? null);
}
