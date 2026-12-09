import { Injectable, computed, inject, signal } from '@angular/core';
import type { DocumentSnapshot, Timestamp } from 'firebase/firestore';
import { FantasyTeam, RosterEntry, TeamInfo } from '../models/fantasy-team';
import { StringKey } from '../i18n/strings';
import { FirestoreLoader } from './firebase';
import { normalizeTeamInfo, validateTeamInfo } from './fantasy-team';
import { TeamWithId, countTransfers } from './roster';
import { RosterLock, TransferWindow } from '../models/season';
import { parseRosterLock, parseTransferRound, parseTransferWindow, rostersOpen } from './season';

/** Admin settings in `config/season`; only the given ones are written. */
export interface SeasonSettings {
  rosterLock?: RosterLock;
  transferWindow?: TransferWindow;
  transferRound?: number | null;
}

/** A save failed for a reason the user can act on. */
export class TeamSaveError extends Error {
  constructor(readonly key: StringKey) {
    super(key);
  }
}

/**
 * The signed-in user's own fantasy team, stored at `fantasyTeams/{uid}`.
 * Short names are reserved in `teamCodes/{CODE}` in the same batch, so they stay unique.
 */
@Injectable({ providedIn: 'root' })
export class FantasyTeamService {
  private readonly firestore = inject(FirestoreLoader);
  private loadedFor?: string;
  private loadingAll?: Promise<TeamWithId[]>;

  /** undefined = not loaded yet, null = the user has no team. */
  readonly myTeam = signal<FantasyTeam | null | undefined>(undefined);
  /** From `config/season.openingDay`; null = not set. */
  readonly openingDay = signal<number | null>(null);
  /** Team details can be changed until opening day. */
  readonly editable = computed(() => {
    const day = this.openingDay();
    return day === null || Date.now() < day;
  });
  /** From `config/season.rosterLock`; missing = `auto`. */
  readonly rosterLock = signal<RosterLock>('auto');
  /** From `config/season.transferWindow`; missing = `closed`. */
  readonly transferWindow = signal<TransferWindow>('closed');
  /** From `config/season.transferRound`: `rosterV2` counts from this round; null = not set. */
  readonly transferRound = signal<number | null>(null);
  /** Every team, from the last `loadAll()`; null = not loaded yet. Saves reads on the team pages. */
  readonly allTeams = signal<TeamWithId[] | null>(null);
  /** True once `config/season` has been read, so settings are not saved from defaults. */
  readonly seasonLoaded = signal(false);
  /** Draft picks and roles can be changed (see `rostersOpen`). */
  readonly rostersEditable = computed(() => rostersOpen(this.rosterLock(), this.openingDay()));

  /** Loads the user's team and the opening day (2 reads), once per user. */
  async loadMine(uid: string, force = false): Promise<void> {
    if (!force && this.loadedFor === uid) return;
    this.loadedFor = undefined;
    this.myTeam.set(undefined);
    const { db, sdk } = await this.firestore.load();
    const [team, season] = await Promise.all([
      sdk.getDoc(sdk.doc(db, 'fantasyTeams', uid)),
      sdk.getDoc(sdk.doc(db, 'config', 'season')),
    ]);
    this.readSeason(season);
    this.myTeam.set(team.exists() ? fromDoc(team.data()) : null);
    this.loadedFor = uid;
  }

  /** True if another user already holds this short name. */
  async isCodeTaken(code: string, uid: string): Promise<boolean> {
    const { db, sdk } = await this.firestore.load();
    const snap = await sdk.getDoc(sdk.doc(db, 'teamCodes', code));
    return snap.exists() && snap.get('uid') !== uid;
  }

