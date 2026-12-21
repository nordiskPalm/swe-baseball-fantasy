import { Injectable, inject, linkedSignal, signal } from '@angular/core';
import { PlayerSort } from './player-filter';
import { LeagueService } from './league.service';

/**
 * The player list's search, filters and order, kept while the user looks at a player or
 * another tab, as apps do. The fantasy team filter belongs to one league.
 */
@Injectable({ providedIn: 'root' })
export class PlayerListState {
  private readonly leagues = inject(LeagueService);

  readonly search = signal('');
  readonly clubId = signal('');
  readonly position = signal('');
  readonly showInactive = signal(false);
  readonly sort = signal<PlayerSort>({ key: 'name', dir: 'asc' });
  readonly owner = linkedSignal<number, string>({
    source: this.leagues.session,
    computation: () => '',
  });
}
