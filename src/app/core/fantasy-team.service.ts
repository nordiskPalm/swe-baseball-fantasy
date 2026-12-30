import { Injectable, computed, inject, linkedSignal } from '@angular/core';
import type { Timestamp } from 'firebase/firestore';
import { FantasyTeam, RosterEntry, TeamInfo } from '../models/fantasy-team';
import { LeagueSettings } from '../models/league';
import { StringKey } from '../i18n/strings';
import { FirestoreLoader } from './firebase';
import { normalizeTeamInfo, validateTeamInfo } from './fantasy-team';
import { LeagueService } from './league.service';
import { TeamWithId } from './roster';
import { rostersOpen } from './season';
import { TeamLogo } from './team-logo';

/** League admin settings; only the given ones are written (see `LeagueService`). */
export type SeasonSettings = Partial<
  Pick<LeagueSettings, 'rosterLock' | 'transferPhase' | 'transferRound'>
>;

/** A save failed for a reason the user can act on. */
export class TeamSaveError extends Error {
  constructor(readonly key: StringKey) {
    super(key);
  }
}

/**
 * Fantasy teams of the open league, at `leagues/{id}/teams/{uid}`. Short names are
 * reserved in `leagues/{id}/teamCodes/{CODE}` in the same batch, so they stay unique per
 * league, and logos the same way in `teamLogos/{logoId}`. The caches belong to one league
 * and are cleared when another league opens.
 */
@Injectable({ providedIn: 'root' })
export class FantasyTeamService {
  private readonly firestore = inject(FirestoreLoader);
  private readonly leagues = inject(LeagueService);
  private loadedFor?: string;
  private loadingMine?: { key: string; done: Promise<void> };
  private loadingAll?: { session: number; done: Promise<TeamWithId[]> };

  /** The user's team in the open league; undefined = not loaded, null = none. */
  readonly myTeam = linkedSignal<number, FantasyTeam | null | undefined>({
    source: this.leagues.session,
    computation: () => undefined,
  });
  /** Every team of the open league, from the last `loadAll()`; null = not loaded yet. */
  readonly allTeams = linkedSignal<number, TeamWithId[] | null>({
    source: this.leagues.session,
    computation: () => null,
  });

  /** From `seasons/{league.season}`; null = not set. */
  readonly openingDay = this.leagues.openingDay;
  /** Archived leagues are read-only. */
  readonly archived = computed(() => !!this.leagues.league()?.archived);
  /** Team details can be changed until opening day. */
  readonly editable = computed(() => {
    if (this.archived()) return false;
    const day = this.openingDay();
    return day === null || Date.now() < day;
  });
  readonly rosterLock = computed(() => this.leagues.league()?.settings.rosterLock ?? 'auto');
  /** Closed in an archived league, like `lTransferPhase()` in the rules. */
  readonly transferPhase = computed(() =>
    this.archived() ? 'closed' : (this.leagues.league()?.settings.transferPhase ?? 'closed'),
  );
  readonly transferRound = computed(() => this.leagues.league()?.settings.transferRound ?? null);
  /** True once the league is loaded, so settings are not saved from defaults. */
  readonly seasonLoaded = computed(() => !!this.leagues.league());
  /** Draft picks and roles can be changed (see `rostersOpen`). */
  readonly rostersEditable = computed(
    () => !this.archived() && rostersOpen(this.rosterLock(), this.openingDay()),
  );

  /** Loads the user's team in the open league (1 read), once per user and league. */
  loadMine(uid: string, force = false): Promise<void> {
    const leagueId = this.leagueId();
    const key = `${leagueId}/${uid}`;
    // The menu and the page often ask at the same time.
    if (this.loadingMine?.key === key) return this.loadingMine.done;
    if (!force && this.loadedFor === key && this.myTeam() !== undefined) return Promise.resolve();
    const loading = { key, done: this.readMine(leagueId, uid, key) };
    this.loadingMine = loading;
    const clear = () => {
      if (this.loadingMine === loading) this.loadingMine = undefined;
    };
    loading.done.then(clear, clear);
    return loading.done;
  }

