import { Component, computed, inject, input, output, signal } from '@angular/core';
import { PlayerPoolService } from '../../core/player-pool.service';
import { filterPlayers } from '../../core/player-filter';
import { TranslatePipe } from '../../i18n/strings';
import { Message } from '../message/message';

/** Most matches shown; the search narrows it down. */
const MAX_MATCHES = 30;

/** The team that has a player, shown as a subtle marker. */
export interface PickerOwner {
  name: string;
  shortName: string;
}

/**
 * Searchable list of active players for the admin's draft and transfer pages. Players in
 * `owners` are greyed out with their team's short name, or left out with `freeOnly`. Uses the cached player pool.
 */
@Component({
  selector: 'app-player-picker',
  imports: [TranslatePipe, Message],
  templateUrl: './player-picker.html',
  styleUrl: './player-picker.scss',
})
export class PlayerPicker {
  private readonly poolService = inject(PlayerPoolService);

  /** Text above the search box, e.g. "Picking for HAW · 3". */
  readonly label = input.required<string>();
  readonly owners = input.required<Map<string, PickerOwner>>();
  /** Leaves out the players in `owners`, instead of showing them greyed out. */
  readonly freeOnly = input(false);
  readonly picked = output<string>();

  protected readonly search = signal('');
  protected readonly clubNames = computed(
    () => new Map((this.poolService.pool()?.clubs ?? []).map((c) => [c.id, c.shortName])),
  );
  protected readonly matches = computed(() =>
    filterPlayers(this.poolService.pool()?.players ?? [], {
      search: this.search(),
      clubId: '',
      position: '',
      showInactive: false,
    })
      .filter((p) => !this.freeOnly() || !this.owners().has(p.id))
      .slice(0, MAX_MATCHES),
  );

  protected pick(playerId: string): void {
    if (this.owners().has(playerId)) return;
    this.picked.emit(playerId);
    this.search.set('');
  }

  protected value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }
}
