import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  GameInUseError,
  GameInput,
  GamesService,
  defaultSeason,
} from '../../../core/games.service';
import { PlatformService } from '../../../core/platform.service';
import { PlayerPoolService } from '../../../core/player-pool.service';
import { fromDateTimeLocal, toDateTimeLocal } from '../../../core/season';
import { StringKey, TranslatePipe, t } from '../../../i18n/strings';
import { Game, Round, RoundState, roundState } from '../../../models/game';

/** The round form; `id` null = a new round. */
interface RoundForm {
  id: string | null;
  number: string;
  startDate: string;
  endDate: string;
}

/** The game form; `id` null = a new game. */
interface GameForm {
  id: string | null;
  roundId: string;
  startsAt: string;
  homeClubId: string;
  awayClubId: string;
}

/** Platform admin: the rounds and games of a season. */
@Component({
  selector: 'app-platform-games',
  imports: [TranslatePipe, DatePipe, NgTemplateOutlet, RouterLink],
  templateUrl: './platform-games.html',
  styleUrls: ['../../../shared/admin-card.scss', './platform-games.scss'],
})
export class PlatformGames {
  private readonly platform = inject(PlatformService);
  private readonly service = inject(GamesService);
  private readonly pool = inject(PlayerPoolService);

  /** Years, latest first; null = not loaded. */
  protected readonly seasons = signal<number[] | null>(null);
  protected readonly season = this.service.season;
  protected readonly rounds = signal<Round[] | null>(null);
  protected readonly games = signal<Game[]>([]);
  protected readonly clubs = computed(() => this.pool.pool()?.clubs ?? []);
  private readonly clubNames = computed(() => new Map(this.clubs().map((c) => [c.id, c.name])));

  protected readonly roundForm = signal<RoundForm | null>(null);
  protected readonly gameForm = signal<GameForm | null>(null);
  protected readonly busy = signal(false);
  protected readonly message = signal<{ key: StringKey; error: boolean } | null>(null);

  protected readonly stateLabels: Record<RoundState, StringKey> = {
    unpublished: 'platform.games.state.unpublished',
    published: 'platform.games.state.published',
    changed: 'platform.games.state.changed',
  };
  protected readonly state = roundState;

  constructor() {
    void this.load();
  }

  protected load(): Promise<void> {
    return this.run(async () => {
      const [seasons] = await Promise.all([this.platform.loadSeasons(), this.pool.load()]);
      const years = seasons.map((s) => s.year);
      const chosen = this.season();
      if (chosen === null || !years.includes(chosen)) this.season.set(defaultSeason(years));
      await this.loadSeason();
      this.seasons.set(years);
    }, 'platform.games.loadError');
  }

  protected chooseSeason(text: string): Promise<void> {
    this.season.set(Number(text));
    this.rounds.set(null);
    this.roundForm.set(null);
    this.gameForm.set(null);
    return this.run(() => this.loadSeason(), 'platform.games.loadError');
  }

  protected gamesIn(round: Round): Game[] {
    return this.games().filter((g) => g.roundId === round.id);
  }

  protected clubName(id: string): string {
    return this.clubNames().get(id) ?? id;
  }

  protected newRound(): void {
    const last = this.rounds()?.at(-1);
    this.message.set(null);
    this.gameForm.set(null);
    this.roundForm.set({
      id: null,
      number: String((last?.number ?? 0) + 1),
      startDate: '',
      endDate: '',
    });
  }

  protected editRound({ id, number, startDate, endDate }: Round): void {
    this.message.set(null);
    this.gameForm.set(null);
    this.roundForm.set({ id, number: String(number), startDate, endDate });
  }

  protected setRound(patch: Partial<RoundForm>): void {
    this.roundForm.update((f) => f && { ...f, ...patch });
  }

  protected roundValid(f: RoundForm): boolean {
    const free = f.id !== null || !this.rounds()?.some((r) => r.number === Number(f.number));
    return (
      /^[1-9]\d?$/.test(f.number.trim()) &&
      free &&
      !!f.startDate &&
      !!f.endDate &&
      f.startDate <= f.endDate
    );
  }

  protected async saveRound(event: Event): Promise<void> {
    event.preventDefault();
    const f = this.roundForm();
    const season = this.season();
    if (!f || season === null || !this.roundValid(f)) return;
    const { startDate, endDate } = f;
    await this.change(async () => {
      if (f.id) await this.service.setRoundDates(f.id, startDate, endDate);
      else await this.service.addRound({ season, number: Number(f.number), startDate, endDate });
      this.roundForm.set(null);
    });
  }

  protected async deleteRound(round: Round): Promise<void> {
    const name = `${t('platform.games.round')} ${round.number}`;
    if (!confirm(`${name}: ${t('platform.games.confirmDelete')}`)) return;
    await this.change(() => this.service.deleteRound(round));
  }

  protected newGame(round: Round): void {
    this.message.set(null);
    this.roundForm.set(null);
    this.gameForm.set({
      id: null,
      roundId: round.id,
      startsAt: `${round.startDate}T12:00`,
      homeClubId: '',
      awayClubId: '',
    });
  }

  protected editGame(game: Game): void {
    this.message.set(null);
    this.roundForm.set(null);
    this.gameForm.set({ ...game, startsAt: toDateTimeLocal(game.startsAt) });
  }

  protected setGame(patch: Partial<GameForm>): void {
    this.gameForm.update((f) => f && { ...f, ...patch });
  }

  /** The game to save, or null while the form is incomplete. */
  protected gameInput(f: GameForm): GameInput | null {
    const startsAt = fromDateTimeLocal(f.startsAt);
    const season = this.season();
    const { roundId, homeClubId, awayClubId } = f;
    if (season === null || startsAt === null || !homeClubId || !awayClubId) return null;
    return homeClubId === awayClubId ? null : { season, roundId, startsAt, homeClubId, awayClubId };
  }

  protected async saveGame(event: Event): Promise<void> {
    event.preventDefault();
    const f = this.gameForm();
    const input = f && this.gameInput(f);
    if (!input) return;
    await this.change(async () => {
      if (f.id) await this.service.updateGame(f.id, input);
      else await this.service.addGame(input);
      this.gameForm.set(null);
    });
  }

  protected async deleteGame(game: Game): Promise<void> {
    const name = `${this.clubName(game.homeClubId)} – ${this.clubName(game.awayClubId)}`;
    if (!confirm(`${name}: ${t('platform.games.confirmDelete')}`)) return;
    await this.change(() => this.service.deleteGame(game.id));
  }

  protected value(event: Event): string {
    return (event.target as HTMLInputElement | HTMLSelectElement).value;
  }

  private async loadSeason(): Promise<void> {
    const season = this.season();
    if (season === null) return;
    const { rounds, games } = await this.service.loadSeason(season);
    if (season !== this.season()) return; // Another season was chosen meanwhile.
    this.rounds.set(rounds);
    this.games.set(games);
  }

  /** Saves, then reads the season again so the page shows what is stored. */
  private change(work: () => Promise<unknown>): Promise<void> {
    return this.run(async () => {
      await work();
      await this.loadSeason();
      this.message.set({ key: 'platform.games.saved', error: false });
    }, 'platform.games.saveError');
  }

  private async run(work: () => Promise<void>, errorKey: StringKey): Promise<void> {
    this.busy.set(true);
    this.message.set(null);
    try {
      await work();
    } catch (err) {
      console.error(err);
      const key = err instanceof GameInUseError ? 'platform.games.inUse' : errorKey;
      this.message.set({ key, error: true });
    } finally {
      this.busy.set(false);
    }
  }
}