  private async readMine(leagueId: string, uid: string, key: string): Promise<void> {
    // The same team stays on the page while it is read again, so Back finds its place.
    if (this.loadedFor !== key) this.myTeam.set(undefined);
    this.loadedFor = undefined;
    const { db, sdk } = await this.firestore.load();
    const team = await sdk.getDoc(sdk.doc(db, 'leagues', leagueId, 'teams', uid));
    if (leagueId !== this.leagues.id()) return; // Another league opened meanwhile.
    this.myTeam.set(team.exists() ? fromDoc(team.data()) : null);
    this.loadedFor = key;
  }

  /** True if the user already has a team in the league (they can read their own team). */
  async hasTeam(leagueId: string, uid: string): Promise<boolean> {
    const { db, sdk } = await this.firestore.load();
    return (await sdk.getDoc(sdk.doc(db, 'leagues', leagueId, 'teams', uid))).exists();
  }

  /** True if another user already holds this short name in the league. */
  async isCodeTaken(code: string, uid: string, leagueId = this.leagueId()): Promise<boolean> {
    const { db, sdk } = await this.firestore.load();
    const snap = await sdk.getDoc(sdk.doc(db, 'leagues', leagueId, 'teamCodes', code));
    return snap.exists() && snap.get('uid') !== uid;
  }

  /** The logos other teams in the league have (1 read per logo). Works before joining. */
  async loadTakenLogos(leagueId: string, uid: string): Promise<Set<string>> {
    const { db, sdk } = await this.firestore.load();
    const snap = await sdk.getDocs(sdk.collection(db, 'leagues', leagueId, 'teamLogos'));
    return new Set(snap.docs.filter((d) => d.get('uid') !== uid).map((d) => d.id));
  }

  /** True if another user's team has this logo in the league. */
  private async isLogoTaken(id: string, uid: string, leagueId: string): Promise<boolean> {
    const { db, sdk } = await this.firestore.load();
    const snap = await sdk.getDoc(sdk.doc(db, 'leagues', leagueId, 'teamLogos', id));
    return snap.exists() && snap.get('uid') !== uid;
  }

  /**
   * Joins a league with its code by creating the user's team, in one batch: the short
   * name, the logo, the team, `teamCount + 1` (as an increment, since non-members can't read
   * the league) and the league in `users/{uid}.leagueIds`.
   */
  async join(leagueId: string, joinCode: string, uid: string, input: TeamInfo): Promise<void> {
    const info = this.check(input);
    await this.write(
      uid,
      info,
      leagueId,
      async ({ db, sdk }) => {
        const batch = sdk.writeBatch(db);
        batch.set(sdk.doc(db, 'leagues', leagueId, 'teamCodes', info.shortName), { uid });
        batch.set(sdk.doc(db, 'leagues', leagueId, 'teamLogos', info.logo.id), { uid });
        batch.set(sdk.doc(db, 'leagues', leagueId, 'teams', uid), {
          ownerUid: uid,
          ...info,
          createdAt: sdk.serverTimestamp(),
          rosterV1: null,
          rosterV2: null,
          transfersUsed: 0,
          seasonPoints: 0,
          joinCode,
        });
        batch.update(sdk.doc(db, 'leagues', leagueId), { teamCount: sdk.increment(1) });
        batch.set(
          sdk.doc(db, 'users', uid),
          { leagueIds: sdk.arrayUnion(leagueId) },
          { merge: true },
        );
        await batch.commit();
      },
      'join.error.failed',
    );
    if (leagueId === this.leagues.id()) {
      this.myTeam.set({
        ownerUid: uid,
        ...info,
        createdAt: Date.now(),
        rosterV1: null,
        rosterV2: null,
        transfersUsed: 0,
        seasonPoints: 0,
      });
      this.allTeams.set(null); // A new team: reload the list next time.
    }
  }

