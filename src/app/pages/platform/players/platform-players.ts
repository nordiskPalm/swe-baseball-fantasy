import { Component, WritableSignal, inject, signal } from '@angular/core';
import { PlayerPoolService } from '../../../core/player-pool.service';
import { ImportDiff, ParsedImport, diffImport, parseImport } from '../../../core/player-import';
import { Club } from '../../../models/club';
import { Player } from '../../../models/player';
import { StringKey, TranslatePipe } from '../../../i18n/strings';

interface Preview {
  parsed: ParsedImport;
  existing: { clubs: Club[]; players: Player[] };
  diff: ImportDiff;
  /** Every chosen file has rows that can be used. */
  usable: boolean;
  /** Imported: the preview is now the report. */
  applied: boolean;
}

/** Platform admin: imports clubs and players from CSV (preview, apply, then a report). */
@Component({
  selector: 'app-platform-players',
  imports: [TranslatePipe],
  templateUrl: './platform-players.html',
  styleUrl: '../../../shared/admin-card.scss',
})
export class PlatformPlayers {
  private readonly pool = inject(PlayerPoolService);

  protected readonly teamsCsv = signal('');
  protected readonly playersCsv = signal('');
  protected readonly preview = signal<Preview | null>(null);
  protected readonly busy = signal(false);
  protected readonly message = signal<{ key: StringKey; error: boolean } | null>(null);

  protected readonly groups: { key: StringKey; pick: (d: ImportDiff) => Array<Player | Club> }[] = [
    { key: 'admin.import.added', pick: (d) => d.added },
    { key: 'admin.import.updated', pick: (d) => d.updated },
    { key: 'admin.import.deactivated', pick: (d) => d.deactivated },
    { key: 'admin.import.clubs', pick: (d) => d.clubsChanged },
  ];

  protected async onFile(event: Event, csv: WritableSignal<string>): Promise<void> {
    const file = (event.target as HTMLInputElement).files?.[0];
    this.setCsv(csv, file ? await file.text() : '');
  }

  protected setCsv(csv: WritableSignal<string>, text: string): void {
    csv.set(text);
    this.preview.set(null);
    this.message.set(null);
  }

  protected async makePreview(): Promise<void> {
    await this.run(async () => {
      const [teams, players] = [this.teamsCsv(), this.playersCsv()];
      const existing = await this.pool.readCollections();
      const parsed = parseImport(teams, players, existing.clubs);
      this.preview.set({
        parsed,
        existing,
        diff: diffImport(existing.clubs, existing.players, parsed),
        usable:
          (!teams.trim() || parsed.clubs.length > 0) &&
          (!players.trim() || parsed.players.length > 0),
        applied: false,
      });
    }, 'players.error');
  }

  protected async apply(): Promise<void> {
    const p = this.preview();
    if (!p?.usable || p.applied) return;
    await this.run(async () => {
      await this.pool.applyImport(p.existing, p.parsed);
      this.preview.set({ ...p, applied: true });
      this.message.set({ key: 'admin.import.done', error: false });
    }, 'admin.import.failed');
  }

  protected hasChanges(d: ImportDiff): boolean {
    return this.groups.some((g) => g.pick(d).length > 0);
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
