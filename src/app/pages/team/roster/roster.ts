import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { FantasyTeamService, TeamSaveError } from '../../../core/fantasy-team.service';
import { PlayerPoolService } from '../../../core/player-pool.service';
import {
  BATTERS,
  PITCHERS,
  roleCounts,
  rolesComplete,
  sameRoster,
  setRole,
} from '../../../core/roster';
import { UnsavedChanges } from '../../../core/unsaved-changes';
import { RosterEntry } from '../../../models/fantasy-team';
import { FantasyRole } from '../../../models/player';
import { PlayerSum } from '../../../models/scores';
import { StringKey, TranslatePipe } from '../../../i18n/strings';
import { Message } from '../../../shared/message/message';
import { PlayerLink } from '../../../shared/player-link/player-link';
import { RoleSwitch } from '../../../shared/role-switch/role-switch';
import { RosterList } from '../../../shared/roster-list/roster-list';

/**
 * The owner's drafted players, and their roster after transfers once the admin saved them.
 * Until opening day the owner chooses which 2 count for pitching (P) and which 4 for
 * batting (B); other numbers are fine on the way there, but cannot be saved. Costs 1 read
 * (the player pool doc).
 */
@Component({
  selector: 'app-roster',
  imports: [NgTemplateOutlet, TranslatePipe, Message, PlayerLink, RoleSwitch, RosterList],
  templateUrl: './roster.html',
  styleUrls: ['../../../shared/player-rows.scss', './roster.scss'],
})
export class Roster {
  private readonly teams = inject(FantasyTeamService);
  private readonly poolService = inject(PlayerPoolService);

  readonly uid = input.required<string>();
  /** What each player has given the team; undefined = no points yet. */
  readonly totals = input<Record<string, PlayerSum>>();
  protected readonly none: PlayerSum = { points: 0, games: 0 };

  protected readonly pitchers = PITCHERS;
  protected readonly batters = BATTERS;
  /** Transfers saved by the admin (`rosterV2`); null = none. */
  protected readonly transfers = computed(() => this.teams.myTeam()?.rosterV2 ?? null);
  protected readonly transferRound = this.teams.transferRound;
  /** Roles can change (see the league's `rosterLock`) until transfers are saved. */
  protected readonly editable = computed(() => this.teams.rostersEditable() && !this.transfers());
  protected readonly archived = this.teams.archived;
  protected readonly lock = this.teams.rosterLock;
  protected readonly saved = computed(() => this.teams.myTeam()?.rosterV1 ?? null);
  /** Unsaved roles; null = same as saved. */
  protected readonly draft = signal<RosterEntry[] | null>(null);
  protected readonly roster = computed(() => this.draft() ?? this.saved());
  protected readonly counts = computed(() => roleCounts(this.roster() ?? []));
  protected readonly complete = computed(() => rolesComplete(this.roster()));
  /** Folded away while the same players are listed under Transfers. */
  protected readonly folded = computed(
    () => this.teams.transferPhase() === 'open' && rolesComplete(this.saved()),
  );
  protected readonly busy = signal(false);
  protected readonly poolError = signal(false);
  protected readonly message = signal<{ key: StringKey; error: boolean } | null>(null);

  private readonly players = computed(
    () => new Map((this.poolService.pool()?.players ?? []).map((p) => [p.id, p])),
  );

  constructor() {
    inject(UnsavedChanges).track(() => this.draft() !== null);
    // Load the pool only once there is a roster to show.
    effect(() => {
      if (this.saved()) void this.loadPool();
    });
  }

  protected async loadPool(): Promise<void> {
    this.poolError.set(false);
    try {
      await this.poolService.load();
    } catch (err) {
      console.error('Could not load the player pool', err);
      this.poolError.set(true);
    }
  }

  protected choose(playerId: string, role: FantasyRole): void {
    const roster = this.roster();
    if (!roster || !this.editable()) return;
    const next = setRole(roster, playerId, role);
    this.draft.set(sameRoster(next, this.saved()) ? null : next);
    this.message.set(null);
  }

  protected playerName(id: string): string {
    return this.players().get(id)?.name ?? id;
  }

  protected cancel(): void {
    this.draft.set(null);
    this.message.set(null);
  }

  protected async save(): Promise<void> {
    const roster = this.draft();
    if (!roster || !rolesComplete(roster)) return;
    this.busy.set(true);
    this.message.set(null);
    try {
      await this.teams.setRoles(this.uid(), roster);
      this.draft.set(null);
      this.message.set({ key: 'team.roster.saved', error: false });
    } catch (err) {
      this.message.set({
        key: err instanceof TeamSaveError ? err.key : 'team.error.generic',
        error: true,
      });
    } finally {
      this.busy.set(false);
    }
  }
}