  async update(uid: string, input: TeamInfo): Promise<void> {
    const current = this.myTeam();
    if (!current) throw new TeamSaveError('team.error.generic');
    if (!this.editable()) throw new TeamSaveError('team.error.locked');
    const info = this.check(input);
    const leagueId = this.leagueId();
    await this.write(uid, info, leagueId, async ({ db, sdk }) => {
      const batch = sdk.writeBatch(db);
      if (info.shortName !== current.shortName) {
        batch.set(sdk.doc(db, 'leagues', leagueId, 'teamCodes', info.shortName), { uid });
        batch.delete(sdk.doc(db, 'leagues', leagueId, 'teamCodes', current.shortName));
      }
      if (info.logo.id !== current.logo?.id) {
        batch.set(sdk.doc(db, 'leagues', leagueId, 'teamLogos', info.logo.id), { uid });
        if (current.logo) {
          batch.delete(sdk.doc(db, 'leagues', leagueId, 'teamLogos', current.logo.id));
        }
      }
      batch.update(sdk.doc(db, 'leagues', leagueId, 'teams', uid), { ...info });
      await batch.commit();
    });
    this.myTeam.set({ ...current, ...info });
    this.allTeams.set(null); // Name, code or logo changed: reload the list next time.
  }

  /**
   * Every team in the open league (one read per team). The draft board checks unique
   * ownership against this list. The draft board and transfer page share one load.
   */
  loadAll(): Promise<TeamWithId[]> {
    const session = this.leagues.session();
    if (this.loadingAll?.session === session) return this.loadingAll.done;
    const loading = { session, done: this.readAll() };
    this.loadingAll = loading;
    const clear = () => {
      if (this.loadingAll === loading) this.loadingAll = undefined;
    };
    loading.done.then(clear, clear);
    return loading.done;
  }

  private async readAll(): Promise<TeamWithId[]> {
    const leagueId = this.leagueId();
    const { db, sdk } = await this.firestore.load();
    const teams = await sdk.getDocs(sdk.collection(db, 'leagues', leagueId, 'teams'));
    const all = teams.docs
      .map((d) => ({ ...fromDoc(d.data()), id: d.id }))
      .sort((a, b) => a.name.localeCompare(b.name, 'sv'));
    if (leagueId === this.leagues.id()) this.allTeams.set(all);
    return all;
  }

  /** One team: from the cached list if loaded, else 1 read. null = no such team. */
  async loadTeam(id: string): Promise<TeamWithId | null> {
    const cached = this.allTeams()?.find((t) => t.id === id);
    if (cached) return cached;
    const { db, sdk } = await this.firestore.load();
    const snap = await sdk.getDoc(sdk.doc(db, 'leagues', this.leagueId(), 'teams', id));
    return snap.exists() ? { ...fromDoc(snap.data()), id } : null;
  }

  /**
   * League admin: writes the draft picks of several teams in one batch, so either all or
   * none are saved. The caller validates the rosters first. After opening day the rules
   * allow only roles for teams whose owner never set them.
   */
  async setRosters(rosters: Map<string, RosterEntry[]>): Promise<void> {
    const leagueId = this.leagueId();
    const { db, sdk } = await this.firestore.load();
    const batch = sdk.writeBatch(db);
    for (const [teamId, rosterV1] of rosters) {
      batch.update(sdk.doc(db, 'leagues', leagueId, 'teams', teamId), { rosterV1 });
    }
    try {
      await batch.commit();
    } catch (err) {
      console.error('Saving the rosters failed', err);
      throw new TeamSaveError('admin.draft.error.saveFailed');
    }
    this.allTeams.update(
      (teams) =>
        teams?.map((t) => (rosters.has(t.id) ? { ...t, rosterV1: rosters.get(t.id)! } : t)) ?? null,
    );
  }

