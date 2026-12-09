import { DatePipe } from '@angular/common';
import { Component, effect, inject, signal, untracked } from '@angular/core';
import { FantasyTeamService, SeasonSettings } from '../../../core/fantasy-team.service';
import { parseTransferRound } from '../../../core/season';
import { ROSTER_LOCKS, RosterLock, TRANSFER_WINDOWS, TransferWindow } from '../../../models/season';
import { StringKey, TranslatePipe } from '../../../i18n/strings';

interface Option<T> {
  value: T;
  label: StringKey;
  help: StringKey;
}

/**
 * Season settings: when rosters (draft picks and roles) can change, the transfer window
 * and the round transfers count from. Uses the `config/season` doc that the draft board
 * already loads. Per league from Milestone 4.
 */
@Component({
  selector: 'app-season',
  imports: [TranslatePipe, DatePipe],
  templateUrl: './season.html',
  styleUrl: './season.scss',
})
export class Season {
  protected readonly teams = inject(FantasyTeamService);

  protected readonly lockOptions: Option<RosterLock>[] = ROSTER_LOCKS.map((value) => ({
    value,
    label: `admin.season.lock.${value}` as StringKey,
    help: `admin.season.lock.${value}Help` as StringKey,
  }));
  protected readonly windowOptions: Option<TransferWindow>[] = TRANSFER_WINDOWS.map((value) => ({
    value,
    label: `admin.season.window.${value}` as StringKey,
    help: `admin.season.window.${value}Help` as StringKey,
  }));
  protected readonly busy = signal(false);
  protected readonly message = signal<{ key: StringKey; error: boolean } | null>(null);
  /** The round field's text, '' = not set. */
  protected readonly round = signal('');

  constructor() {
    // Show the saved round once the season doc is loaded.
    effect(() => {
      const saved = this.teams.transferRound();
      untracked(() => this.round.set(saved === null ? '' : String(saved)));
    });
  }

  protected chooseLock(rosterLock: RosterLock): Promise<void> {
    if (rosterLock === this.teams.rosterLock()) return Promise.resolve();
    return this.save({ rosterLock });
  }

  protected chooseWindow(transferWindow: TransferWindow): Promise<void> {
    if (transferWindow === this.teams.transferWindow()) return Promise.resolve();
    return this.save({ transferWindow });
  }

  /** A whole round number from 1, or empty to clear it. */
  protected roundValid(): boolean {
    const text = this.round().trim();
    return text === '' || parseTransferRound(Number(text)) !== null;
  }

  protected roundChanged(): boolean {
    const text = this.round().trim();
    const value = text === '' ? null : Number(text);
    return value !== this.teams.transferRound();
  }

  protected saveRound(event: Event): Promise<void> {
    event.preventDefault();
    if (!this.roundValid() || !this.roundChanged()) return Promise.resolve();
    const text = this.round().trim();
    return this.save({ transferRound: text === '' ? null : Number(text) });
  }

  protected value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  private async save(settings: SeasonSettings): Promise<void> {
    this.busy.set(true);
    this.message.set(null);
    try {
      await this.teams.setSeasonSettings(settings);
      this.message.set({ key: 'admin.season.saved', error: false });
    } catch (err) {
      console.error('Saving the season settings failed', err);
      this.message.set({ key: 'admin.season.failed', error: true });
    } finally {
      this.busy.set(false);
    }
  }
}
