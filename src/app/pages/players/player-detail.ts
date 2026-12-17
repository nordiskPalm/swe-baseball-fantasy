import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { FantasyTeamService } from '../../core/fantasy-team.service';
import { LeagueService } from '../../core/league.service';
import { PlayerPoolService } from '../../core/player-pool.service';
import { PlayerGame, playerGames, seasonTotals } from '../../core/points';
import { PointsService } from '../../core/points.service';
import { currentOwners } from '../../core/roster';
import { statSummary } from '../../core/stats-import';
import { TranslatePipe } from '../../i18n/strings';
import { RoundPoints } from '../../models/scores';
import { StatLine } from '../../models/stats';

/**
 * One player: season points and each round, with the stats of its games when opened.
 * Public. Costs 1 read per published round, once per visit.
 */
@Component({
  selector: 'app-player-detail',
  imports: [TranslatePipe, RouterLink, DatePipe],
  templateUrl: './player-detail.html',
  styleUrl: './player-detail.scss',
})
export class PlayerDetail {
  private readonly points = inject(PointsService);
  private readonly poolService = inject(PlayerPoolService);
  private readonly teamService = inject(FantasyTeamService);
  private readonly auth = inject(AuthService);
  protected readonly leagues = inject(LeagueService);

  /** Route param, bound by `withComponentInputBinding()`. */
  readonly id = input.required<string>();

  protected readonly parts = ['batting', 'pitching'] as const;
  protected readonly error = signal(false);
  protected readonly season = signal<number | null>(null);
  /** The season's published rounds; null = loading. */
  private readonly allRounds = signal<RoundPoints[] | null>(null);
  protected readonly loaded = computed(() => !!this.poolService.pool() && !!this.allRounds());

  protected readonly player = computed(() =>
    this.poolService.pool()?.players.find((p) => p.id === this.id()),
  );
  private readonly clubs = computed(
    () => new Map((this.poolService.pool()?.clubs ?? []).map((c) => [c.id, c.name])),
  );
  protected readonly total = computed(
    () => seasonTotals(this.season() ?? 0, this.allRounds() ?? []).players[this.id()],
  );
  /** The rounds the player played in, latest first. */
  protected readonly rounds = computed(() =>
    (this.allRounds() ?? [])
      .filter((r) => r.players[this.id()])
      .map((r) => ({ number: r.number, ...r.players[this.id()] }))
      .sort((a, b) => b.number - a.number),
  );

  /** Members see the fantasy team in the open league: null = free agent, undefined = not shown. */
  protected readonly owner = computed(() => {
    const teams = this.auth.isLoggedIn() && this.leagues.id() ? this.teamService.allTeams() : null;
    return teams ? (currentOwners(teams).get(this.id()) ?? null) : undefined;
  });

  /** The opened rounds: undefined = loading, null = failed. */
  protected readonly games = signal<Record<number, PlayerGame[] | null | undefined>>({});
  protected readonly cap = signal<number | null>(null);

  constructor() {
    void this.load();
    effect(() => {
      this.id();
      untracked(() => this.games.set({}));
    });
    effect(() => {
      if (this.auth.isLoggedIn() && this.leagues.id() && !this.teamService.allTeams()) {
        // The page works without the fantasy team.
        untracked(() => this.teamService.loadAll()).catch((err) =>
          console.error('Could not load the fantasy teams', err),
        );
      }
    });
  }

  protected async load(): Promise<void> {
    this.error.set(false);
    try {
      const [season] = await Promise.all([
        this.leagues.league()?.season ?? this.points.currentSeason(),
        this.poolService.load(),
      ]);
      const rounds = season === null ? [] : await this.points.loadSeasonRounds(season);
      this.season.set(season);
      this.allRounds.set(rounds);
    } catch (err) {
      console.error('Could not load the player', err);
      this.error.set(true);
    }
  }

  /** Reads the stats of a round's games when it is opened. */
  protected async open(round: number, isOpen: boolean): Promise<void> {
    if (!isOpen || this.games()[round]) return;
    const id = this.id();
    const set = (games: PlayerGame[] | null | undefined) => {
      if (id === this.id()) this.games.update((g) => ({ ...g, [round]: games }));
    };
    set(undefined);
    try {
      const [games, scoring] = await Promise.all([
        this.points.loadRoundGames(this.season()!, round),
        this.points.loadScoring(),
      ]);
      this.cap.set(scoring?.gamesCapPerRound ?? null);
      set(playerGames(id, games, scoring));
    } catch (err) {
      console.error('Could not load the games', err);
      set(null);
    }
  }

  protected clubName(id: string): string {
    return this.clubs().get(id) ?? id;
  }

  protected summary(line: StatLine, part: 'batting' | 'pitching'): string {
    return statSummary(line, part);
  }
}
