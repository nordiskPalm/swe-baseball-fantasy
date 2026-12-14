import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import type { Timestamp } from 'firebase/firestore';
import { League, LeagueCode, LeagueSettings } from '../models/league';
import { AuthService } from './auth.service';
import { FirestoreLoader } from './firebase';
import { parseRosterLock, parseTransferPhase, parseTransferRound } from './season';

/** A league in "my leagues": enough to list and link it. */
export interface LeagueRef {
  id: string;
  name: string;
}

/**
 * The league being viewed (from the `l/:leagueId` route) and the user's leagues.
 * Only members can read a league, so a failed load means "not a member" or "no such league".
 */
@Injectable({ providedIn: 'root' })
export class LeagueService {
  private readonly firestore = inject(FirestoreLoader);
  private readonly auth = inject(AuthService);

  /** The open league; null = none (outside `l/:leagueId`). */
  readonly league = signal<League | null>(null);
  readonly id = computed(() => this.league()?.id ?? null);
  /** From `seasons/{league.season}.openingDay`; null = not set. */
  readonly openingDay = signal<number | null>(null);
  /** The user's leagues (from `users/{uid}`); null = not loaded. */
  readonly myLeagues = signal<LeagueRef[] | null>(null);
  /** League admin of the open league, or the platform admin. */
  readonly isAdmin = computed(() => {
    const uid = this.auth.user()?.uid;
    const league = this.league();
    return !!league && (this.auth.isAdmin() || (!!uid && league.adminUids.includes(uid)));
  });

  constructor() {
    // Another user (or logged out): their leagues are different.
    effect(() => {
      this.auth.user()?.uid;
      untracked(() => {
        this.league.set(null);
        this.myLeagues.set(null);
      });
    });
  }

  /** A router link inside the open league, e.g. `link('teams', id)`. */
  link(...parts: string[]): string[] {
    return ['/l', this.id() ?? '', ...parts];
  }

  /** Opens a league: 1 read for the league and 1 for its season. Null = no access. */
  async open(id: string): Promise<League | null> {
    if (this.league()?.id === id) return this.league();
    const league = await this.read(id);
    this.league.set(league);
    this.openingDay.set(null);
    if (league) await this.readSeason(league.season);
    return league;
  }

  /** Leaves the open league (e.g. on pages outside `l/:leagueId`). Caches stay per id. */
  close(): void {
    this.league.set(null);
  }

  /** Reloads the open league (after someone else may have changed it). */
  async refresh(): Promise<void> {
    const id = this.id();
    if (!id) return;
    this.league.set(await this.read(id));
  }

  /** "My leagues": 1 read for `users/{uid}`, then 1 per league for its name. */
  async loadMyLeagues(uid: string): Promise<LeagueRef[]> {
    const { db, sdk } = await this.firestore.load();
    const user = await sdk.getDoc(sdk.doc(db, 'users', uid));
    const ids = (user.get('leagueIds') as string[] | undefined) ?? [];
    const leagues = await Promise.all(ids.map((id) => this.read(id).catch(() => null)));
    const refs = leagues
      .filter((l): l is League => !!l)
      .map((l) => ({ id: l.id, name: l.name }))
      .sort((a, b) => a.name.localeCompare(b.name, 'sv'));
    this.myLeagues.set(refs);
    return refs;
  }

  /** What a join code points at; null = no such code. Readable before joining. */
  async lookupCode(code: string): Promise<LeagueCode | null> {
    const { db, sdk } = await this.firestore.load();
    const snap = await sdk.getDoc(sdk.doc(db, 'leagueCodes', code));
    return snap.exists() ? (snap.data() as LeagueCode) : null;
  }

  /** League admin: merges game settings into the open league. */
  async updateSettings(patch: Partial<LeagueSettings>): Promise<void> {
    const league = this.league();
    if (!league) throw new Error('No league open');
    const settings = { ...league.settings, ...patch };
    const { db, sdk } = await this.firestore.load();
    await sdk.updateDoc(sdk.doc(db, 'leagues', league.id), { settings });
    this.league.set({ ...league, settings });
  }

  /** Adds a league to "my leagues" after joining. */
  addMine(ref: LeagueRef): void {
    this.myLeagues.update((list) =>
      list && !list.some((l) => l.id === ref.id) ? [...list, ref] : list,
    );
  }

  /** Updates the open league after a write elsewhere (e.g. a new team). */
  patch(patch: Partial<League>): void {
    this.league.update((l) => (l ? { ...l, ...patch } : l));
  }

  private async read(id: string): Promise<League | null> {
    const { db, sdk } = await this.firestore.load();
    try {
      const snap = await sdk.getDoc(sdk.doc(db, 'leagues', id));
      return snap.exists() ? toLeague(id, snap.data()) : null;
    } catch (err) {
      if ((err as { code?: string }).code === 'permission-denied') return null;
      throw err;
    }
  }

  private async readSeason(season: number): Promise<void> {
    const { db, sdk } = await this.firestore.load();
    const snap = await sdk.getDoc(sdk.doc(db, 'seasons', String(season)));
    const day = snap.get('openingDay') as Timestamp | undefined;
    this.openingDay.set(day ? day.toMillis() : null);
  }
}

function toLeague(id: string, data: Record<string, unknown>): League {
  const s = (data['settings'] ?? {}) as Record<string, unknown>;
  return {
    id,
    name: String(data['name'] ?? ''),
    season: Number(data['season'] ?? new Date().getFullYear()),
    ownerUid: String(data['ownerUid'] ?? ''),
    adminUids: (data['adminUids'] as string[] | undefined) ?? [],
    joinCode: String(data['joinCode'] ?? ''),
    teamCount: Number(data['teamCount'] ?? 0),
    settings: {
      rosterLock: parseRosterLock(s['rosterLock']),
      transferPhase: parseTransferPhase(s['transferPhase']),
      transferRound: parseTransferRound(s['transferRound']),
      maxTeams: typeof s['maxTeams'] === 'number' ? s['maxTeams'] : 12,
    },
  };
}
