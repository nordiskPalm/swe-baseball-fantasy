import { Component, computed, inject, input, signal } from '@angular/core';
import { PlayerPoolService } from '../../core/player-pool.service';
import { RosterEntry } from '../../models/fantasy-team';
import { TranslatePipe } from '../../i18n/strings';

/** Read-only roster: each player's name, club, positions and role. 1 read (the pool doc). */
@Component({
  selector: 'app-roster-list',
  imports: [TranslatePipe],
  templateUrl: './roster-list.html',
  styleUrl: './roster-list.scss',
})
export class RosterList {
  private readonly poolService = inject(PlayerPoolService);

  readonly roster = input.required<RosterEntry[]>();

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
