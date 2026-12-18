import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { FantasyTeamService, TeamSaveError } from '../../../core/fantasy-team.service';
import { PlayerPoolService } from '../../../core/player-pool.service';
import { TransferService } from '../../../core/transfer.service';
import { TeamWithId } from '../../../core/roster';
import { StringKey, TranslatePipe, t } from '../../../i18n/strings';
import { Message } from '../../../shared/message/message';

interface OrderRow {
  team: TeamWithId;
  position: number;
  state: 'choosing' | 'waiting' | 'done';
}

/**
 * Transfer window control panel. The admin starts the pre-window (teams reserve 1 free
 * agent each, in reverse standings order), opens the window for owners' transfers,
 * closes it, skips a team that does not choose, and removes reservations nobody picked
 * up. The turn order updates live.
 */
@Component({
  selector: 'app-transfers',
  imports: [TranslatePipe, Message],
  templateUrl: './transfers.html',
  styleUrl: './transfers.scss',
})
export class Transfers {
  private readonly teamService = inject(FantasyTeamService);
  private readonly poolService = inject(PlayerPoolService);
  private readonly transfers = inject(TransferService);

  protected readonly phase = this.teamService.transferPhase;
  protected readonly reservations = this.transfers.reservations;
  protected readonly busy = signal(false);
  protected readonly loadError = signal(false);
  protected readonly message = signal<{ key: StringKey; error: boolean } | null>(null);

  protected readonly teams = this.teamService.allTeams;
  protected readonly players = computed(
    () => new Map((this.poolService.pool()?.players ?? []).map((p) => [p.id, p])),
  );

  /** The pre-window order with each team's state; empty before it starts. */
  protected readonly order = computed<OrderRow[]>(() => {
    const r = this.reservations();
    const byId = new Map((this.teams() ?? []).map((t) => [t.id, t]));
    return (r?.order ?? []).flatMap((id, position) => {
      const team = byId.get(id);
      if (!team) return [];
      const state = position < r!.turn ? 'done' : position === r!.turn ? 'choosing' : 'waiting';
      return [{ team, position, state }];
    });
  });
  protected readonly choosing = computed(() => this.order().find((r) => r.state === 'choosing'));

  constructor() {
    void this.load();
    let unsubscribe: (() => void) | undefined;
    void this.transfers
      .watchReservations((err) => {
        console.error('Could not follow the reservations', err);
        this.loadError.set(true);
      })
      .then((u) => (unsubscribe = u));
    inject(DestroyRef).onDestroy(() => unsubscribe?.());
  }

  protected async load(): Promise<void> {
    this.loadError.set(false);
    try {
      await Promise.all([this.teams() ?? this.teamService.loadAll(), this.poolService.load()]);
    } catch (err) {
      console.error('Could not load the transfer window', err);
      this.loadError.set(true);
    }
  }

  protected startReservations(): Promise<void> {
    return this.run('admin.transfers.confirmStart', () =>
      this.transfers.startReservations(this.teams() ?? []),
    );
  }

  protected openWindow(): Promise<void> {
    return this.run('admin.transfers.confirmOpen', () =>
      this.transfers.openWindow(this.teams() ?? []),
    );
  }

  protected closeWindow(): Promise<void> {
    return this.run('admin.transfers.confirmClose', () => this.transfers.closeWindow());
  }

  protected skip(): Promise<void> {
    return this.run(null, () => this.transfers.skipTurn());
  }

  protected remove(team: TeamWithId): Promise<void> {
    const playerId = team.reservation;
    if (!playerId) return Promise.resolve();
    return this.run('admin.transfers.confirmRemove', () =>
      this.transfers.removeReservation(team.id, playerId),
    );
  }

  protected playerName(id: string): string {
    return this.players().get(id)?.name ?? id;
  }

  private async run(confirmKey: StringKey | null, work: () => Promise<void>): Promise<void> {
    if (confirmKey && !confirm(t(confirmKey))) return;
    this.busy.set(true);
    this.message.set(null);
    try {
      await work();
      this.message.set({ key: 'admin.season.saved', error: false });
    } catch (err) {
      this.message.set({
        key: err instanceof TeamSaveError ? err.key : 'admin.transfers.error.failed',
        error: true,
      });
    } finally {
      this.busy.set(false);
    }
  }
}
