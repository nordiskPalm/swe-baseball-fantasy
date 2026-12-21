import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject, input, signal } from '@angular/core';
import { GamesService, defaultSeason } from '../../../core/games.service';
import { PlatformService } from '../../../core/platform.service';
import { PlayerPoolService } from '../../../core/player-pool.service';
import { RolePoints, statPoints } from '../../../core/points';
import { completeScoring } from '../../../core/scoring';
import {
  STAT_COLUMNS,
  StatColumn,
  StatRow,
  StatsFile,
  checkStatRows,
  readStatsCsv,
  toStatRow,
} from '../../../core/stats-import';
import { UnsavedChanges } from '../../../core/unsaved-changes';
import { StringKey, TranslatePipe, t } from '../../../i18n/strings';
import { Game, Round } from '../../../models/game';
import { Scoring } from '../../../models/scoring';
import { Message } from '../../../shared/message/message';
import { PointsPipe } from '../../../shared/points.pipe';

/**
 * Platform admin: the stats of one game, typed or imported from a CSV into the same table.
 * Checked while typing; saving replaces the game's stats.
 */
@Component({
  selector: 'app-platform-stats',
  imports: [TranslatePipe, Message, PointsPipe, DatePipe, NgTemplateOutlet],
  templateUrl: './platform-stats.html',
  styleUrls: ['../../../shared/admin-card.scss', './platform-stats.scss'],
  host: { '(window:beforeunload)': 'beforeUnload($event)' },
})
export class PlatformStats {
  private readonly platform = inject(PlatformService);
  private readonly service = inject(GamesService);
  private readonly pool = inject(PlayerPoolService);

  /** From the link on the games page: `?game=`. */
  readonly game = input<string>();

  protected readonly columns = STAT_COLUMNS;
  /** Years, latest first; null = not loaded. */
  protected readonly seasons = signal<number[] | null>(null);
  protected readonly season = this.service.season;
  protected readonly rounds = signal<Round[]>([]);
  protected readonly games = signal<Game[]>([]);
  protected readonly gameId = signal('');
  protected readonly current = computed(() => this.games().find((g) => g.id === this.gameId()));
  protected readonly scoring = signal<Scoring | null>(null);

  /** The table; null = not loaded. */
  protected readonly rows = signal<StatRow[] | null>(null);
  protected readonly dirty = signal(false);
  protected readonly csv = signal('');
  /** The last file that could not be used, or had warnings. */
  protected readonly file = signal<StatsFile | null>(null);
  protected readonly busy = signal(false);
  protected readonly message = signal<{ key: StringKey; error: boolean } | null>(null);

  private readonly players = computed(() => this.pool.pool()?.players ?? []);
  private readonly playersById = computed(() => new Map(this.players().map((p) => [p.id, p])));
  private readonly clubNames = computed(
    () => new Map((this.pool.pool()?.clubs ?? []).map((c) => [c.id, c])),
  );
  protected readonly clubIds = computed(() => {
    const game = this.current();
    return game ? [game.homeClubId, game.awayClubId] : [];
  });

  protected readonly checked = computed(() =>
    checkStatRows(this.rows() ?? [], this.players(), this.clubIds()),
  );
  /** Points of every row without errors. */
  protected readonly points = computed(() => {
    const scoring = this.scoring();
    const map = new Map<string, RolePoints>();
    if (scoring) {
      for (const line of this.checked().lines) map.set(line.playerId, statPoints(line, scoring));
    }
    return map;
  });
  protected readonly withErrors = computed(
    () => new Set(this.checked().errors.map((e) => e.playerId)),
  );

  /** Players to add, by club: the game's clubs first, then everyone else together. */
  protected readonly candidates = computed(() => {
    const used = new Set(this.rows()?.map((r) => r.playerId));
    const free = this.players().filter((p) => p.active && !used.has(p.id));
    const clubs = this.clubIds().map((id) => ({
      label: this.clubName(id),
      players: free.filter((p) => p.clubId === id),
    }));
    const others = free.filter((p) => !this.clubIds().includes(p.clubId));
    return [...clubs, { label: t('platform.stats.otherClubs'), players: others }].filter(
      (g) => g.players.length,
    );
  });

  constructor() {
    inject(UnsavedChanges).track(() => this.dirty());
    void this.load();
  }

  protected load(): Promise<void> {
    return this.run(async () => {
      const [seasons, scoring] = await Promise.all([
        this.platform.loadSeasons(),
        this.platform.loadScoring(),
        this.pool.load(),
      ]);
      this.scoring.set(completeScoring(scoring));
      const years = seasons.map((s) => s.year);
      const chosen = this.season();
      if (chosen === null || !years.includes(chosen)) this.season.set(defaultSeason(years));
      await this.loadSeason();
      this.seasons.set(years);
      const linked = this.game();
      if (linked && this.games().some((g) => g.id === linked)) await this.openGame(linked);
    }, 'platform.stats.loadError');
  }

