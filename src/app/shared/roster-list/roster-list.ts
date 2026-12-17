import { Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PlayerPoolService } from '../../core/player-pool.service';
import { RosterEntry } from '../../models/fantasy-team';
import { TranslatePipe } from '../../i18n/strings';

/**
 * Read-only roster: each player's name, club, positions and role. 1 read (the pool doc).
 * With `previous` (the draft roster), new players are marked "In" and dropped ones are
 * listed as "Out".
 */
@Component({
  selector: 'app-roster-list',
  imports: [TranslatePipe, RouterLink],
  templateUrl: './roster-list.html',
  styleUrl: './roster-list.scss',
})
export class RosterList {
  private readonly poolService = inject(PlayerPoolService);

  readonly roster = input.required<RosterEntry[]>();
  readonly previous = input<RosterEntry[] | null>(null);

  /** Players who came in compared with `previous`; empty without it. */
  protected readonly incoming = computed(() => {
    const before = this.previous();
    if (!before) return new Set<string>();
    const ids = new Set(before.map((e) => e.playerId));
    return new Set(
      this.roster()
        .filter((e) => !ids.has(e.playerId))
        .map((e) => e.playerId),
    );
  });
  /** Players in `previous` who are no longer on the roster. */
  protected readonly outgoing = computed(() => {
    const now = new Set(this.roster().map((e) => e.playerId));
    return (this.previous() ?? []).filter((e) => !now.has(e.playerId)).map((e) => e.playerId);
  });

  protected readonly error = signal(false);
  protected readonly players = computed(
    () => new Map((this.poolService.pool()?.players ?? []).map((p) => [p.id, p])),
  );
  protected readonly clubNames = computed(
    () => new Map((this.poolService.pool()?.clubs ?? []).map((c) => [c.id, c.shortName])),
  );

  constructor() {
    this.poolService.load().catch((err) => {
      console.error('Could not load the player pool', err);
      this.error.set(true);
    });
  }
}
