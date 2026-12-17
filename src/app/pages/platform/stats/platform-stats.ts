import { Component, computed, inject, signal } from '@angular/core';
import { PlayerPoolService } from '../../../core/player-pool.service';
import { ParsedStats, STAT_COLUMNS, parseStatsCsv } from '../../../core/stats-import';
import { StringKey, TranslatePipe } from '../../../i18n/strings';

/**
 * Platform admin: checks one game's stats CSV. Saving comes with the data model for
 * rounds and games (Milestone 6).
 */
@Component({
  selector: 'app-platform-stats',
  imports: [TranslatePipe],
  templateUrl: './platform-stats.html',
  styleUrls: ['../../../shared/admin-card.scss', './platform-stats.scss'],
})
export class PlatformStats {
  private readonly pool = inject(PlayerPoolService);

  protected readonly columns = STAT_COLUMNS;
  protected readonly csv = signal('');
  protected readonly preview = signal<ParsedStats | null>(null);
  protected readonly busy = signal(false);
  protected readonly message = signal<{ key: StringKey; error: boolean } | null>(null);

  protected readonly playerNames = computed(
    () => new Map((this.pool.pool()?.players ?? []).map((p) => [p.id, p.name])),
  );

  protected async onFile(event: Event): Promise<void> {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (file) this.setCsv(await file.text());
  }

  protected setCsv(text: string): void {
    this.csv.set(text);
    this.preview.set(null);
    this.message.set(null);
  }

  /** Costs 1 read: the player list, read again so it is up to date. */
  protected async makePreview(): Promise<void> {
    this.busy.set(true);
    this.message.set(null);
    try {
      this.preview.set(parseStatsCsv(this.csv(), await this.pool.load(true)));
    } catch (err) {
      console.error(err);
      this.message.set({ key: 'players.error', error: true });
    } finally {
      this.busy.set(false);
    }
  }

  protected hits(b: ParsedStats['lines'][number]['batting']): number {
    return b.single + b.double + b.triple + b.homeRun;
  }

  /** 16 outs = `5.1` innings. */
  protected innings(outs: number): string {
    return `${Math.floor(outs / 3)}.${outs % 3}`;
  }
}