  protected async chooseSeason(select: HTMLSelectElement): Promise<void> {
    if (!this.canLeave()) {
      select.value = String(this.season());
      return;
    }
    this.season.set(Number(select.value));
    this.games.set([]);
    this.closeGame();
    await this.run(() => this.loadSeason(), 'platform.stats.loadError');
  }

  protected async chooseGame(select: HTMLSelectElement): Promise<void> {
    if (!this.canLeave()) {
      select.value = this.gameId();
      return;
    }
    const id = select.value;
    this.closeGame();
    if (id) await this.run(() => this.openGame(id), 'platform.stats.loadError');
  }

  protected gamesIn(round: Round): Game[] {
    return this.games().filter((g) => g.roundId === round.id);
  }

  protected clubName(id: string): string {
    return this.clubNames().get(id)?.name ?? id;
  }

  protected playerName(id: string): string {
    return this.playersById().get(id)?.name ?? id;
  }

  protected playerClub(id: string): string {
    const clubId = this.playersById().get(id)?.clubId ?? '';
    return this.clubNames().get(clubId)?.shortName ?? clubId;
  }

  protected setValue(playerId: string, column: StatColumn, event: Event): void {
    const text = (event.target as HTMLInputElement).value;
    this.edit((rows) =>
      rows.map((r) =>
        r.playerId === playerId ? { ...r, values: { ...r.values, [column]: text } } : r,
      ),
    );
  }

  protected addPlayer(select: HTMLSelectElement): void {
    const playerId = select.value;
    select.value = '';
    if (playerId) this.edit((rows) => [...rows, { playerId, values: {} }]);
  }

  protected removePlayer(playerId: string): void {
    this.edit((rows) => rows.filter((r) => r.playerId !== playerId));
  }

  protected async onFile(event: Event): Promise<void> {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (file) this.setCsv(await file.text());
  }

  protected setCsv(text: string): void {
    this.csv.set(text);
    this.file.set(null);
  }

  /** Reads the file into the table, if all its players and columns are known. */
  protected importCsv(): Promise<void> {
    return this.run(async () => {
      const { players } = await this.pool.load(true); // Players may just have been added.
      const file = readStatsCsv(this.csv(), players);
      this.file.set(file);
      if (file.errors.length) return;
      if (this.rows()?.length && !confirm(t('platform.stats.confirmReplace'))) return;
      this.edit(() => file.rows);
      this.csv.set('');
      this.message.set({ key: 'platform.stats.imported', error: false });
    }, 'players.error');
  }

  protected save(): Promise<void> {
    return this.run(async () => {
      const { lines, errors } = this.checked();
      if (errors.length || !lines.length) return;
      await this.service.saveStats(this.gameId(), lines);
      this.saved('played');
      this.message.set({ key: 'platform.stats.done', error: false });
    }, 'platform.stats.saveError');
  }

  protected async deleteStats(): Promise<void> {
    if (!confirm(t('platform.stats.confirmDelete'))) return;
    await this.run(async () => {
      await this.service.removeStats(this.gameId());
      this.rows.set([]);
      this.saved('scheduled');
      this.message.set({ key: 'platform.stats.deleted', error: false });
    }, 'platform.stats.saveError');
  }

  /** Asks before unsaved stats are lost. Also used by the route. */
  canLeave(): boolean {
    return !this.dirty() || confirm(t('platform.stats.confirmLeave'));
  }

  /** The browser asks when the page is closed or reloaded. */
  protected beforeUnload(event: Event): void {
    if (this.dirty()) event.preventDefault();
  }

  private edit(change: (rows: StatRow[]) => StatRow[]): void {
    this.rows.update((rows) => change(rows ?? []));
    this.dirty.set(true);
    this.message.set(null);
  }

  private saved(status: Game['status']): void {
    const id = this.gameId();
    this.dirty.set(false);
    this.file.set(null);
    this.games.update((list) => list.map((g) => (g.id === id ? { ...g, status } : g)));
  }

  private closeGame(): void {
    this.gameId.set('');
    this.rows.set(null);
    this.dirty.set(false);
    this.file.set(null);
    this.csv.set('');
    this.message.set(null);
  }

  private async openGame(id: string): Promise<void> {
    this.gameId.set(id);
    const rows = (await this.service.loadStats(id)).map(toStatRow);
    if (id !== this.gameId()) return; // Another game was chosen meanwhile.
    const key = (r: StatRow) => `${this.playerClub(r.playerId)} ${this.playerName(r.playerId)}`;
    this.rows.set(rows.sort((a, b) => key(a).localeCompare(key(b), 'sv')));
  }

  private async loadSeason(): Promise<void> {
    const season = this.season();
    if (season === null) return;
    const { rounds, games } = await this.service.loadSeason(season);
    if (season !== this.season()) return; // Another season was chosen meanwhile.
    this.rounds.set(rounds);
    this.games.set(games);
  }

  private async run(work: () => Promise<void>, errorKey: StringKey): Promise<void> {
    this.busy.set(true);
    this.message.set(null);
    try {
      await work();
    } catch (err) {
      console.error(err);
      this.message.set({ key: errorKey, error: true });
    } finally {
      this.busy.set(false);
    }
  }
}
