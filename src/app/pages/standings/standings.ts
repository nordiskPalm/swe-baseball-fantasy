import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { FantasyTeamService } from '../../core/fantasy-team.service';
import { LeagueService } from '../../core/league.service';
import { SeenRounds, glideRows, lessMotion, popIn, revealDelay, rowTops } from '../../core/motion';
import { PlayerPoolService } from '../../core/player-pool.service';
import { rankMoves, seasonTable, standingsRows, tableBefore } from '../../core/points';
import { PointsService } from '../../core/points.service';
import { currentOwners } from '../../core/roster';
import { Splash } from '../../core/splash';
import { TranslatePipe, t } from '../../i18n/strings';
import { PlayerTotals, RoundPoints, RoundScores, Standings } from '../../models/scores';
import { CountUp } from '../../shared/count-up/count-up';
import { Leaderboard } from '../../shared/leaderboard/leaderboard';
import { ListLoading } from '../../shared/list-loading/list-loading';
import { Message } from '../../shared/message/message';
import { SlowLoading } from '../../shared/slow-loading/slow-loading';
import { TeamBadge } from '../../shared/team-badge/team-badge';

/** The league's first page: the league table and leaderboards, for the season or one round. */
@Component({
  selector: 'app-standings',
  imports: [
    TranslatePipe,
    RouterLink,
    CountUp,
    Leaderboard,
    ListLoading,
    Message,
    SlowLoading,
    TeamBadge,
  ],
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
  private readonly seen = inject(SeenRounds);
  private readonly injector = inject(Injector);
  private readonly body = viewChild<ElementRef<HTMLTableSectionElement>>('body');

  /**
   * undefined = loading, null = no round published yet. What was read last time is shown
   * at once while the page reads it again.
   */
  protected readonly standings = signal(this.points.lastStandings(this.leagues.id() ?? ''));
  private readonly totals = signal(
    this.points.lastTotals(this.leagues.league()?.season ?? 0) ?? null,
  );
  /** The round shown; null = the season. */
  protected readonly round = signal<number | null>(null);
  /** The round chosen last. While it loads, the table shown before it waits, dimmed. */
  private chosen: number | null = null;
  protected readonly waiting = signal(false);
  private readonly roundData = signal<{ scores: RoundScores; points: RoundPoints } | null>(null);
  protected readonly error = signal(false);

  private readonly teams = computed(() => this.teamService.allTeams() ?? []);
  protected readonly owners = computed(() => currentOwners(this.teams()));
  private readonly season = computed(() => seasonTable(this.teams(), this.standings() ?? null));
  /** The latest published round; 0 = none. */
  private readonly latest = computed(() => Math.max(0, ...(this.standings()?.rounds ?? [])));
  private readonly place = computed(() => `table/${this.leagues.id()}/${this.standings()?.season}`);
  /** A new round is about to be shown: first the table as it was before it. */
  private readonly before = computed(
    () => this.round() === null && this.seen.isNew(this.place(), this.latest()) && !lessMotion(),
  );
  /** The points count to their new values. */
  protected readonly counting = signal(false);
  protected readonly rows = computed(() => {
    const data = this.roundData();
    if (this.round() !== null && data) return standingsRows(this.teams(), [data.scores]);
    return this.before() ? tableBefore(this.season(), this.latest()) : this.season();
  });
  /** Places climbed since the round before; only for the season. */
  protected readonly moves = computed(() =>
    this.round() === null && !this.before()
      ? rankMoves(this.season(), this.standings()?.rounds ?? [])
      : {},
  );
  protected readonly players = computed(
    () => (this.round() === null ? this.totals() : this.roundData()?.points)?.players ?? {},
  );

  /** Read out when the chosen season or round is shown. */
  protected readonly status = computed(() => {
    if (this.error() || !this.standings()?.rounds.length || this.waiting()) return '';
    const round = this.round();
    return round === null ? t('standings.seasonShown') : t('standings.roundShown', { round });
  });

  constructor() {
    void this.load();
    effect((onCleanup) => {
      if (!this.before() || !this.body()) return;
      const timer = setTimeout(() => this.reveal(), revealDelay());
      onCleanup(() => clearTimeout(timer));
    });
  }

  /** The new round comes in: points count up, then teams change places. */
  private reveal(): void {
    this.counting.set(true);
    this.change(() => this.seen.mark(this.place(), this.latest()), {
      ...{ duration: 450, delay: 350, arrows: 800 },
    });
  }

  /** Changes the table, and lets the rows glide to their new places. */
  private change(update: () => void, { duration = 280, delay = 0, arrows = 200 } = {}): void {
    const body = this.body()?.nativeElement;
    const tops = body && rowTops(body);
    update();
    if (!body || !tops) return;
    afterNextRender(
      () => {
        glideRows(body, tops, { duration, delay });
        popIn(body.querySelectorAll('.move'), arrows);
      },
      { injector: this.injector },
    );
  }

  protected async load(): Promise<void> {
    const { id, season } = this.leagues.league()!; // leagueGuard guarantees a league.
    this.error.set(false);
    this.show(null);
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
    this.chosen = round;
    this.counting.set(false);
    if (round === null) return this.change(() => this.show(null));
    this.waiting.set(true);
    const { id, season } = this.leagues.league()!;
    try {
      const [scores, points] = await Promise.all([
        this.points.loadRoundScores(id, season, round),
        this.points.loadRoundPoints(season, round),
      ]);
      if (round !== this.chosen) return; // Another round was chosen meanwhile.
      const data = {
        scores: scores ?? { season, number: round, teams: {} },
        points: points ?? { season, number: round, players: {} },
      };
      this.change(() => this.show(round, data));
    } catch (err) {
      console.error('Could not load the round', err);
      if (round === this.chosen) this.error.set(true);
    }
  }

  private show(
    round: number | null,
    data: { scores: RoundScores; points: RoundPoints } | null = null,
  ): void {
    this.chosen = round;
    this.round.set(round);
    this.roundData.set(data);
    this.waiting.set(false);
  }
}
