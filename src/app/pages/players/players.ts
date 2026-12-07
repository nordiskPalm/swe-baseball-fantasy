import { Component, computed, inject, signal } from '@angular/core';
import { PlayerPoolService } from '../../core/player-pool.service';
import { filterPlayers, positionsIn } from '../../core/player-filter';
import { TranslatePipe } from '../../i18n/strings';

@Component({
  selector: 'app-players',
  imports: [TranslatePipe],
  templateUrl: './players.html',
  styleUrl: './players.scss',
})
export class Players {
  private readonly poolService = inject(PlayerPoolService);

  protected readonly search = signal('');
  protected readonly clubId = signal('');
  protected readonly position = signal('');
  protected readonly showInactive = signal(false);
  protected readonly error = signal(false);

  protected readonly pool = this.poolService.pool;
  protected readonly clubs = computed(() => this.pool()?.clubs ?? []);
  protected readonly positions = computed(() => positionsIn(this.pool()?.players ?? []));
  protected readonly clubNames = computed(
    () => new Map(this.clubs().map((c) => [c.id, c.shortName])),
  );
  protected readonly players = computed(() =>
    filterPlayers(this.pool()?.players ?? [], {
      search: this.search(),
      clubId: this.clubId(),
      position: this.position(),
      showInactive: this.showInactive(),
    }),
  );

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.error.set(false);
    try {
      await this.poolService.load();
    } catch (err) {
      console.error('Could not load the player pool', err);
      this.error.set(true);
    }
  }

  protected value(event: Event): string {
    return (event.target as HTMLInputElement | HTMLSelectElement).value;
  }
}
