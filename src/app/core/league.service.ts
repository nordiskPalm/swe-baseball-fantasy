import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import type { Timestamp } from 'firebase/firestore';
import {
  DEFAULT_SETTINGS,
  League,
  LeagueCode,
  LeagueSettings,
  MAX_TEAMS,
  randomJoinCode,
} from '../models/league';
import { AuthService } from './auth.service';
import { FirestoreLoader } from './firebase';
import { parseRosterLock, parseTransferPhase, parseTransferRound } from './season';

/** A league that is being opened. */
interface Opening {
  id: string;
  done: Promise<League | null>;
}

const LAST_LEAGUE_KEY = 'league';

function readLastId(): string | null {
  try {
    return localStorage.getItem(LAST_LEAGUE_KEY);
  } catch {
    return null;
  }
}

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
  /**
   * Changes each time a league is opened or closed. Caches of one league's data use it as
   * the source of a `linkedSignal`, so a page never sees the previous league's data.
   */
  readonly session = signal(0);
  /** From `seasons/{league.season}.openingDay`; null = not set. */
  readonly openingDay = signal<number | null>(null);
  /** The user's leagues (from `users/{uid}`); null = not loaded. */
  readonly myLeagues = signal<LeagueRef[] | null>(null);
  /** Loading "my leagues" failed. */
  readonly myLeaguesError = signal(false);
  private loadingMine?: Promise<LeagueRef[]>;
  private opening?: Opening;
  /** The league opened last on this device, maybe by another user. */
  private readonly lastId = signal(readLastId());
  /**
   * The league the menu leads to: the open one, else the one opened last, else the first
   * of the user's. Null = the user has no league, or they are not loaded yet.
   */
  readonly currentId = computed(() => {
    const open = this.id();
    if (open) return open;
    const mine = this.myLeagues();
    return (mine?.find((l) => l.id === this.lastId()) ?? mine?.[0])?.id ?? null;
  });
  /** League admin of the open league, or the platform admin. */
  readonly isAdmin = computed(() => {
    const uid = this.auth.user()?.uid;
    const league = this.league();
    return !!league && (this.auth.isAdmin() || (!!uid && league.adminUids.includes(uid)));
  });

  constructor() {
    // Another user (or logged out): their leagues are different. Not when the first user
    // becomes known: a league may already be opening for them.
    let last: string | undefined;
    effect(() => {
      const uid = this.auth.user()?.uid;
      const changed = last !== undefined && last !== uid;
      last = uid;
      if (!changed) return;
      untracked(() => {
        this.close();
        this.myLeagues.set(null);
        this.myLeaguesError.set(false);
        this.loadingMine = undefined;
      });
    });
  }

  /** A router link inside the open league, e.g. `link('teams', id)`. */
  link(...parts: string[]): string[] {
    return ['/l', this.id() ?? '', ...parts];
  }

  /** Opens a league: 1 read for the league and 1 for its season. Null = no access. */
  open(id: string): Promise<League | null> {
    if (this.opening?.id === id) return this.opening.done;
    const current = this.league();
    if (current?.id === id) {
      this.opening = undefined; // Don't let another league that is still loading take over.
      return Promise.resolve(current);
    }
    const opening: Opening = { id, done: this.load(id, () => this.opening === opening) };
    this.opening = opening;
    const clear = () => {
      if (this.opening === opening) this.opening = undefined;
    };
    opening.done.then(clear, clear);
    return opening.done;
  }

  /**
   * Opens the user's current league if none is open, e.g. after a refresh on a page outside
   * the league, so the menu and the player list know it.
   */
  async restore(uid: string): Promise<void> {
    if (this.id() || this.opening) return;
    try {
      await this.ensureMyLeagues(uid);
      const id = this.currentId();
      if (id && !this.id() && !this.opening) await this.open(id);
    } catch (err) {
      console.error('Could not open the last league', err);
    }
  }

  /** Leaves the open league (e.g. on pages outside `l/:leagueId`). Caches stay per id. */
  close(): void {
    this.opening = undefined; // It may have read the league before a change.
    this.setLeague(null);
  }

  /** Reloads the open league (after someone else may have changed it). */
  async refresh(): Promise<void> {
    const id = this.id();
    if (!id) return;
    this.league.set(await this.read(id));
  }

  /** Loads "my leagues" once per user (the header and the start page share it). */
  async ensureMyLeagues(uid: string): Promise<void> {
    if (this.myLeagues()) return;
    if (!this.loadingMine) {
      this.myLeaguesError.set(false);
      this.loadingMine = this.loadMyLeagues(uid);
      this.loadingMine.catch((err) => {
        console.error('Could not load the leagues', err);
        this.myLeaguesError.set(true);
        this.loadingMine = undefined;
      });
    }
    await this.loadingMine.catch(() => undefined);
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
    const league = this.requireLeague();
    const settings = { ...league.settings, ...patch };
    const { db, sdk } = await this.firestore.load();
    await sdk.updateDoc(sdk.doc(db, 'leagues', league.id), { settings });
    this.league.set({ ...league, settings });
  }

  /**
   * Creates a league with the user as owner and admin, in one batch: the league, its join
   * code in `leagueCodes` and the league in `users/{uid}.leagueIds`. A code that is taken
   * fails the batch (codes are create-only), so it retries with another code.
   */
  async create(name: string, uid: string): Promise<string> {
    const { db, sdk } = await this.firestore.load();
    const season = await this.currentSeason();
    const ref = sdk.doc(sdk.collection(db, 'leagues'));
    for (let attempt = 0; ; attempt++) {
      const joinCode = randomJoinCode();
      const batch = sdk.writeBatch(db);
      batch.set(ref, {
        name,
        season,
        ownerUid: uid,
        adminUids: [uid],
        joinCode,
        teamCount: 0,
        createdAt: sdk.serverTimestamp(),
        settings: DEFAULT_SETTINGS,
      });
      batch.set(sdk.doc(db, 'leagueCodes', joinCode), { leagueId: ref.id, name });
      batch.set(sdk.doc(db, 'users', uid), { leagueIds: sdk.arrayUnion(ref.id) }, { merge: true });
      try {
        await batch.commit();
        break;
      } catch (err) {
        const taken = await this.lookupCode(joinCode).catch(() => null);
        if (!taken || attempt >= 2) throw err;
      }
    }
    this.addMine({ id: ref.id, name });
    return ref.id;
  }

  /** League admin: renames the league and its join code entry in one batch. */
  async rename(name: string): Promise<void> {
    const league = this.requireLeague();
    const { db, sdk } = await this.firestore.load();
    const batch = sdk.writeBatch(db);
    batch.update(sdk.doc(db, 'leagues', league.id), { name });
    batch.update(sdk.doc(db, 'leagueCodes', league.joinCode), { name });
    await batch.commit();
    this.league.set({ ...league, name });
    this.myLeagues.update(
      (list) => list?.map((l) => (l.id === league.id ? { ...l, name } : l)) ?? null,
    );
  }

  /** League admin: a new join code; the old one stops working (e.g. after it leaked). */
  async newJoinCode(): Promise<void> {
    const league = this.requireLeague();
    const { db, sdk } = await this.firestore.load();
    for (let attempt = 0; ; attempt++) {
      const joinCode = randomJoinCode();
      const batch = sdk.writeBatch(db);
      batch.set(sdk.doc(db, 'leagueCodes', joinCode), { leagueId: league.id, name: league.name });
      batch.update(sdk.doc(db, 'leagues', league.id), { joinCode });
      batch.delete(sdk.doc(db, 'leagueCodes', league.joinCode));
      try {
        await batch.commit();
        this.league.set({ ...league, joinCode });
        return;
      } catch (err) {
        const taken = await this.lookupCode(joinCode).catch(() => null);
        if (!taken || attempt >= 2) throw err;
      }
    }
  }

  /** Adds a league to "my leagues" after joining. */
  addMine(ref: LeagueRef): void {
    this.myLeagues.update((list) =>
      list && !list.some((l) => l.id === ref.id)
        ? [...list, ref].sort((a, b) => a.name.localeCompare(b.name, 'sv'))
        : list,
    );
  }

  /** Updates the open league after a write elsewhere (e.g. a new team). */
  patch(patch: Partial<League>): void {
    this.league.update((l) => (l ? { ...l, ...patch } : l));
  }

  private requireLeague(): League {
    const league = this.league();
    if (!league) throw new Error('No league open');
    return league;
  }

  /**
   * The season a new league plays: the latest in `seasons` (set by the platform admin),
   * but never before this year. `seasons` is public, a few docs.
   */
  private async currentSeason(): Promise<number> {
    const { db, sdk } = await this.firestore.load();
    const snap = await sdk.getDocs(sdk.collection(db, 'seasons'));
    const years = snap.docs.map((d) => Number(d.id)).filter((y) => Number.isInteger(y));
    return Math.max(new Date().getFullYear(), ...years);
  }

  /** `wanted` turns false if another league was opened while this one was loading. */
  private async load(id: string, wanted: () => boolean): Promise<League | null> {
    const league = await this.read(id);
    const openingDay = league ? await this.readOpeningDay(league.season) : null;
    if (wanted()) {
      this.setLeague(league);
      this.openingDay.set(openingDay);
      if (league) this.remember(id);
    }
    return league;
  }

  private setLeague(league: League | null): void {
    this.league.set(league);
    this.session.update((n) => n + 1);
  }

  private remember(id: string): void {
    this.lastId.set(id);
    try {
      localStorage.setItem(LAST_LEAGUE_KEY, id);
    } catch {
      // Storage can be blocked: the league is then only remembered until a reload.
    }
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

  private async readOpeningDay(season: number): Promise<number | null> {
    const { db, sdk } = await this.firestore.load();
    const snap = await sdk.getDoc(sdk.doc(db, 'seasons', String(season)));
    const day = snap.get('openingDay') as Timestamp | undefined;
    return day ? day.toMillis() : null;
  }
}

export function toLeague(id: string, data: Record<string, unknown>): League {
  const s = (data['settings'] ?? {}) as Record<string, unknown>;
  return {
    id,
    name: String(data['name'] ?? ''),
    season: Number(data['season'] ?? new Date().getFullYear()),
    ownerUid: String(data['ownerUid'] ?? ''),
    adminUids: (data['adminUids'] as string[] | undefined) ?? [],
    joinCode: String(data['joinCode'] ?? ''),
    teamCount: Number(data['teamCount'] ?? 0),
    archived: data['archived'] === true,
    settings: {
      rosterLock: parseRosterLock(s['rosterLock']),
      transferPhase: parseTransferPhase(s['transferPhase']),
      transferRound: parseTransferRound(s['transferRound']),
      maxTeams: Math.min(typeof s['maxTeams'] === 'number' ? s['maxTeams'] : 12, MAX_TEAMS),
    },
  };
}
