import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { FantasyTeamService } from '../../core/fantasy-team.service';
import { LeagueService } from '../../core/league.service';
import { PlayerPoolService } from '../../core/player-pool.service';
import { seasonTable, standingsRows } from '../../core/points';
import { PointsService } from '../../core/points.service';
import { currentOwners } from '../../core/roster';
import { Splash } from '../../core/splash';
import { TranslatePipe, t } from '../../i18n/strings';
import { PlayerTotals, RoundPoints, RoundScores, Standings } from '../../models/scores';
import { Leaderboard } from '../../shared/leaderboard/leaderboard';
import { Message } from '../../shared/message/message';
import { PointsPipe } from '../../shared/points.pipe';
import { TeamBadge } from '../../shared/team-badge/team-badge';

/** The league's first page: the league table and leaderboards, for the season or one round. */
@Component({
  selector: 'app-standings',
  imports: [TranslatePipe, RouterLink, Leaderboard, Message, PointsPipe, TeamBadge],
  templateUrl: './standings.html',
  styleUrls: ['../../shared/points-table.scss', './standings.scss'],
})
export class StandingsPage {
  private readonly points = inject(PointsService);
  private readonly teamService = inject(FantasyTeamService);
  private readonly pool = inject(PlayerPoolService);
  protected readonly auth = inject(AuthService);
  protected readonly leagues = inject(LeagueService);
  private readonly splash = inject(Splash);

  /**
   * undefined = loading, null = no round published yet. What was read last time is shown
   * at once while the page reads it again.
   */
  protected readonly standings = signal(this.points.lastStandings(this.leagues.id() ?? ''));
  private readonly totals = signal(
    this.points.lastTotals(this.leagues.league()?.season ?? 0) ?? null,
  );
  /** The chosen round; null = the season. */
  protected readonly round = signal<number | null>(null);
  private readonly roundData = signal<{ scores: RoundScores; points: RoundPoints } | null>(null);
  protected readonly error = signal(false);

  private readonly teams = computed(() => this.teamService.allTeams() ?? []);
  protected readonly owners = computed(() => currentOwners(this.teams()));
  /** null = the round is loading. */
  protected readonly rows = computed(() => {
    if (this.round() === null) return seasonTable(this.teams(), this.standings() ?? null);
    const data = this.roundData();
    return data && standingsRows(this.teams(), [data.scores]);
  });
  protected readonly players = computed(
    () => (this.round() === null ? this.totals() : this.roundData()?.points)?.players ?? {},
  );

  /** Read out when the chosen season or round is shown. */
  protected readonly status = computed(() => {
    if (this.error() || !this.standings()?.rounds.length || !this.rows()) return '';
    const round = this.round();
    return round === null ? t('standings.seasonShown') : t('standings.roundShown', { round });
  });

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    const { id, season } = this.leagues.league()!; // leagueGuard guarantees a league.
    this.error.set(false);
    this.round.set(null);
    try {
      const [standings, totals] = await Promise.all([
        this.points.loadStandings(id),
        this.points.loadTotals(season),
        this.pool.load(),
        this.teamService.allTeams() ?? this.teamService.loadAll(),
      ]);
      this.totals.set(totals);
      this.standings.set(standings);
    } catch (err) {
      console.error('Could not load the standings', err);
      this.error.set(true);
    } finally {
      this.splash.done(); // The app opens here: the table is ready.
    }
  }

  protected async chooseRound(value: string): Promise<void> {
    const round = value ? Number(value) : null;
    this.round.set(round);
    this.roundData.set(null);
    if (round === null) return;
    const { id, season } = this.leagues.league()!;
    try {
      const [scores, points] = await Promise.all([
        this.points.loadRoundScores(id, season, round),
        this.points.loadRoundPoints(season, round),
      ]);
      if (round !== this.round()) return; // Another round was chosen meanwhile.
      this.roundData.set({
        scores: scores ?? { season, number: round, teams: {} },
        points: points ?? { season, number: round, players: {} },
      });
    } catch (err) {
      console.error('Could not load the round', err);
      if (round === this.round()) this.error.set(true);
    }
  }
}
