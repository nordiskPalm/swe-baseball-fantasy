import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { FantasyTeamService } from '../../core/fantasy-team.service';
import { LeagueService } from '../../core/league.service';
import { PlayerPoolService } from '../../core/player-pool.service';
import { seasonTotals } from '../../core/points';
import { PointsService } from '../../core/points.service';
import { currentOwners } from '../../core/roster';
import { TranslatePipe, t } from '../../i18n/strings';
import { RoundPoints } from '../../models/scores';
import { BackLink } from '../../shared/back-link';
import { Message } from '../../shared/message/message';
import { PlayerField } from './player-field';
import { PlayerRounds } from './player-rounds/player-rounds';

/**
 * One player: season points and each round, with the stats of its games when opened.
 * Public. Costs 1 read per published round, once per visit.
 */
@Component({
  selector: 'app-player-detail',
  imports: [BackLink, TranslatePipe, RouterLink, Message, PlayerField, PlayerRounds],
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

  protected readonly error = signal(false);
  protected readonly teamsError = signal(false);
  protected readonly season = signal<number | null>(null);
  /** The season's published rounds; null = loading. */
  private readonly allRounds = signal<RoundPoints[] | null>(null);
  protected readonly loaded = computed(() => !!this.poolService.pool() && !!this.allRounds());

  protected readonly player = computed(() =>
    this.poolService.pool()?.players.find((p) => p.id === this.id()),
  );
  /** "Eagles · #7 · P / OF" under the name. */
  protected readonly about = computed(() => {
    const p = this.player();
    if (!p) return '';
    const club = this.poolService.pool()?.clubs.find((c) => c.id === p.clubId);
    return [
      club?.name ?? p.clubId,
      p.jersey !== null && `#${p.jersey}`,
      p.positions.join(' / '),
      !p.active && t('players.inactive'),
    ]
      .filter(Boolean)
      .join(' · ');
  });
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

  constructor() {
    void this.load();
    effect(() => {
      if (this.auth.isLoggedIn() && this.leagues.id() && !this.teamService.allTeams()) {
        untracked(() => void this.loadTeams());
      }
    });
  }

  /** The page works without the fantasy team. */
  protected async loadTeams(): Promise<void> {
    this.teamsError.set(false);
    try {
      await this.teamService.loadAll();
    } catch (err) {
      console.error('Could not load the fantasy teams', err);
      this.teamsError.set(true);
    }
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
}
