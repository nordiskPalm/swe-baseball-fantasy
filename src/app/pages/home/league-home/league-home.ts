import { Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../core/auth.service';
import { FantasyTeamService } from '../../../core/fantasy-team.service';
import { HomeStep, daysUntil, homeStep, lastRound, ownerInRound } from '../../../core/home';
import { LeagueService } from '../../../core/league.service';
import { COUNT_MS, SeenRounds, lessMotion, revealDelay } from '../../../core/motion';
import { PlayerPoolService } from '../../../core/player-pool.service';
import { leaderboard, tableBefore } from '../../../core/points';
import { PointsService } from '../../../core/points.service';
import { StringKey, TranslatePipe, t } from '../../../i18n/strings';
import { RoundPoints, RoundScores } from '../../../models/scores';
import { Message } from '../../../shared/message/message';
import { PlayerLink } from '../../../shared/player-link/player-link';
import { PointsPipe } from '../../../shared/points.pipe';
import { HomeField } from '../home-field/home-field';

/** What comes below waits this long for the league, so the page doesn't jump. */
const LONGEST_WAIT_MS = 1500;

interface StepCard {
  tag: StringKey;
  title: StringKey;
  help: StringKey;
}

const STEPS: Record<Exclude<HomeStep, null>, StepCard> = {
  transfers: {
    tag: 'home.now',
    title: 'home.step.transfers',
    help: 'home.step.transfersHelp',
  },
  reservations: {
    tag: 'home.now',
    title: 'home.step.reservations',
    help: 'home.step.reservationsHelp',
  },
  draft: { tag: 'checklist.next', title: 'checklist.draft', help: 'checklist.draftHelp' },
  roles: { tag: 'checklist.next', title: 'checklist.roles', help: 'home.step.rolesHelp' },
};

/**
 * The open league on the start page: the user's team, what to do now, and the latest round.
 * Reads the league table, the latest round (2 docs, once per visit) and the user's own team.
 * Made anew for each league. Content goes at the end, once the rest has its place.
 */
@Component({
  selector: 'app-league-home',
  imports: [RouterLink, TranslatePipe, Message, PlayerLink, PointsPipe, HomeField],
  templateUrl: './league-home.html',
  styleUrl: './league-home.scss',
})
export class LeagueHome {
  private readonly auth = inject(AuthService);
  private readonly points = inject(PointsService);
  private readonly pool = inject(PlayerPoolService);
  private readonly seen = inject(SeenRounds);
  protected readonly teams = inject(FantasyTeamService);
  protected readonly leagues = inject(LeagueService);

  private readonly league = this.leagues.league()!;
  private readonly uid = this.auth.user()!.uid;

  /** undefined = loading, null = no round published yet. Shown at once if read before. */
  protected readonly standings = signal(this.points.lastStandings(this.league.id));
  protected readonly error = signal(false);
  private readonly roundData = signal<{
    points: RoundPoints | null;
    scores: RoundScores | null;
  } | null>(null);
  protected readonly bestError = signal(false);
  private readonly settled = signal(false);
  private readonly waited = signal(false);
  /** What comes below has its place. */
  protected readonly shown = computed(() => this.settled() || this.waited());

  private readonly row = computed(() => this.standings()?.teams.find((r) => r.id === this.uid));
  /** Today's name if the team is read; the table has the name from the last publish. */
  protected readonly team = computed(
    () => this.teams.myTeam() ?? this.row() ?? (this.standings() === undefined ? undefined : null),
  );
  private readonly started = computed(() => !!this.standings()?.rounds.length);
  protected readonly teamCount = computed(() => this.standings()?.teams.length ?? 0);
  protected readonly round = computed(() => lastRound(this.standings() ?? null, this.uid));
  protected readonly roundNumber = computed(() => Math.max(0, ...(this.standings()?.rounds ?? [])));
  protected readonly days = computed(() =>
    this.standings() === undefined || this.started() ? null : daysUntil(this.teams.openingDay()),
  );
  /** Opening day has passed (or is not set), and there are no points to show yet. */
  protected readonly noRounds = computed(
    () => this.standings() !== undefined && !this.started() && this.days() === null,
  );
  protected readonly step = computed(() => {
    if (this.standings() === undefined) return null;
    const step = homeStep({
      team: this.teams.myTeam(),
      transferPhase: this.teams.transferPhase(),
      rostersEditable: this.teams.rostersEditable(),
      started: this.started(),
    });
    return step && STEPS[step];
  });

  /** A place of its own: a round seen here is still new in the table and on My team. */
  private readonly place = `home/${this.league.id}/${this.league.season}`;
  /** A new round is about to be shown: first the numbers as they were before it. */
  private readonly before = computed(
    () => !!this.row() && this.seen.isNew(this.place, this.roundNumber()) && !lessMotion(),
  );
  protected readonly score = computed(() =>
    this.before()
      ? tableBefore(this.standings()!.teams, this.roundNumber()).find((r) => r.id === this.uid)
      : this.row(),
  );
  protected readonly revealing = signal(false);

  protected readonly best = computed(() => {
    const data = this.roundData();
    if (!data?.points) return [];
    const { players } = data.points;
    const names = new Map(this.pool.pool()?.players.map((p) => [p.id, p]));
    const clubs = new Map(this.pool.pool()?.clubs.map((c) => [c.id, c.shortName]));
    return (['batting', 'pitching'] as const).flatMap((kind) =>
      leaderboard(players, kind, 1, (id) => names.get(id)?.name ?? id).map((top) => {
        const club = clubs.get(names.get(top.playerId)?.clubId ?? '');
        return {
          ...top,
          role: (kind === 'batting' ? 'player.batting' : 'player.pitching') as StringKey,
          sub: [club, this.ownerName(data.scores, top.playerId)].filter(Boolean).join(' · '),
        };
      }),
    );
  });

  constructor() {
    void this.load();
    const wait = setTimeout(() => this.waited.set(true), LONGEST_WAIT_MS);
    inject(DestroyRef).onDestroy(() => clearTimeout(wait));
    effect((onCleanup) => {
      if (!this.before()) return;
      const timer = setTimeout(() => this.reveal(), revealDelay());
      onCleanup(() => clearTimeout(timer));
    });
  }

  private reveal(): void {
    this.revealing.set(true);
    this.seen.mark(this.place, this.roundNumber());
    setTimeout(() => this.revealing.set(false), COUNT_MS + 100);
  }

  protected async load(): Promise<void> {
    this.error.set(false);
    try {
      const standings = await this.points.loadStandings(this.league.id);
      const started = !!standings?.rounds.length;
      // During the season the table has the team; the roster matters before it, and the
      // team itself (is there one?) in the transfer window.
      const needsTeam = !started || this.teams.transferPhase() !== 'closed';
      if (needsTeam) await this.teams.loadMine(this.uid, !started);
      this.standings.set(standings);
      if (started) await this.loadBest();
    } catch (err) {
      console.error('Could not load the league for the start page', err);
      this.error.set(true);
    } finally {
      this.settled.set(true);
    }
  }

  /** The latest round's best players, and whose they were. */
  protected async loadBest(): Promise<void> {
    this.bestError.set(false);
    const { id, season } = this.league;
    const round = this.roundNumber();
    try {
      const [points, scores] = await Promise.all([
        this.points.loadRoundPoints(season, round),
        this.points.loadRoundScores(id, season, round),
        this.pool.load(),
      ]);
      this.roundData.set({ points, scores });
    } catch (err) {
      console.error("Could not load the round's best players", err);
      this.bestError.set(true);
    }
  }

  protected moveText(move: number): string {
    const count = Math.abs(move);
    if (count === 1) return t(move > 0 ? 'home.upOne' : 'home.downOne');
    return t(move > 0 ? 'home.up' : 'home.down', { count });
  }

  protected roundText(round: number): string {
    return t('home.pointsInRound', { round });
  }

  private ownerName(scores: RoundScores | null, playerId: string): string {
    const owner = ownerInRound(scores, playerId);
    if (!owner) return t('players.freeAgent');
    if (owner === this.uid) return t('home.mine');
    return this.standings()?.teams.find((r) => r.id === owner)?.name ?? '';
  }
}
