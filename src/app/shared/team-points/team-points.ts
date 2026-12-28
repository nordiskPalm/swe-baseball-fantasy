import {
  Component,
  OnInit,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { LeagueService } from '../../core/league.service';
import {
  BALL_LANDS_MS,
  BALL_MS,
  COUNT_MS,
  SeenRounds,
  lessMotion,
  revealDelay,
} from '../../core/motion';
import { PlayerPoolService } from '../../core/player-pool.service';
import { tableBefore } from '../../core/points';
import { PointsService } from '../../core/points.service';
import { StringKey, TranslatePipe } from '../../i18n/strings';
import { FantasyRole } from '../../models/player';
import { Standings, StandingsRow, TeamRoundScore } from '../../models/scores';
import { Message } from '../message/message';
import { PlayerLink } from '../player-link/player-link';
import { PointsPipe } from '../points.pipe';

/**
 * A team's points per round, with the roster that counted. 1 read, and 1 per round opened.
 * Shows nothing until a round with the team is published. The page passes `fieldRow`,
 * `teamCount` and `revealing` on to the team's blue field, so that the table is read once.
 */
@Component({
  selector: 'app-team-points',
  imports: [TranslatePipe, Message, PlayerLink, PointsPipe],
  templateUrl: './team-points.html',
  styleUrl: '../round-list.scss',
})
export class TeamPoints implements OnInit {
  private readonly points = inject(PointsService);
  private readonly leagues = inject(LeagueService);
  private readonly pool = inject(PlayerPoolService);
  private readonly seen = inject(SeenRounds);

  readonly teamId = input.required<string>();
  /** The page is shown: a new round waits for it. */
  readonly visible = input(true);

  private readonly standings = signal<Standings | null>(null);
  /** The table is read (or failed): the page can show the team with its points. */
  readonly loaded = signal(false);
  /** The team's row in the league table; undefined = loading or no points yet. */
  readonly row = computed(() => this.standings()?.teams.find((r) => r.id === this.teamId()));
  private readonly latest = computed(() => Math.max(0, ...(this.standings()?.rounds ?? [])));
  private readonly place = computed(
    () => `team/${this.leagues.id()}/${this.standings()?.season}/${this.teamId()}`,
  );
  /** A new round is about to be shown: first the numbers as they were before it. */
  private readonly before = computed(
    () => !!this.row() && this.seen.isNew(this.place(), this.latest()) && !lessMotion(),
  );
  /** The row for the blue field, which shows a new round coming in. */
  readonly fieldRow = computed((): StandingsRow | undefined =>
    this.before()
      ? tableBefore(this.standings()!.teams, this.latest()).find((r) => r.id === this.teamId())
      : this.row(),
  );
  /** The field's numbers are on their way to the new round's. */
  readonly revealing = signal(false);
  /** The team just took the lead: the ball for the blue field flies. */
  readonly tookLead = signal(false);
  readonly teamCount = computed(() => this.standings()?.teams.length ?? 0);
  /** The team's rounds, latest first. */
  protected readonly rounds = computed(() =>
    [...(this.standings()?.rounds ?? [])]
      .reverse()
      .filter((n) => this.row()?.rounds[n] !== undefined),
  );
  /** The opened rounds: undefined = loading, null = failed. */
  protected readonly scores = signal<Record<number, TeamRoundScore | null | undefined>>({});
  protected readonly error = signal(false);

  /**
   * What was read last time is shown at once while it is read again. Not before the inputs
   * are set: the page reads `row`, which needs `teamId`.
   */
  ngOnInit(): void {
    const last = this.points.lastStandings(this.leagues.id()!);
    if (last === undefined) return;
    this.standings.update((s) => s ?? last);
    this.loaded.set(true);
  }

  constructor() {
    void this.load();
    effect(() => {
      this.teamId();
      untracked(() => this.scores.set({}));
    });
    effect((onCleanup) => {
      if (!this.before() || !this.visible()) return;
      const timer = setTimeout(() => this.reveal(), revealDelay());
      onCleanup(() => clearTimeout(timer));
    });
  }

  private reveal(): void {
    if (this.takesLead()) {
      this.tookLead.set(true);
      setTimeout(() => this.showRound(), BALL_LANDS_MS);
      setTimeout(() => this.tookLead.set(false), BALL_MS);
    } else {
      this.showRound();
    }
  }

  /** First place now, but not before the round; everyone was first before round one. */
  private takesLead(): boolean {
    return (
      this.row()?.rank === 1 && (this.fieldRow()!.rank > 1 || this.standings()!.rounds.length === 1)
    );
  }

  private showRound(): void {
    this.revealing.set(true);
    this.seen.mark(this.place(), this.latest());
    setTimeout(() => this.revealing.set(false), COUNT_MS + 100);
  }

  protected async load(): Promise<void> {
    this.error.set(false);
    try {
      const [standings] = await Promise.all([
        this.points.loadStandings(this.leagues.id()!),
        this.pool.load(),
      ]);
      this.standings.set(standings);
    } catch (err) {
      console.error('Could not load the points', err);
      this.error.set(true);
    } finally {
      this.loaded.set(true);
    }
  }

  /** Reads the roster of a round when it is opened. */
  protected async open(round: number, isOpen: boolean): Promise<void> {
    if (!isOpen || this.scores()[round]) return;
    const id = this.teamId();
    const set = (score: TeamRoundScore | null) => {
      if (id === this.teamId()) this.scores.update((s) => ({ ...s, [round]: score }));
    };
    this.scores.update((s) => ({ ...s, [round]: undefined }));
    try {
      const { id: leagueId, season } = this.leagues.league()!;
      const scores = await this.points.loadRoundScores(leagueId, season, round);
      set(scores?.teams[id] ?? null);
    } catch (err) {
      console.error('Could not load the round', err);
      set(null);
    }
  }

  protected role(role: FantasyRole | null): StringKey {
    if (!role) return 'teams.roleNotSet';
    return role === 'P' ? 'player.pitching' : 'player.batting';
  }
}
