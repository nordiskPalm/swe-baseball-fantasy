import { Component, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { FantasyTeamService } from '../../core/fantasy-team.service';
import { LeagueService } from '../../core/league.service';
import { TeamWithId } from '../../core/roster';
import { TeamBadge } from '../../shared/team-badge/team-badge';
import { TranslatePipe } from '../../i18n/strings';
import { RosterList } from '../../shared/roster-list/roster-list';
import { TeamPoints } from '../../shared/team-points/team-points';

/** One team, read-only. From the cached team list, or 1 read. */
@Component({
  selector: 'app-team-detail',
  imports: [TeamBadge, TranslatePipe, RouterLink, RosterList, TeamPoints],
  templateUrl: './team-detail.html',
  styleUrl: './team-detail.scss',
})
export class TeamDetail {
  private readonly teamService = inject(FantasyTeamService);
  protected readonly auth = inject(AuthService);
  protected readonly leagues = inject(LeagueService);

  /** Route param, bound by `withComponentInputBinding()`. */
  readonly id = input.required<string>();

  /** Known if the season was read (e.g. via the team list); else not shown. */
  protected readonly transferRound = this.teamService.transferRound;
  protected readonly error = signal(false);
  /** undefined = loading, null = not found. */
  protected readonly team = signal<TeamWithId | null | undefined>(undefined);

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.load(id));
    });
  }

  protected async load(id = this.id()): Promise<void> {
    this.error.set(false);
    this.team.set(undefined);
    try {
      const team = await this.teamService.loadTeam(id);
      if (id === this.id()) this.team.set(team);
    } catch (err) {
      console.error('Could not load the team', err);
      this.error.set(true);
    }
  }
}
