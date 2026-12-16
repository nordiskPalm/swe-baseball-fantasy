import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { FantasyTeamService, TeamSaveError } from '../../../core/fantasy-team.service';
import { PlayerPoolService } from '../../../core/player-pool.service';
import { BATTERS, PITCHERS, roleCounts, rolesComplete, setRole } from '../../../core/roster';
import { RosterEntry } from '../../../models/fantasy-team';
import { FantasyRole } from '../../../models/player';
import { StringKey, TranslatePipe } from '../../../i18n/strings';
import { RosterList } from '../../../shared/roster-list/roster-list';

/**
 * The owner's drafted players, and their roster after transfers once the admin saved them.
 * Until opening day the owner chooses which 2 count for
 * pitching (P) and which 4 for batting (B). Costs 1 read (the player pool doc).
 */
@Component({
  selector: 'app-roster',
  imports: [TranslatePipe, RosterList],
  templateUrl: './roster.html',
  styleUrl: './roster.scss',
})
export class Roster {
  private readonly teams = inject(FantasyTeamService);
  private readonly poolService = inject(PlayerPoolService);

  readonly uid = input.required<string>();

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
  protected readonly busy = signal(false);
  protected readonly poolError = signal(false);
  protected readonly message = signal<{ key: StringKey; error: boolean } | null>(null);

  protected readonly players = computed(
    () => new Map((this.poolService.pool()?.players ?? []).map((p) => [p.id, p])),
  );
  protected readonly clubNames = computed(
    () => new Map((this.poolService.pool()?.clubs ?? []).map((c) => [c.id, c.shortName])),
  );

  constructor() {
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
    const current = roster.find((e) => e.playerId === playerId)?.role;
    this.draft.set(setRole(roster, playerId, current === role ? null : role));
    this.message.set(null);
  }

  /** A role is full when all its slots are taken by other players. */
  protected full(entry: RosterEntry, role: FantasyRole): boolean {
    const max = role === 'P' ? PITCHERS : BATTERS;
    return entry.role !== role && this.counts()[role] >= max;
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
