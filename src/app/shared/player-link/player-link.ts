import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PlayerPoolService } from '../../core/player-pool.service';

/**
 * A player's name with a line under it: the club and positions, or `sub`. Opens the player.
 * Uses the cached player pool: the page around it loads the pool.
 */
@Component({
  selector: 'app-player-link',
  imports: [RouterLink],
  template: `<a [routerLink]="['/players', playerId()]"
    >{{ player()?.name ?? playerId() }} <span class="muted">{{ sub() ?? about() }}</span></a
  >`,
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
