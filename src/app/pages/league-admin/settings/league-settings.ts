import { Component, effect, inject, signal, untracked } from '@angular/core';
import { LeagueService } from '../../../core/league.service';
import { LEAGUE_NAME_MAX, normalizeLeagueName, validMaxTeams } from '../../../models/league';
import { StringKey, TranslatePipe } from '../../../i18n/strings';

/** League admin: the league's name, its team cap and a new join code. */
@Component({
  selector: 'app-league-settings',
  imports: [TranslatePipe],
  templateUrl: './league-settings.html',
  styleUrl: '../../../shared/admin-card.scss',
})
export class LeagueSettingsCard {
  protected readonly leagues = inject(LeagueService);

  protected readonly nameMax = LEAGUE_NAME_MAX;
  protected readonly name = signal('');
  protected readonly maxTeams = signal('');
  protected readonly busy = signal(false);
  protected readonly message = signal<{ key: StringKey; error: boolean } | null>(null);

  constructor() {
    // Show the saved values once the league is loaded (and after saving).
    effect(() => {
      const l = this.leagues.league();
      untracked(() => {
        this.name.set(l?.name ?? '');
        this.maxTeams.set(l ? String(l.settings.maxTeams) : '');
      });
    });
  }

  protected nameChanged(): boolean {
    const name = normalizeLeagueName(this.name());
    return !!name && name !== this.leagues.league()?.name;
  }

  protected maxValid(): boolean {
    return validMaxTeams(Number(this.maxTeams()), this.leagues.league()?.teamCount ?? 0);
  }

  protected maxChanged(): boolean {
    return Number(this.maxTeams()) !== this.leagues.league()?.settings.maxTeams;
  }

  protected saveName(event: Event): Promise<void> {
    event.preventDefault();
    if (!this.nameChanged()) return Promise.resolve();
    return this.run(() => this.leagues.rename(normalizeLeagueName(this.name())));
  }

  protected saveMax(event: Event): Promise<void> {
    event.preventDefault();
    if (!this.maxValid() || !this.maxChanged()) return Promise.resolve();
    return this.run(() => this.leagues.updateSettings({ maxTeams: Number(this.maxTeams()) }));
  }

  protected newCode(): Promise<void> {
    return this.run(() => this.leagues.newJoinCode(), 'leagueSettings.newCodeDone');
  }

  private async run(
    work: () => Promise<void>,
    done: StringKey = 'leagueSettings.saved',
  ): Promise<void> {
    this.busy.set(true);
    this.message.set(null);
    try {
      await work();
      this.message.set({ key: done, error: false });
    } catch (err) {
      console.error('Saving the league failed', err);
      this.message.set({ key: 'leagueSettings.failed', error: true });
    } finally {
      this.busy.set(false);
    }
  }
}
