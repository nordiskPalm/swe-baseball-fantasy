import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { FantasyTeamService, TeamSaveError } from '../../../core/fantasy-team.service';
import { newInRow } from '../../../core/motion';
import { PlayerPoolService } from '../../../core/player-pool.service';
import { TransferService } from '../../../core/transfer.service';
import {
  TeamWithId,
  countTransfers,
  currentRoster,
  rolesComplete,
  sameRoster,
  setRole,
  swapPlayer,
  validateTransfers,
} from '../../../core/roster';
import { UnsavedChanges } from '../../../core/unsaved-changes';
import { RosterEntry } from '../../../models/fantasy-team';
import { FantasyRole } from '../../../models/player';
import { PlayerSum } from '../../../models/scores';
import { StringKey, TranslatePipe, t } from '../../../i18n/strings';
import { Message } from '../../../shared/message/message';
import { PlayerLink } from '../../../shared/player-link/player-link';
import { PickerOwner, PlayerPicker } from '../../../shared/player-picker/player-picker';
import { RoleSwitch } from '../../../shared/role-switch/role-switch';

/**
 * The owner's side of the transfer window, on My team. In the pre-window the team
 * reserves 1 free agent on its turn (the order updates live); when the window is open it
 * swaps players and changes roles. Reads every team, the ownership docs and the pool.
 */
