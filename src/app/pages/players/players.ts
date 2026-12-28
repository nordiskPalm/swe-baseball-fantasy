import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { LeagueService } from '../../core/league.service';
import { FantasyTeamService } from '../../core/fantasy-team.service';
import { PlayerListState } from '../../core/player-list-state';
import { PlayerPoolService } from '../../core/player-pool.service';
import { SortKey, filterPlayers, positionsIn, sortPlayers } from '../../core/player-filter';
import { totalPoints } from '../../core/points';
import { PointsService } from '../../core/points.service';
import { currentOwners } from '../../core/roster';
import { PlayerTotals } from '../../models/scores';
import { StringKey, TranslatePipe, t } from '../../i18n/strings';
import { ListLoading } from '../../shared/list-loading/list-loading';
import { Message } from '../../shared/message/message';
import { PointsPipe } from '../../shared/points.pipe';

@Component({
  selector: 'app-players',
  imports: [TranslatePipe, RouterLink, ListLoading, Message, PointsPipe],
  templateUrl: './players.html',
  styleUrl: './players.scss',
})
export class Players {
  private readonly poolService = inject(PlayerPoolService);
  private readonly points = inject(PointsService);
  private readonly teamService = inject(FantasyTeamService);
  protected readonly leagues = inject(LeagueService);
  protected readonly auth = inject(AuthService);

  /** Kept while the user is elsewhere, so the list is as they left it. */
  private readonly state = inject(PlayerListState);
  protected readonly search = this.state.search;
  protected readonly clubId = this.state.clubId;
  protected readonly position = this.state.position;
  protected readonly owner = this.state.owner;
  protected readonly showInactive = this.state.showInactive;
  protected readonly sort = this.state.sort;
  protected readonly error = signal(false);
  protected readonly teamsError = signal(false);
  protected readonly totalsError = signal(false);

  protected readonly pool = this.poolService.pool;
  protected readonly clubs = computed(() => this.pool()?.clubs ?? []);
  protected readonly positions = computed(() => positionsIn(this.pool()?.players ?? []));
  protected readonly clubNames = computed(
    () => new Map(this.clubs().map((c) => [c.id, c.shortName])),
  );
  /** Fantasy teams of the open league (members only); null = not shown. */
  protected readonly teams = computed(() =>
    this.auth.isLoggedIn() && this.leagues.id() ? this.teamService.allTeams() : null,
  );
  protected readonly owners = computed(() => {
    const teams = this.teams();
    return teams ? currentOwners(teams) : undefined;
  });
  protected readonly players = computed(() => {
    const owners = this.owners();
    const filtered = filterPlayers(
      this.pool()?.players ?? [],
      {
        search: this.search(),
        clubId: this.clubId(),
        position: this.position(),
        showInactive: this.showInactive(),
        owner: this.owner(),
      },
      owners,
    );
    return sortPlayers(filtered, this.sort(), {
      clubNames: this.clubNames(),
      owners,
      points: this.totals()?.players,
    });
  });

  /** Season points by player; null = not loaded, or no round published. */
  protected readonly totals = signal<PlayerTotals | null>(this.lastTotals());

  protected readonly totalPoints = totalPoints;

  /** What the list can be sorted by: column headings, or a dropdown with the long names. */
  protected readonly columns = computed(() => {
    const cols: { key: SortKey; label: StringKey; long?: StringKey }[] = [
      { key: 'jersey', label: 'players.jersey', long: 'players.jerseyLong' },
      { key: 'name', label: 'players.name' },
      { key: 'club', label: 'players.club' },
      { key: 'positions', label: 'players.position' },
    ];
    if (this.teams()) cols.push({ key: 'team', label: 'players.team' });
    if (this.totals()) {
      cols.push(
        { key: 'batting', label: 'player.batting' },
        { key: 'pitching', label: 'player.pitching' },
        { key: 'total', label: 'player.total' },
        { key: 'games', label: 'standings.gamesShort', long: 'standings.games' },
      );
    }
    return cols;
  });

  protected readonly direction = computed((): StringKey =>
    this.sort().dir === 'asc' ? 'players.asc' : 'players.desc',
  );
  /** Read out when the order changes. */
  protected readonly sortStatus = computed(() => {
    const col = this.columns().find((c) => c.key === this.sort().key);
    if (!col) return '';
    return t('players.sortedBy', {
      column: t(col.long ?? col.label),
      direction: t(this.direction()).toLowerCase(),
    });
  });

  constructor() {
    void this.load();
    void this.loadTotals();
    // Load the open league's teams once signed in (reuses the Teams page cache).
    effect(() => {
      if (this.auth.isLoggedIn() && this.leagues.id() && !this.teamService.allTeams()) {
        untracked(() => void this.loadTeams());
      }
    });
    // A team filter makes no sense without teams (e.g. after logging out).
    effect(() => {
      if (!this.teams()) {
        untracked(() => {
          this.owner.set('');
          if (this.sort().key === 'team') this.sort.set({ key: 'name', dir: 'asc' });
        });
      }
    });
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

  /** The list works without points, so a failure is shown above it. */
  /** The season points as last read in the open league, shown while they are read again. */
  private lastTotals(): PlayerTotals | null {
    const season = this.leagues.league()?.season;
    return season === undefined ? null : (this.points.lastTotals(season) ?? null);
  }

  protected async loadTotals(): Promise<void> {
    this.totalsError.set(false);
    try {
      const season = this.leagues.league()?.season ?? (await this.points.currentSeason());
      if (season !== null) this.totals.set(await this.points.loadTotals(season));
    } catch (err) {
      console.error('Could not load the points', err);
      this.totalsError.set(true);
    }
  }

  protected async loadTeams(): Promise<void> {
    this.teamsError.set(false);
    try {
      await this.teamService.loadAll();
    } catch (err) {
      console.error('Could not load the fantasy teams', err);
      this.teamsError.set(true);
    }
  }

  /** Same column flips the direction; a new column starts ascending, points with the most. */
  protected sortBy(key: SortKey): void {
    if (this.sort().key === key) return this.flip();
    const first = ['batting', 'pitching', 'total', 'games'].includes(key) ? 'desc' : 'asc';
    this.sort.set({ key, dir: first });
  }

  protected flip(): void {
    this.sort.update((s) => ({ ...s, dir: s.dir === 'asc' ? 'desc' : 'asc' }));
  }

  /** Spoken sort state for a column button. */
  protected ariaSort(key: SortKey): StringKey {
    const s = this.sort();
    if (s.key !== key) return 'players.sortNone';
    return s.dir === 'asc' ? 'players.sortAsc' : 'players.sortDesc';
  }

  protected value(event: Event): string {
    return (event.target as HTMLInputElement | HTMLSelectElement).value;
  }
}
