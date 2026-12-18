import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '../../i18n/strings';
import { PlayerSum } from '../../models/scores';
import { PointsPipe } from '../points.pipe';
import { PlayerPoolService } from '../../core/player-pool.service';

/**
 * A player's name with a line under it: the club and positions, or `sub`. Opens the player.
 * Uses the cached player pool: the page around it loads the pool.
 */
@Component({
  selector: 'app-player-link',
  imports: [RouterLink, PointsPipe, TranslatePipe],
  template: `<a [routerLink]="['/players', playerId()]"
    >{{ player()?.name ?? playerId() }} <span class="muted">{{ sub() ?? about() }}</span>&ngsp;
    @if (sum(); as s) {
      <span class="muted"
        ><b [class.negative]="s.points < 0">{{ s.points | points }}</b>
        {{ 'teamPoints.points' | t }} · {{ s.games }}
        <abbr [title]="'standings.games' | t">{{ 'standings.gamesShort' | t }}</abbr></span
      >
    }
  </a>`,
  styles: `
    a {
      display: block;
      min-height: 44px;
      font-weight: var(--font-bold);
      text-decoration: none;
      overflow-wrap: anywhere;
    }

    a:hover {
      text-decoration: underline;
    }

    b:not(.negative) {
      color: var(--color-text);
    }

    span {
      display: block;
      font-weight: var(--font-regular);
    }
  `,
})
export class PlayerLink {
  private readonly pool = inject(PlayerPoolService).pool;

  readonly playerId = input.required<string>();
  readonly sub = input<string>();
  /** Points and games for the team, on a line of their own. */
  readonly sum = input<PlayerSum>();

  protected readonly player = computed(() =>
    this.pool()?.players.find((p) => p.id === this.playerId()),
  );
  protected readonly about = computed(() => {
    const p = this.player();
    if (!p) return '';
    const club = this.pool()?.clubs.find((c) => c.id === p.clubId)?.shortName ?? p.clubId;
    return [club, p.positions.join(' / ')].filter(Boolean).join(' · ');
  });
}
