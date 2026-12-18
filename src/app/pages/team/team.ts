import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { FantasyTeamService, TeamSaveError } from '../../core/fantasy-team.service';
import { LeagueService } from '../../core/league.service';
import { TeamInfo } from '../../models/fantasy-team';
import { LongDatePipe, StringKey, TranslatePipe } from '../../i18n/strings';
import { Message } from '../../shared/message/message';
import { TeamField } from '../../shared/team-field/team-field';
import { TeamForm } from '../../shared/team-form/team-form';
import { TeamPoints } from '../../shared/team-points/team-points';
import { Checklist } from './checklist/checklist';
import { Roster } from './roster/roster';
import { TeamTransfers } from './transfers/transfers';

@Component({
  selector: 'app-team',
  imports: [
    Message,
    RouterLink,
    TranslatePipe,
    LongDatePipe,
    Checklist,
    Roster,
    TeamTransfers,
    TeamField,
    TeamForm,
    TeamPoints,
  ],
  templateUrl: './team.html',
  styleUrl: './team.scss',
})
export class Team {
  private readonly auth = inject(AuthService);
  protected readonly teams = inject(FantasyTeamService);

  protected readonly leagues = inject(LeagueService);
  protected readonly leagueId = this.leagues.id;

  /** The user's team in this league: a league admin may have none. */
  protected readonly team = this.teams.myTeam;
  protected readonly loadError = signal(false);
  protected readonly editing = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<StringKey | null>(null);
  protected readonly saved = signal(false);

  constructor() {
    void this.load();
  }

  protected get uid(): string {
    return this.auth.user()!.uid; // authGuard guarantees a user.
  }

  protected async load(): Promise<void> {
    this.loadError.set(false);
    try {
      await this.teams.loadMine(this.uid, true);
    } catch (err) {
      console.error('Could not load the team', err);
      this.loadError.set(true);
    }
  }

  protected startEdit(): void {
    this.reset();
    this.editing.set(true);
  }

  protected cancelEdit(): void {
    this.editing.set(false);
    this.reset();
  }

  protected async submit(input: TeamInfo): Promise<void> {
    this.reset();
    this.busy.set(true);
    try {
      await this.teams.update(this.uid, input);
      this.editing.set(false);
      this.saved.set(true);
    } catch (err) {
      this.error.set(err instanceof TeamSaveError ? err.key : 'team.error.generic');
    } finally {
      this.busy.set(false);
    }
  }

  private reset(): void {
    this.error.set(null);
    this.saved.set(false);
  }
}
