import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import type { Unsubscribe } from 'firebase/firestore';
import { RosterEntry } from '../models/fantasy-team';
import { Reservations } from '../models/season';
import { FirestoreLoader } from './firebase';
import { FantasyTeamService, TeamSaveError } from './fantasy-team.service';
import { LeagueService } from './league.service';
import {
  Ownership,
  TeamWithId,
  countTransfers,
  currentRoster,
  ownershipSync,
  reservationOrder,
  transferSteps,
} from './roster';

/** Firestore allows at most 500 writes per batch. */
const BATCH_LIMIT = 450;

/**
 * The transfer window of the open league: a pre-window where teams reserve 1 free agent
 * each in turn, then owners make their own transfers. `leagues/{id}/ownership/{playerId}`
 * makes every player belong to at most one team in the league, enforced by the rules.
 */
@Injectable({ providedIn: 'root' })
export class TransferService {
  private readonly firestore = inject(FirestoreLoader);
  private readonly teams = inject(FantasyTeamService);
  private readonly leagues = inject(LeagueService);

  /** `config/reservations`, kept live while watched; null = not started. */
  readonly reservations = signal<Reservations | null>(null);
  /** Player id → owner or reservation, from the last `loadOwnership()`. */
  readonly ownership = signal<Map<string, Ownership> | null>(null);

  constructor() {
    // Another league: its ownership and turn order are different.
    effect(() => {
      this.leagues.id();
      untracked(() => {
        this.reservations.set(null);
        this.ownership.set(null);
      });
    });
  }

  /** Live turn updates (1 read per change). Returns the unsubscribe function. */
  async watchReservations(onError: (err: unknown) => void): Promise<Unsubscribe> {
    const { db, sdk } = await this.firestore.load();
    return sdk.onSnapshot(
      sdk.doc(db, 'leagues', this.leagueId(), 'meta', 'reservations'),
      (snap) => this.reservations.set(snap.exists() ? (snap.data() as Reservations) : null),
      onError,
    );
  }

  /** Every `ownership` doc: about 1 read per player on a roster. */
  async loadOwnership(): Promise<Map<string, Ownership>> {
    const { db, sdk } = await this.firestore.load();
    const snap = await sdk.getDocs(sdk.collection(db, 'leagues', this.leagueId(), 'ownership'));
    const map = new Map(snap.docs.map((d) => [d.id, d.data() as Ownership]));
    this.ownership.set(map);
    return map;
  }

  /** Pre-window, on my turn: reserve a free agent and pass the turn on, in one batch. */
  async reserve(uid: string, playerId: string): Promise<void> {
    const turn = this.reservations()?.turn ?? 0;
    const { db, sdk } = await this.firestore.load();
    const batch = sdk.writeBatch(db);
    batch.set(sdk.doc(db, 'leagues', this.leagueId(), 'ownership', playerId), {
      uid,
      reserved: true,
    });
    batch.update(sdk.doc(db, 'leagues', this.leagueId(), 'teams', uid), { reservation: playerId });
    batch.update(sdk.doc(db, 'leagues', this.leagueId(), 'meta', 'reservations'), {
      turn: turn + 1,
    });
    await this.commit(batch, 'transfers.error.reserveFailed');
    this.teams.patchTeam(uid, { reservation: playerId });
    this.ownership.update((m) => new Map(m ?? []).set(playerId, { uid, reserved: true }));
  }

  /** Pre-window: pass the turn on without reserving (the team itself or the admin). */
  async skipTurn(): Promise<void> {
    const turn = this.reservations()?.turn ?? 0;
    const { db, sdk } = await this.firestore.load();
    try {
      await sdk.updateDoc(sdk.doc(db, 'leagues', this.leagueId(), 'meta', 'reservations'), {
        turn: turn + 1,
      });
    } catch (err) {
      console.error('Skipping the turn failed', err);
      throw new TeamSaveError('transfers.error.saveFailed');
    }
  }

