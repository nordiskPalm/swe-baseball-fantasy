import { DatePipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { FantasyTeamService } from '../../../core/fantasy-team.service';
import { ROSTER_LOCKS, RosterLock } from '../../../models/season';
import { StringKey, TranslatePipe } from '../../../i18n/strings';

/**
 * Season settings: when rosters (draft picks and roles) can change. Uses the
 * `config/season` doc that the draft board already loads.
 */
@Component({
  selector: 'app-season',
  imports: [TranslatePipe, DatePipe],
  templateUrl: './season.html',
  styleUrl: './season.scss',
})
export class Season {
  protected readonly teams = inject(FantasyTeamService);

  protected readonly options: { value: RosterLock; label: StringKey; help: StringKey }[] =
    ROSTER_LOCKS.map((value) => ({
      value,
      label: `admin.season.lock.${value}` as StringKey,
      help: `admin.season.lock.${value}Help` as StringKey,
    }));
  protected readonly busy = signal(false);
  protected readonly message = signal<{ key: StringKey; error: boolean } | null>(null);

  protected async choose(lock: RosterLock): Promise<void> {
    const previous = this.teams.rosterLock();
    if (lock === previous) return;
    this.busy.set(true);
    this.message.set(null);
    this.teams.rosterLock.set(lock);
    try {
      await this.teams.setRosterLock(lock);
      this.message.set({ key: 'admin.season.saved', error: false });
    } catch (err) {
      console.error('Saving the roster lock failed', err);
      this.teams.rosterLock.set(previous);
      this.message.set({ key: 'admin.season.failed', error: true });
    } finally {
      this.busy.set(false);
    }
  }
}
