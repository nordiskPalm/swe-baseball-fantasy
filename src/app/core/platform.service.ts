import { Injectable, inject } from '@angular/core';
import type { Timestamp } from 'firebase/firestore';
import { League } from '../models/league';
import { Scoring } from '../models/scoring';
import { SeasonInfo } from '../models/season';
import { AuthService } from './auth.service';
import { fromDoc } from './fantasy-team.service';
import { FirestoreLoader } from './firebase';
import { LeagueService, toLeague } from './league.service';
import { syncLeagueOwnership } from './ownership-sync';
import { TeamWithId } from './roster';

/** Data shared by all leagues that only the platform admin writes (the `#/platform` pages). */
@Injectable({ providedIn: 'root' })
export class PlatformService {
  private readonly firestore = inject(FirestoreLoader);
  private readonly leagues = inject(LeagueService);
  private readonly auth = inject(AuthService);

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

  /** Every league, by name (1 read each). */
  async loadLeagues(): Promise<League[]> {
    const { db, sdk } = await this.firestore.load();
    const snap = await sdk.getDocs(sdk.collection(db, 'leagues'));
    return snap.docs
      .map((d) => toLeague(d.id, d.data()))
      .sort((a, b) => a.name.localeCompare(b.name, 'sv'));
  }

  /** The teams of any league, by name (1 read each). */
  async loadTeams(leagueId: string): Promise<TeamWithId[]> {
    const { db, sdk } = await this.firestore.load();
    const snap = await sdk.getDocs(sdk.collection(db, 'leagues', leagueId, 'teams'));
    return snap.docs
      .map((d) => ({ ...fromDoc(d.data()), id: d.id }))
      .sort((a, b) => a.name.localeCompare(b.name, 'sv'));
  }

  /** True if the user has ever joined or created a league (so the ID is real). */
  async isKnownUser(uid: string): Promise<boolean> {
    const { db, sdk } = await this.firestore.load();
    return (await sdk.getDoc(sdk.doc(db, 'users', uid))).exists();
  }

  /** Adds a league admin, and the league to their "my leagues", in one batch. */
  async addAdmin(league: League, uid: string): Promise<void> {
    const { db, sdk } = await this.firestore.load();
    const batch = sdk.writeBatch(db);
    batch.update(sdk.doc(db, 'leagues', league.id), { adminUids: sdk.arrayUnion(uid) });
    batch.set(sdk.doc(db, 'users', uid), { leagueIds: sdk.arrayUnion(league.id) }, { merge: true });
    await batch.commit();
    if (uid === this.auth.user()?.uid) this.leagues.addMine({ id: league.id, name: league.name });
    this.leagues.close();
  }

  /**
   * Removes a league admin. The league leaves their "my leagues" unless they have a team
   * in it. Checks the saved admins first: a league must keep at least one.
   */
  async removeAdmin(league: League, uid: string): Promise<void> {
    const { db, sdk } = await this.firestore.load();
    const [saved, team] = await Promise.all([
      sdk.getDoc(sdk.doc(db, 'leagues', league.id)),
      sdk.getDoc(sdk.doc(db, 'leagues', league.id, 'teams', uid)),
    ]);
    const others = ((saved.get('adminUids') as string[] | undefined) ?? []).filter(
      (id) => id !== uid,
    );
    if (!others.length) throw new Error('A league needs at least one admin');
    const batch = sdk.writeBatch(db);
    batch.update(sdk.doc(db, 'leagues', league.id), { adminUids: sdk.arrayRemove(uid) });
    if (!team.exists()) {
      batch.set(
        sdk.doc(db, 'users', uid),
        { leagueIds: sdk.arrayRemove(league.id) },
        { merge: true },
      );
    }
    await batch.commit();
    this.leagues.close();
  }

  /** Archived leagues are read-only for everyone but the platform admin (see the rules). */
  async setArchived(league: League, archived: boolean): Promise<void> {
    const { db, sdk } = await this.firestore.load();
    await sdk.updateDoc(sdk.doc(db, 'leagues', league.id), { archived });
    this.leagues.close();
  }

  /**
   * Makes a league's `ownership/` match its rosters. Null if the league's transfer window
   * is open: owners may be swapping players right now.
   */
  async syncOwnership(leagueId: string): Promise<{ set: number; removed: number } | null> {
    const firestore = await this.firestore.load();
    const { db, sdk } = firestore;
    const snap = await sdk.getDoc(sdk.doc(db, 'leagues', leagueId));
    const league = toLeague(leagueId, snap.data() ?? {});
    if (league.settings.transferPhase === 'open' && !league.archived) return null;
    return syncLeagueOwnership(firestore, leagueId, await this.loadTeams(leagueId));
  }

  /** Sets a league's `teamCount` to its actual number of teams. */
  async repairTeamCount(leagueId: string): Promise<{ before: number; after: number }> {
    const { db, sdk } = await this.firestore.load();
    const ref = sdk.doc(db, 'leagues', leagueId);
    const before = Number((await sdk.getDoc(ref)).get('teamCount') ?? 0);
    const after = (await this.loadTeams(leagueId)).length;
    if (after !== before) {
      // A change instead of a fixed number, so a team that joins meanwhile still counts.
      await sdk.updateDoc(ref, { teamCount: sdk.increment(after - before) });
      this.leagues.close();
    }
    return { before, after };
  }
}
