import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { FantasyTeamService } from '../../core/fantasy-team.service';
import { LeagueService } from '../../core/league.service';
import { RosterStatus, TeamWithId, currentRoster, rosterStatus } from '../../core/roster';
import { StringKey, TranslatePipe } from '../../i18n/strings';
import { ListLoading } from '../../shared/list-loading/list-loading';
import { Message } from '../../shared/message/message';
import { TeamBadge } from '../../shared/team-badge/team-badge';

const STATUS: Record<RosterStatus, StringKey> = {
  empty: 'teams.status.empty',
  rolesMissing: 'teams.status.rolesMissing',
  complete: 'teams.status.complete',
};

/** All fantasy teams in the league. 1 read per team, cached for the team pages. */
@Component({
  selector: 'app-teams',
  imports: [ListLoading, Message, TeamBadge, TranslatePipe, RouterLink],
  templateUrl: './teams.html',
  styleUrl: './teams.scss',
})
export class Teams {
  private readonly teamService = inject(FantasyTeamService);
  protected readonly auth = inject(AuthService);
  protected readonly leagues = inject(LeagueService);

  protected readonly teams = this.teamService.allTeams;
  protected readonly error = signal(false);
  /** Status of the roster that counts now (after transfers, if any). */
  protected readonly status = (t: TeamWithId) => STATUS[rosterStatus(currentRoster(t))];

  constructor() {
    if (!this.teams()) void this.load();
  }

  protected async load(): Promise<void> {
    this.error.set(false);
    try {
      await this.teamService.loadAll();
    } catch (err) {
      console.error('Could not load the teams', err);
      this.error.set(true);
    }
  }
}
