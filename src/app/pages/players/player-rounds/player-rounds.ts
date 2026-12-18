import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { PlayerPoolService } from '../../../core/player-pool.service';
import { PlayerGame, playerGames } from '../../../core/points';
import { PointsService } from '../../../core/points.service';
import { statSummary } from '../../../core/stats-import';
import { TranslatePipe } from '../../../i18n/strings';
import { PlayerRoundPoints } from '../../../models/scores';
import { Message } from '../../../shared/message/message';
import { PointsPipe } from '../../../shared/points.pipe';

/**
 * A player's points per round, with the stats of each game when opened (2 reads per game in
 * the round, once per visit). Looks like a team's rounds (`TeamPoints`), with both roles.
 */
@Component({
  selector: 'app-player-rounds',
  imports: [TranslatePipe, DatePipe, Message, PointsPipe],
  templateUrl: './player-rounds.html',
  styleUrls: ['../../../shared/round-list.scss', './player-rounds.scss'],
})
export class PlayerRounds {
  private readonly points = inject(PointsService);
  private readonly pool = inject(PlayerPoolService).pool;

  readonly playerId = input.required<string>();
  readonly season = input.required<number>();
  /** The rounds the player played in, latest first. */
  readonly rounds = input.required<(PlayerRoundPoints & { number: number })[]>();

  protected readonly parts = [
    { key: 'batting', label: 'player.batting' },
    { key: 'pitching', label: 'player.pitching' },
  ] as const;
  protected readonly summary = statSummary;
  private readonly clubs = computed(
    () => new Map((this.pool()?.clubs ?? []).map((c) => [c.id, c.name])),
  );

  /** The opened rounds: undefined = loading, null = failed. */
  protected readonly games = signal<Record<number, PlayerGame[] | null | undefined>>({});
  protected readonly cap = signal<number | null>(null);

  constructor() {
    effect(() => {
      this.playerId();
      untracked(() => this.games.set({}));
    });
  }

  /** Reads the stats of a round's games when it is opened. */
  protected async open(round: number, isOpen: boolean): Promise<void> {
    if (!isOpen || this.games()[round]) return;
    const id = this.playerId();
    const set = (games: PlayerGame[] | null | undefined) => {
      if (id === this.playerId()) this.games.update((g) => ({ ...g, [round]: games }));
    };
    set(undefined);
    try {
      const [games, scoring] = await Promise.all([
        this.points.loadRoundGames(this.season(), round),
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
}