  async create(uid: string, input: TeamInfo): Promise<void> {
    const info = this.check(input);
    await this.write(uid, info.shortName, async ({ db, sdk }) => {
      const batch = sdk.writeBatch(db);
      batch.set(sdk.doc(db, 'teamCodes', info.shortName), { uid });
      batch.set(sdk.doc(db, 'fantasyTeams', uid), {
        ownerUid: uid,
        ...info,
        createdAt: sdk.serverTimestamp(),
        rosterV1: null,
        rosterV2: null,
        transfersUsed: 0,
        seasonPoints: 0,
      });
      await batch.commit();
    });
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

  async update(uid: string, input: TeamInfo): Promise<void> {
    const current = this.myTeam();
    if (!current) throw new TeamSaveError('team.error.generic');
    if (!this.editable()) throw new TeamSaveError('team.error.locked');
    const info = this.check(input);
    await this.write(uid, info.shortName, async ({ db, sdk }) => {
      const batch = sdk.writeBatch(db);
      if (info.shortName !== current.shortName) {
        batch.set(sdk.doc(db, 'teamCodes', info.shortName), { uid });
        batch.delete(sdk.doc(db, 'teamCodes', current.shortName));
      }
      batch.update(sdk.doc(db, 'fantasyTeams', uid), { ...info });
      await batch.commit();
    });
    this.myTeam.set({ ...current, ...info });
    this.allTeams.set(null); // Name or code changed: reload the list next time.
  }

  /**
   * Admin draft: reads every team (one read per team, a few docs) and the opening day.
   * Unique ownership is checked against this list, since rules cannot query other teams.
   */
  loadAll(): Promise<TeamWithId[]> {
    // The draft board and the transfer page load together: share one set of reads.
    this.loadingAll ??= this.readAll().finally(() => (this.loadingAll = undefined));
    return this.loadingAll;
  }

  private async readAll(): Promise<TeamWithId[]> {
    const { db, sdk } = await this.firestore.load();
    const [teams, season] = await Promise.all([
      sdk.getDocs(sdk.collection(db, 'fantasyTeams')),
      sdk.getDoc(sdk.doc(db, 'config', 'season')),
    ]);
    this.readSeason(season);
    const all = teams.docs
      .map((d) => ({ ...fromDoc(d.data()), id: d.id }))
      .sort((a, b) => a.name.localeCompare(b.name, 'sv'));
    this.allTeams.set(all);
    return all;
  }

  /** One team: from the cached list if loaded, else 1 read. null = no such team. */
  async loadTeam(id: string): Promise<TeamWithId | null> {
    const cached = this.allTeams()?.find((t) => t.id === id);
    if (cached) return cached;
    const { db, sdk } = await this.firestore.load();
    const snap = await sdk.getDoc(sdk.doc(db, 'fantasyTeams', id));
    return snap.exists() ? { ...fromDoc(snap.data()), id } : null;
  }

  /**
   * Admin only: writes the draft picks of several teams in one batch, so either all or
   * none are saved. The caller validates the rosters first. After opening day the rules
   * allow only roles for teams whose owner never set them.
   */
  async setRosters(rosters: Map<string, RosterEntry[]>): Promise<void> {
    const { db, sdk } = await this.firestore.load();
    const batch = sdk.writeBatch(db);
    for (const [teamId, rosterV1] of rosters) {
      batch.update(sdk.doc(db, 'fantasyTeams', teamId), { rosterV1 });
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

  /** Admin only: merges settings into `config/season` (roster lock, transfer window and round). */
  async setSeasonSettings(settings: SeasonSettings): Promise<void> {
    const { db, sdk } = await this.firestore.load();
    await sdk.setDoc(sdk.doc(db, 'config', 'season'), settings, { merge: true });
    if (settings.rosterLock !== undefined) this.rosterLock.set(settings.rosterLock);
    if (settings.transferWindow !== undefined) this.transferWindow.set(settings.transferWindow);
    if (settings.transferRound !== undefined) this.transferRound.set(settings.transferRound);
  }

  /**
   * Admin only: writes the transfer rosters (`rosterV2`, null = no transfers) of several
   * teams in one batch, with `transfersUsed`. The caller validates them first; the rules
   * allow it only while the transfer window is open.
   */
  async setTransfers(rosters: Map<string, RosterEntry[] | null>): Promise<void> {
    const teams = new Map((this.allTeams() ?? []).map((t) => [t.id, t]));
    const { db, sdk } = await this.firestore.load();
    const batch = sdk.writeBatch(db);
    const updates = new Map<string, { rosterV2: RosterEntry[] | null; transfersUsed: number }>();
    for (const [teamId, rosterV2] of rosters) {
      const update = {
        rosterV2,
        transfersUsed: countTransfers(teams.get(teamId)?.rosterV1 ?? null, rosterV2),
      };
      updates.set(teamId, update);
      batch.update(sdk.doc(db, 'fantasyTeams', teamId), update);
    }
    try {
      await batch.commit();
    } catch (err) {
      console.error('Saving the transfers failed', err);
      throw new TeamSaveError(
        (err as { code?: string }).code === 'permission-denied'
          ? 'admin.transfers.error.closed'
          : 'admin.transfers.error.saveFailed',
      );
    }
    this.allTeams.update(
      (all) => all?.map((t) => (updates.has(t.id) ? { ...t, ...updates.get(t.id)! } : t)) ?? null,
    );
  }

  /** The owner sets the roles of their drafted players (same players, 2 P + 4 B). */
  async setRoles(uid: string, rosterV1: RosterEntry[]): Promise<void> {
    const current = this.myTeam();
    if (!current?.rosterV1) throw new TeamSaveError('team.error.generic');
    if (!this.rostersEditable()) throw new TeamSaveError('team.roster.locked');
    const { db, sdk } = await this.firestore.load();
    try {
      await sdk.updateDoc(sdk.doc(db, 'fantasyTeams', uid), { rosterV1 });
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

  private readSeason(season: DocumentSnapshot): void {
    const openingDay = season.get('openingDay') as Timestamp | null | undefined;
    this.openingDay.set(openingDay ? openingDay.toMillis() : null);
    this.rosterLock.set(parseRosterLock(season.get('rosterLock')));
    this.transferWindow.set(parseTransferWindow(season.get('transferWindow')));
    this.transferRound.set(parseTransferRound(season.get('transferRound')));
    this.seasonLoaded.set(true);
  }

  private check(input: TeamInfo): TeamInfo {
    const info = normalizeTeamInfo(input);
    const [first] = validateTeamInfo(info);
    if (first) throw new TeamSaveError(first);
    return info;
  }

  /** Runs a write; checks the code first so a taken code gets a clear message. */
  private async write(
    uid: string,
    code: string,
    work: (fs: Awaited<ReturnType<FirestoreLoader['load']>>) => Promise<void>,
  ): Promise<void> {
    if (await this.isCodeTaken(code, uid)) throw new TeamSaveError('team.error.codeTaken');
    const fs = await this.firestore.load();
    try {
      await work(fs);
    } catch (err) {
      // Someone may have taken the code between the check and the write.
      if (await this.isCodeTaken(code, uid).catch(() => false)) {
        throw new TeamSaveError('team.error.codeTaken');
      }
      console.error('Saving the team failed', err);
      throw new TeamSaveError(
        (err as { code?: string }).code === 'permission-denied'
          ? 'team.error.locked'
          : 'team.error.generic',
      );
    }
  }
}

function fromDoc(data: Record<string, unknown>): FantasyTeam {
  const createdAt = data['createdAt'] as Timestamp | null | undefined;
  return {
    ...(data as unknown as FantasyTeam),
    createdAt: createdAt ? createdAt.toMillis() : null,
  };
}
