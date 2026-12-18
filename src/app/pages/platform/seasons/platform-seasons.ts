import { Component, inject, signal } from '@angular/core';
import { PlatformService } from '../../../core/platform.service';
import { fromDateTimeLocal, parseSeasonYear, toDateTimeLocal } from '../../../core/season';
import { StringKey, TranslatePipe, t } from '../../../i18n/strings';
import { SeasonInfo } from '../../../models/season';
import { Message } from '../../../shared/message/message';

/** A season with the text in its opening day field. */
interface Row extends SeasonInfo {
  text: string;
}

/** Platform admin: the seasons and their opening days, shared by all leagues. */
@Component({
  selector: 'app-platform-seasons',
  imports: [TranslatePipe, Message],
  templateUrl: './platform-seasons.html',
  styleUrl: '../../../shared/admin-card.scss',
})
export class PlatformSeasons {
  private readonly platform = inject(PlatformService);

  /** null = not loaded. */
  protected readonly seasons = signal<Row[] | null>(null);
  protected readonly newYear = signal('');
  protected readonly busy = signal(false);
  protected readonly message = signal<{ key: StringKey; error: boolean } | null>(null);

  constructor() {
    void this.load();
  }

  protected load(): Promise<void> {
    return this.run(async () => {
      const seasons = await this.platform.loadSeasons();
      this.seasons.set(seasons.map((s) => ({ ...s, text: toDateTimeLocal(s.openingDay) })));
    }, 'platform.seasons.loadError');
  }

  protected setText(year: number, text: string): void {
    this.patch(year, { text });
  }

  protected changed(s: Row): boolean {
    return s.text !== toDateTimeLocal(s.openingDay);
  }

  /** Saves the opening day; an empty field clears it. */
  protected async save(event: Event, s: Row): Promise<void> {
    event.preventDefault();
    if (!this.changed(s) || !confirm(`${s.year}: ${t('platform.seasons.confirmSave')}`)) return;
    const openingDay = fromDateTimeLocal(s.text);
    await this.run(async () => {
      await this.platform.saveSeason({ year: s.year, openingDay });
      this.patch(s.year, { openingDay, text: toDateTimeLocal(openingDay) });
      this.message.set({ key: 'platform.seasons.saved', error: false });
    }, 'platform.seasons.saveError');
  }

  /** The year to add, or null if it isn't a year or already exists. */
  protected yearToAdd(): number | null {
    const year = parseSeasonYear(this.newYear());
    return year !== null && !this.seasons()?.some((s) => s.year === year) ? year : null;
  }

  protected async add(event: Event): Promise<void> {
    event.preventDefault();
    const year = this.yearToAdd();
    if (year === null || !confirm(`${year}: ${t('platform.seasons.confirmAdd')}`)) return;
    await this.run(async () => {
      await this.platform.saveSeason({ year, openingDay: null });
      this.seasons.update((list) =>
        [...(list ?? []), { year, openingDay: null, text: '' }].sort((a, b) => b.year - a.year),
      );
      this.newYear.set('');
      this.message.set({ key: 'platform.seasons.saved', error: false });
    }, 'platform.seasons.saveError');
  }

  protected value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  private patch(year: number, patch: Partial<Row>): void {
    this.seasons.update(
      (list) => list?.map((s) => (s.year === year ? { ...s, ...patch } : s)) ?? null,
    );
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
