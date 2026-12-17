import { Injectable, inject } from '@angular/core';
import { roundId } from '../models/game';
import { PlayerTotals, RoundPoints, RoundScores, Standings } from '../models/scores';
import { FirestoreLoader } from './firebase';

/**
 * Reads the points that Publish calculated. Published rounds rarely change, so each is read
 * once per visit; the season summaries (1 read each) are read again when a page opens.
 */
@Injectable({ providedIn: 'root' })
export class PointsService {
  private readonly firestore = inject(FirestoreLoader);
  /** Reads of rounds by path. */
  private readonly rounds = new Map<string, Promise<unknown>>();

  /** The league table; null = no round published yet. */
  loadStandings(leagueId: string): Promise<Standings | null> {
    return this.read<Standings>(['leagues', leagueId, 'meta', 'standings']);
  }

  /** Every player's season points; null = no round published yet. */
  loadTotals(season: number): Promise<PlayerTotals | null> {
    return this.read<PlayerTotals>(['playerTotals', String(season)]);
  }

  /** Every player's points in a round. */
  loadRoundPoints(season: number, number: number): Promise<RoundPoints | null> {
    return this.once(['roundPoints', roundId(season, number)]);
  }

  /** Every team's score in a round, with the rosters used. */
  loadRoundScores(leagueId: string, season: number, number: number): Promise<RoundScores | null> {
    return this.once(['leagues', leagueId, 'roundScores', roundId(season, number)]);
  }

  /** Forgets the rounds read so far, after publishing. */
  clear(): void {
    this.rounds.clear();
  }

  private once<T>(path: string[]): Promise<T | null> {
    const key = path.join('/');
    let reading = this.rounds.get(key) as Promise<T | null> | undefined;
    if (!reading) {
      reading = this.read<T>(path);
      this.rounds.set(key, reading);
      // Let the next call try again.
      reading.catch(() => this.rounds.delete(key));
    }
    return reading;
  }

  private async read<T>(path: string[]): Promise<T | null> {
    const { db, sdk } = await this.firestore.load();
    const snap = await sdk.getDoc(sdk.doc(db, path.join('/')));
    return snap.exists() ? (snap.data() as T) : null;
  }
}
