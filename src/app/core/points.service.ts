import { Injectable, inject, linkedSignal } from '@angular/core';
import { roundId } from '../models/game';
import { PlayerTotals, RoundPoints, RoundScores, Standings } from '../models/scores';
import { Scoring } from '../models/scoring';
import { FirestoreLoader } from './firebase';
import { byStart, defaultSeason, toGame, toStatLines } from './games.service';
import { GameWithStats } from './points';
import { LeagueService } from './league.service';
import { completeScoring } from './scoring';

/**
 * Reads the points that Publish calculated. Published rounds rarely change, so each is read
 * once per visit; the season summaries (1 read each) are read again when a page opens.
 */
@Injectable({ providedIn: 'root' })
export class PointsService {
  private readonly firestore = inject(FirestoreLoader);
  private readonly leagues = inject(LeagueService);
  /** Reads to keep, by path. */
  private readonly kept = new Map<string, Promise<unknown>>();
  /**
   * The last table and season points read, by path, so a page can show them at once while
   * it reads them again. Cleared when another league opens.
   */
  private readonly latest = linkedSignal<number, Map<string, unknown>>({
    source: this.leagues.session,
    computation: () => new Map(),
  });

  /** The league table; null = no round published yet. */
  loadStandings(leagueId: string): Promise<Standings | null> {
    return this.read<Standings>(['leagues', leagueId, 'meta', 'standings']);
  }

  /** The table as last read; undefined = not read since the league opened. */
  lastStandings(leagueId: string): Standings | null | undefined {
    return this.latest().get(['leagues', leagueId, 'meta', 'standings'].join('/')) as
      Standings | null | undefined;
  }

  /** The season points as last read; undefined = not read since the league opened. */
  lastTotals(season: number): PlayerTotals | null | undefined {
    return this.latest().get(['playerTotals', String(season)].join('/')) as
      PlayerTotals | null | undefined;
  }

  /** Every player's season points; null = no round published yet. */
  loadTotals(season: number): Promise<PlayerTotals | null> {
    return this.read<PlayerTotals>(['playerTotals', String(season)]);
  }

  /** Every player's points in a round. */
  loadRoundPoints(season: number, number: number): Promise<RoundPoints | null> {
    return this.once(['roundPoints', roundId(season, number)]);
  }

  /** Every player's points in each published round of a season (1 read per round). */
  loadSeasonRounds(season: number): Promise<RoundPoints[]> {
    return this.cached(`roundPoints?season=${season}`, async () => {
      const { db, sdk } = await this.firestore.load();
      const snap = await sdk.getDocs(
        sdk.query(sdk.collection(db, 'roundPoints'), sdk.where('season', '==', season)),
      );
      return snap.docs.map((d) => d.data() as RoundPoints);
    });
  }

  /** A round's played games with their stats, by start time (2 reads per game). */
  loadRoundGames(season: number, number: number): Promise<GameWithStats[]> {
    const id = roundId(season, number);
    return this.cached(`games?round=${id}`, async () => {
      const { db, sdk } = await this.firestore.load();
      const snap = await sdk.getDocs(
        sdk.query(sdk.collection(db, 'games'), sdk.where('roundId', '==', id)),
      );
      const games = snap.docs
        .map((d) => toGame(d.id, d.data()))
        .filter((g) => g.status === 'played')
        .sort(byStart);
      return Promise.all(
        games.map(async (game) => ({
          game,
          lines: toStatLines((await sdk.getDoc(sdk.doc(db, 'gameStats', game.id))).data()),
        })),
      );
    });
  }

  /** The point values; null = not complete. */
  async loadScoring(): Promise<Scoring | null> {
    return completeScoring(await this.once<Scoring>(['config', 'scoring']));
  }

  /** The season to show outside a league: this year's, else the latest; null = none. */
  currentSeason(): Promise<number | null> {
    return this.cached('seasons', async () => {
      const { db, sdk } = await this.firestore.load();
      const snap = await sdk.getDocs(sdk.collection(db, 'seasons'));
      return defaultSeason(snap.docs.map((d) => Number(d.id)).sort((a, b) => b - a));
    });
  }

  /** Every team's score in a round, with the rosters used. */
  loadRoundScores(leagueId: string, season: number, number: number): Promise<RoundScores | null> {
    return this.once(['leagues', leagueId, 'roundScores', roundId(season, number)]);
  }

  /** Forgets everything read so far, after publishing. */
  clear(): void {
    this.kept.clear();
  }

  private once<T>(path: string[]): Promise<T | null> {
    return this.cached(path.join('/'), () => this.read<T>(path));
  }

  private cached<T>(key: string, read: () => Promise<T>): Promise<T> {
    let reading = this.kept.get(key) as Promise<T> | undefined;
    if (!reading) {
      reading = read();
      this.kept.set(key, reading);
      // Let the next call try again.
      reading.catch(() => this.kept.delete(key));
    }
    return reading;
  }

  private async read<T>(path: string[]): Promise<T | null> {
    const { db, sdk } = await this.firestore.load();
    const snap = await sdk.getDoc(sdk.doc(db, path.join('/')));
    const data = snap.exists() ? (snap.data() as T) : null;
    this.latest().set(path.join('/'), data);
    return data;
  }
}
