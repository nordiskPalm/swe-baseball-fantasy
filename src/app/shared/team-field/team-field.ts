import { Component, ElementRef, effect, input, viewChild } from '@angular/core';
import { flyBall } from '../../core/motion';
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
  styleUrls: ['../blue-field.scss', './team-field.scss'],
  host: { class: 'on-primary' },
})
export class TeamField {
  readonly team = input.required<TeamInfo>();
  /** The team's row in the league table, from `TeamPoints`, which reads it. */
  readonly score = input<StandingsRow>();
  readonly teamCount = input(0);
  /** A new round comes in: the numbers move to their new values. */
  readonly animate = input(false);
  /** The user's team took the lead: a ball flies across the field. */
  readonly ball = input(false);
  private readonly flying = viewChild<ElementRef<HTMLElement>>('flying');

  constructor() {
    effect(() => {
      const ball = this.flying()?.nativeElement;
      if (ball) flyBall(ball);
    });
  }
}
