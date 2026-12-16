import { Injectable, inject } from '@angular/core';
import type { Timestamp } from 'firebase/firestore';
import { Scoring } from '../models/scoring';
import { SeasonInfo } from '../models/season';
import { FirestoreLoader } from './firebase';
import { LeagueService } from './league.service';

/** Data shared by all leagues that only the platform admin writes (the `#/platform` pages). */
@Injectable({ providedIn: 'root' })
export class PlatformService {
  private readonly firestore = inject(FirestoreLoader);
  private readonly leagues = inject(LeagueService);

  /** Every season, latest first (1 read each, a few docs). */
  async loadSeasons(): Promise<SeasonInfo[]> {
    const { db, sdk } = await this.firestore.load();
    const snap = await sdk.getDocs(sdk.collection(db, 'seasons'));
    return snap.docs
      .map((d) => ({
        year: Number(d.id),
        openingDay: (d.get('openingDay') as Timestamp | undefined)?.toMillis() ?? null,
      }))
      .filter((s) => Number.isInteger(s.year))
      .sort((a, b) => b.year - a.year);
  }

  /** Creates or changes a season; `openingDay` null = not set. */
  async saveSeason({ year, openingDay }: SeasonInfo): Promise<void> {
    const { db, sdk } = await this.firestore.load();
    await sdk.setDoc(
      sdk.doc(db, 'seasons', String(year)),
      openingDay === null ? {} : { openingDay: sdk.Timestamp.fromMillis(openingDay) },
    );
    // The open league holds the old opening day: read it again when it is next opened.
    this.leagues.close();
  }

  /** The shared scoring table; null = not set yet. */
  async loadScoring(): Promise<Scoring | null> {
    const { db, sdk } = await this.firestore.load();
    const snap = await sdk.getDoc(sdk.doc(db, 'config', 'scoring'));
    return snap.exists() ? (snap.data() as Scoring) : null;
  }

  async saveScoring(scoring: Scoring): Promise<void> {
    const { db, sdk } = await this.firestore.load();
    await sdk.setDoc(sdk.doc(db, 'config', 'scoring'), scoring);
  }
}
