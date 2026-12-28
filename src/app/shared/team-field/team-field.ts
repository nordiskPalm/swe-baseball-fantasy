import { Component, input } from '@angular/core';
import { TranslatePipe } from '../../i18n/strings';
import { TeamInfo } from '../../models/fantasy-team';
import { StandingsRow } from '../../models/scores';
import { CountUp } from '../count-up/count-up';
import { TeamBadge } from '../team-badge/team-badge';

/**
 * The blue field at the top of a team's page: who it is, and how it is doing once a round
 * is published. Content (a back link) goes above the name.
 */
@Component({
  selector: 'app-team-field',
  imports: [TranslatePipe, CountUp, TeamBadge],
  templateUrl: './team-field.html',
  styleUrl: './team-field.scss',
  host: { class: 'on-primary' },
})
export class TeamField {
  readonly team = input.required<TeamInfo>();
  /** The team's row in the league table, from `TeamPoints`, which reads it. */
  readonly score = input<StandingsRow>();
  readonly teamCount = input(0);
  /** A new round comes in: the numbers move to their new values. */
  readonly animate = input(false);
}
