import { Component, computed, inject, input, signal } from '@angular/core';
import { PlayerPoolService } from '../../core/player-pool.service';
import { RosterEntry } from '../../models/fantasy-team';
import { PlayerSum } from '../../models/scores';
import { TranslatePipe } from '../../i18n/strings';
import { Message } from '../message/message';
import { PlayerLink } from '../player-link/player-link';
import { PointsPipe } from '../points.pipe';

/**
 * Read-only roster: each player's name, club, positions and role. 1 read (the pool doc).
 * With `previous` (the draft roster), new players are marked "In" and dropped ones are
 * listed as "Out".
 */
@Component({
  selector: 'app-roster-list',
  imports: [TranslatePipe, Message, PlayerLink, PointsPipe],
  templateUrl: './roster-list.html',
  styleUrls: ['../player-rows.scss', './roster-list.scss'],
})
export class RosterList {
  private readonly poolService = inject(PlayerPoolService);

  readonly roster = input.required<RosterEntry[]>();
  readonly previous = input<RosterEntry[] | null>(null);
  /** What each player has given the team; undefined = not shown. */
  readonly totals = input<Record<string, PlayerSum>>();
  protected readonly none: PlayerSum = { points: 0, games: 0 };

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

  constructor() {
    this.poolService.load().catch((err) => {
      console.error('Could not load the player pool', err);
      this.error.set(true);
    });
  }
}
