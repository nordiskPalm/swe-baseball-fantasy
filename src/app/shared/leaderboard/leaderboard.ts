import { Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LeagueService } from '../../core/league.service';
import { PlayerPoolService } from '../../core/player-pool.service';
import { RolePoints, leaderboard } from '../../core/points';
import { TeamWithId } from '../../core/roster';
import { TranslatePipe } from '../../i18n/strings';
import { PlayerRoundPoints } from '../../models/scores';

const SHORT = 5;
const LONG = 10;

/** The players with the most batting or pitching points: top 5, or 10 when expanded. */
@Component({
  selector: 'app-leaderboard',
  imports: [TranslatePipe, RouterLink],
  templateUrl: './leaderboard.html',
  styleUrls: ['../points-table.scss', './leaderboard.scss'],
})
export class Leaderboard {
  private readonly pool = inject(PlayerPoolService);
  protected readonly leagues = inject(LeagueService);

  readonly kind = input.required<keyof RolePoints>();
  /** Points by player id, for the season or one round. */
  readonly players = input.required<Record<string, PlayerRoundPoints>>();
  /** Fantasy team by player id. */
  readonly owners = input.required<Map<string, TeamWithId>>();

  protected readonly expanded = signal(false);
  private readonly playersById = computed(
    () => new Map((this.pool.pool()?.players ?? []).map((p) => [p.id, p])),
  );
  private readonly clubNames = computed(
    () => new Map((this.pool.pool()?.clubs ?? []).map((c) => [c.id, c.shortName])),
  );
  private readonly top = computed(() =>
    leaderboard(this.players(), this.kind(), LONG, (id) => this.name(id)),
  );
  protected readonly rows = computed(() =>
    this.expanded() ? this.top() : this.top().slice(0, SHORT),
  );
  protected readonly hasMore = computed(() => this.top().length > SHORT);

  protected name(id: string): string {
    return this.playersById().get(id)?.name ?? id;
  }

  protected club(id: string): string {
    const clubId = this.playersById().get(id)?.clubId ?? '';
    return this.clubNames().get(clubId) ?? clubId;
  }
}
