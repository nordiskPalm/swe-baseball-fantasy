import { Component, inject, signal } from '@angular/core';
import { PlayerPoolService } from '../../core/player-pool.service';
import { ImportDiff, ParsedImport, diffImport, parsePlayerCsv } from '../../core/player-import';
import { Club } from '../../models/club';
import { Player } from '../../models/player';
import { StringKey, TranslatePipe } from '../../i18n/strings';
import { Draft } from './draft/draft';
import { Season } from './season/season';
import { Transfers } from './transfers/transfers';

interface Preview {
  parsed: ParsedImport;
  existing: { clubs: Club[]; players: Player[] };
  diff: ImportDiff;
}

@Component({
  selector: 'app-admin',
  imports: [TranslatePipe, Draft, Season, Transfers],
  templateUrl: './admin.html',
  styleUrl: './admin.scss',
})
export class Admin {
  private readonly pool = inject(PlayerPoolService);

  protected readonly csv = signal('');
  protected readonly preview = signal<Preview | null>(null);
  protected readonly busy = signal(false);
  protected readonly message = signal<{ key: StringKey; error: boolean } | null>(null);

  protected readonly groups: { key: StringKey; pick: (d: ImportDiff) => Array<Player | Club> }[] = [
    { key: 'admin.import.added', pick: (d) => d.added },
    { key: 'admin.import.updated', pick: (d) => d.updated },
    { key: 'admin.import.deactivated', pick: (d) => d.deactivated },
    { key: 'admin.import.clubs', pick: (d) => d.clubsChanged },
  ];

  protected async onFile(event: Event): Promise<void> {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (file) {
      this.setCsv(await file.text());
    }
  }

  protected setCsv(text: string): void {
    this.csv.set(text);
    this.preview.set(null);
    this.message.set(null);
  }

  protected async makePreview(): Promise<void> {
    await this.run(async () => {
      const parsed = parsePlayerCsv(this.csv());
      const existing = await this.pool.readCollections();
      this.preview.set({
        parsed,
        existing,
        diff: diffImport(existing.clubs, existing.players, parsed),
      });
    }, 'players.error');
  }

  protected async apply(): Promise<void> {
    const p = this.preview();
    if (!p) return;
    await this.run(async () => {
      await this.pool.applyImport(p.existing, p.parsed);
      this.preview.set(null);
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