@Component({
  selector: 'app-team-transfers',
  imports: [TranslatePipe, Message, PlayerLink, PlayerPicker, RoleSwitch],
  templateUrl: './transfers.html',
  styleUrls: ['../../../shared/player-rows.scss', './transfers.scss'],
})
export class TeamTransfers {
  private readonly teamService = inject(FantasyTeamService);
  private readonly poolService = inject(PlayerPoolService);
  private readonly transfers = inject(TransferService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  readonly uid = input.required<string>();
  /** What each player has given the team; undefined = no points yet. */
  readonly totals = input<Record<string, PlayerSum>>();
  protected readonly none: PlayerSum = { points: 0, games: 0 };

  protected readonly phase = this.teamService.transferPhase;
  protected readonly transferRound = this.teamService.transferRound;
  protected readonly reservations = this.transfers.reservations;
  protected readonly loadError = signal(false);
  protected readonly busy = signal(false);
  protected readonly message = signal<{ key: StringKey; error: boolean } | null>(null);
  /** Unsaved roster in the window; null = same as saved. */
  protected readonly draft = signal<RosterEntry[] | null>(null);
  /** The slot being replaced, or 'reserve' while choosing a reservation. */
  protected readonly picking = signal<number | 'reserve' | null>(null);

  protected readonly team = computed<TeamWithId | null>(() => {
    const mine = this.teamService.myTeam();
    return mine ? { ...mine, id: this.uid() } : null;
  });
  protected readonly teamsById = computed(
    () => new Map((this.teamService.allTeams() ?? []).map((t) => [t.id, t])),
  );
  protected readonly players = computed(
    () => new Map((this.poolService.pool()?.players ?? []).map((p) => [p.id, p])),
  );
  protected readonly ready = computed(
    () =>
      !!this.teamService.allTeams() && !!this.transfers.ownership() && !!this.poolService.pool(),
  );

  /** Draft roles complete: needed before any transfer. */
  protected readonly canTransfer = computed(() => rolesComplete(this.team()?.rosterV1 ?? null));
  protected readonly saved = computed(() => {
    const team = this.team();
    return team ? currentRoster(team) : null;
  });
  protected readonly roster = computed(() => this.draft() ?? this.saved() ?? []);
  protected readonly transferCount = computed(() =>
    countTransfers(this.team()?.rosterV1 ?? null, this.roster()),
  );
  protected readonly errors = computed(() => {
    const saved = this.saved();
    const draft = this.draft();
    const ownership = this.transfers.ownership();
    if (!saved || !draft || !ownership) return [];
    return validateTransfers(saved, draft, this.uid(), this.players(), ownership);
  });
  protected readonly reservation = computed(() => this.team()?.reservation ?? null);

  /** Pre-window: the turn order with team names. */
  protected readonly order = computed(() => {
    const r = this.reservations();
    return (r?.order ?? []).map((id, i) => ({
      id,
      shortName: this.teamsById().get(id)?.shortName ?? '?',
      state: i < r!.turn ? 'done' : i === r!.turn ? 'choosing' : 'waiting',
    }));
  });
  protected readonly myTurn = computed(() => {
    const r = this.reservations();
    return !!r && r.order[r.turn] === this.uid();
  });
  protected readonly myTurnPassed = computed(() => {
    const r = this.reservations();
    const index = r?.order.indexOf(this.uid()) ?? -1;
    return !!r && index >= 0 && index < r.turn;
  });

  /**
   * Players the picker leaves out: on any roster (unsaved changes included) or reserved by
   * another team. My own reservation stays pickable in the window.
   */
  protected readonly pickerOwners = computed(() => {
    const owners = new Map<string, PickerOwner>();
    const reservedTag = t('transfers.reservedTag');
    for (const [id, o] of this.transfers.ownership() ?? []) {
      if (o.uid === this.uid()) continue;
      const team = this.teamsById().get(o.uid);
      const shortName = team?.shortName ?? '?';
      owners.set(id, {
        name: team?.name ?? '',
        shortName: o.reserved ? `${shortName} · ${reservedTag}` : shortName,
      });
    }
    const mine = this.team();
    if (mine) {
      for (const e of this.roster()) owners.set(e.playerId, mine);
      if (this.phase() === 'reservations' && this.reservation()) {
        owners.set(this.reservation()!, mine);
      }
    }
    return owners;
  });

  protected readonly pickLabel = computed(() => {
    const slot = this.picking();
    if (slot === 'reserve') return t('transfers.reserveLabel');
    if (slot === null) return '';
    return `${t('transfers.replacing')} ${this.playerName(this.roster()[slot]?.playerId)}`;
  });

  constructor() {
    inject(UnsavedChanges).track(() => this.draft() !== null);
    const destroyRef = inject(DestroyRef);
    let unsubscribe: (() => void) | undefined;
    destroyRef.onDestroy(() => unsubscribe?.());
    // Load and follow the turn only while the window is not closed.
    effect(() => {
      if (this.phase() === 'closed') return;
      untracked(() => {
        void this.load();
        if (!unsubscribe) {
          void this.transfers
            .watchReservations((err) => {
              console.error('Could not follow the reservations', err);
              this.loadError.set(true);
            })
            .then((u) => (unsubscribe = u));
        }
      });
    });
  }

  protected async load(): Promise<void> {
    this.loadError.set(false);
    try {
      await Promise.all([
        this.teamService.loadAll(),
        this.transfers.loadOwnership(),
        this.poolService.load(),
      ]);
    } catch (err) {
      console.error('Could not load the transfer window', err);
      this.loadError.set(true);
    }
  }

  protected startPicking(slot: number | 'reserve'): void {
    this.picking.set(this.picking() === slot ? null : slot);
    this.message.set(null);
  }

  protected async picked(playerId: string): Promise<void> {
    const slot = this.picking();
    this.picking.set(null);
    if (slot === 'reserve') {
      if (!confirm(`${t('transfers.confirmReserve')} ${this.playerName(playerId)}?`)) return;
      await this.run(() => this.transfers.reserve(this.uid(), playerId), 'transfers.reserved');
      return;
    }
    if (slot === null) return;
    const out = this.roster()[slot].playerId;
    this.change(swapPlayer(this.roster(), out, playerId));
    afterNextRender(
      () => {
        const row = this.host.nativeElement.querySelectorAll('.rows > .row')[slot];
        if (row) newInRow(row, row.querySelector('.who'));
      },
      { injector: this.injector },
    );
  }

  protected chooseRole(playerId: string, role: FantasyRole): void {
    this.change(setRole(this.roster(), playerId, role));
    this.message.set(null);
  }

  private change(roster: RosterEntry[]): void {
    this.draft.set(sameRoster(roster, this.saved()) ? null : roster);
  }

  protected async skipTurn(): Promise<void> {
    if (!confirm(t('transfers.confirmSkip'))) return;
    await this.run(() => this.transfers.skipTurn(), 'transfers.skipped');
  }

  protected cancel(): void {
    this.draft.set(null);
    this.picking.set(null);
    this.message.set(null);
  }

  protected async save(): Promise<void> {
    const team = this.team();
    const draft = this.draft();
    if (!team || !draft || this.errors().length) return;
    const ok = await this.run(() => this.transfers.saveTransfers(team, draft), 'transfers.saved');
    if (ok) this.draft.set(null);
    else void this.load(); // Someone may have taken a player: show the latest.
  }

  /** The player who had this slot in the draft, if a transfer replaced them. */
  protected replaced(slot: number): string | null {
    const before = this.team()?.rosterV1?.[slot]?.playerId;
    return before && before !== this.roster()[slot]?.playerId ? before : null;
  }

  protected playerName(id: string | null | undefined): string {
    return (id && this.players().get(id)?.name) ?? id ?? '';
  }

  private async run(work: () => Promise<void>, done: StringKey): Promise<boolean> {
    this.busy.set(true);
    this.message.set(null);
    try {
      await work();
      this.message.set({ key: done, error: false });
      return true;
    } catch (err) {
      this.message.set({
        key: err instanceof TeamSaveError ? err.key : 'transfers.error.saveFailed',
        error: true,
      });
      return false;
    } finally {
      this.busy.set(false);
    }
  }
}