  /** League admin: roster lock, transfer phase and round, in the league's settings. */
  setSeasonSettings(settings: SeasonSettings): Promise<void> {
    return this.leagues.updateSettings(settings);
  }

  /** The owner sets the roles of their drafted players (same players, 2 P + 4 B). */
  async setRoles(uid: string, rosterV1: RosterEntry[]): Promise<void> {
    const current = this.myTeam();
    if (!current?.rosterV1) throw new TeamSaveError('team.error.generic');
    if (!this.rostersEditable()) throw new TeamSaveError('team.roster.locked');
    const { db, sdk } = await this.firestore.load();
    try {
      await sdk.updateDoc(sdk.doc(db, 'leagues', this.leagueId(), 'teams', uid), { rosterV1 });
    } catch (err) {
      console.error('Saving the roles failed', err);
      throw new TeamSaveError(
        (err as { code?: string }).code === 'permission-denied'
          ? 'team.roster.locked'
          : 'team.error.generic',
      );
    }
    this.myTeam.set({ ...current, rosterV1 });
    this.allTeams.update(
      (teams) => teams?.map((t) => (t.id === uid ? { ...t, rosterV1 } : t)) ?? null,
    );
  }

  /** Updates one team in the caches after a write elsewhere (e.g. transfers). */
  patchTeam(id: string, patch: Partial<FantasyTeam>): void {
    const mine = this.myTeam();
    if (mine && mine.ownerUid === id) this.myTeam.set({ ...mine, ...patch });
    this.allTeams.update((all) => all?.map((t) => (t.id === id ? { ...t, ...patch } : t)) ?? null);
  }

  /** The open league's id; the league routes guarantee one. */
  private leagueId(): string {
    const id = this.leagues.id();
    if (!id) throw new TeamSaveError('team.error.generic');
    return id;
  }

  private check(input: TeamInfo): CompleteTeamInfo {
    const info = normalizeTeamInfo(input);
    const [first] = validateTeamInfo(info);
    if (first) throw new TeamSaveError(first);
    return info as CompleteTeamInfo;
  }

  /** Runs a write; checks the code and the logo first so a taken one gets a clear message. */
  private async write(
    uid: string,
    info: CompleteTeamInfo,
    leagueId: string,
    work: (fs: Awaited<ReturnType<FirestoreLoader['load']>>) => Promise<void>,
    deniedKey: StringKey = 'team.error.locked',
  ): Promise<void> {
    const taken = await this.takenError(info, uid, leagueId);
    if (taken) throw new TeamSaveError(taken);
    const fs = await this.firestore.load();
    try {
      await work(fs);
    } catch (err) {
      // Someone may have taken the code or the logo between the check and the write.
      const since = await this.takenError(info, uid, leagueId).catch(() => null);
      if (since) throw new TeamSaveError(since);
      console.error('Saving the team failed', err);
      throw new TeamSaveError(
        (err as { code?: string }).code === 'permission-denied' ? deniedKey : 'team.error.generic',
      );
    }
  }

  /** What another team already has: the short name or the logo; null = both are free. */
  private async takenError(
    info: CompleteTeamInfo,
    uid: string,
    leagueId: string,
  ): Promise<StringKey | null> {
    const [code, logo] = await Promise.all([
      this.isCodeTaken(info.shortName, uid, leagueId),
      this.isLogoTaken(info.logo.id, uid, leagueId),
    ]);
    if (code) return 'team.error.codeTaken';
    return logo ? 'team.error.logoTaken' : null;
  }
}

/** Checked: it has a logo. */
type CompleteTeamInfo = TeamInfo & { logo: TeamLogo };

export function fromDoc(data: Record<string, unknown>): FantasyTeam {
  const createdAt = data['createdAt'] as Timestamp | null | undefined;
  return {
    ...(data as unknown as FantasyTeam),
    createdAt: createdAt ? createdAt.toMillis() : null,
  };
}