  /**
   * Window open: saves the owner's new roster one swap per batch (see `transferSteps`),
   * each with its ownership changes. A reserved player is claimed, not created.
   */
  async saveTransfers(team: TeamWithId, next: RosterEntry[]): Promise<void> {
    const saved = currentRoster(team);
    if (!saved) throw new TeamSaveError('transfers.error.saveFailed');
    const { db, sdk } = await this.firestore.load();
    let reservation = team.reservation ?? null;
    for (const step of transferSteps(saved, next)) {
      const batch = sdk.writeBatch(db);
      const claim = step.add !== null && step.add === reservation;
      if (step.add) {
        const ref = sdk.doc(db, 'leagues', this.leagueId(), 'ownership', step.add);
        if (claim) batch.update(ref, { reserved: false });
        else batch.set(ref, { uid: team.id, reserved: false });
      }
      if (step.drop) batch.delete(sdk.doc(db, 'leagues', this.leagueId(), 'ownership', step.drop));
      const update = {
        rosterV2: step.roster,
        transfersUsed: countTransfers(team.rosterV1, step.roster),
        ...(claim ? { reservation: null } : {}),
      };
      batch.update(sdk.doc(db, 'leagues', this.leagueId(), 'teams', team.id), update);
      await this.commit(batch, 'transfers.error.taken');
      if (claim) reservation = null;
      this.teams.patchTeam(team.id, update);
      this.ownership.update((m) => {
        const map = new Map(m ?? []);
        if (step.add) map.set(step.add, { uid: team.id, reserved: false });
        if (step.drop) map.delete(step.drop);
        return map;
      });
    }
  }

  /** Admin: sync ownership, set the turn order (reverse standings) and open the pre-window. */
  async startReservations(teams: TeamWithId[]): Promise<void> {
    await this.syncOwnership(teams);
    const { db, sdk } = await this.firestore.load();
    const batch = sdk.writeBatch(db);
    batch.set(sdk.doc(db, 'leagues', this.leagueId(), 'meta', 'reservations'), {
      order: reservationOrder(teams),
      turn: 0,
    });
    const league = this.leagues.league()!;
    const settings = { ...league.settings, transferPhase: 'reservations' as const };
    batch.update(sdk.doc(db, 'leagues', league.id), { settings });
    await this.commit(batch, 'admin.transfers.error.failed');
    this.leagues.patch({ settings });
  }

  /** Admin: sync ownership again (reservations stay) and let owners transfer. */
  async openWindow(teams: TeamWithId[]): Promise<void> {
    await this.syncOwnership(teams);
    await this.setPhase('open');
  }

  /** Admin: close the window. Rosters after transfers are final; reservations stay. */
  closeWindow(): Promise<void> {
    return this.setPhase('closed');
  }

  /** Admin: remove a reservation that was not picked up; the player is a free agent. */
  async removeReservation(teamId: string, playerId: string): Promise<void> {
    const { db, sdk } = await this.firestore.load();
    const batch = sdk.writeBatch(db);
    batch.delete(sdk.doc(db, 'leagues', this.leagueId(), 'ownership', playerId));
    batch.update(sdk.doc(db, 'leagues', this.leagueId(), 'teams', teamId), { reservation: null });
    await this.commit(batch, 'admin.transfers.error.failed');
    this.teams.patchTeam(teamId, { reservation: null });
    this.ownership.update((m) => {
      const map = new Map(m ?? []);
      map.delete(playerId);
      return map;
    });
  }

  private async setPhase(transferPhase: 'open' | 'closed'): Promise<void> {
    try {
      await this.teams.setSeasonSettings({ transferPhase });
    } catch (err) {
      console.error('Setting the transfer phase failed', err);
      throw new TeamSaveError('admin.transfers.error.failed');
    }
  }

  /** Admin: make `ownership/` match every current roster (a few reads and writes). */
  private async syncOwnership(teams: TeamWithId[]): Promise<void> {
    const existing = await this.loadOwnership();
    const { set, remove } = ownershipSync(teams, existing);
    const { db, sdk } = await this.firestore.load();
    const writes = [
      ...set.map(
        ([id, o]) =>
          (b: ReturnType<typeof sdk.writeBatch>) =>
            b.set(sdk.doc(db, 'leagues', this.leagueId(), 'ownership', id), o),
      ),
      ...remove.map(
        (id) => (b: ReturnType<typeof sdk.writeBatch>) =>
          b.delete(sdk.doc(db, 'leagues', this.leagueId(), 'ownership', id)),
      ),
    ];
    for (let i = 0; i < writes.length; i += BATCH_LIMIT) {
      const batch = sdk.writeBatch(db);
      writes.slice(i, i + BATCH_LIMIT).forEach((write) => write(batch));
      await this.commit(batch, 'admin.transfers.error.failed');
    }
    const synced = new Map(existing);
    for (const [id, o] of set) synced.set(id, o);
    for (const id of remove) synced.delete(id);
    this.ownership.set(synced);
  }

  /** The open league's id; the league routes guarantee one. */
  private leagueId(): string {
    const id = this.leagues.id();
    if (!id) throw new TeamSaveError('transfers.error.saveFailed');
    return id;
  }

  private async commit(
    batch: { commit(): Promise<void> },
    key: ConstructorParameters<typeof TeamSaveError>[0],
  ): Promise<void> {
    try {
      await batch.commit();
    } catch (err) {
      console.error('Transfer write failed', err);
      throw new TeamSaveError(key);
    }
  }
}
