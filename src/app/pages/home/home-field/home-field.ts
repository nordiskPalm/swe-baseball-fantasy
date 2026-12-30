import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../core/auth.service';
import { firstName } from '../../../core/home';
import { LongDatePipe, TranslatePipe, t } from '../../../i18n/strings';
import { TeamInfo } from '../../../models/fantasy-team';
import { StandingsRow } from '../../../models/scores';
import { CountUp } from '../../../shared/count-up/count-up';
import { TeamBadge } from '../../../shared/team-badge/team-badge';

/** The blue field at the top of the start page: a greeting, and the user's team. */
@Component({
  selector: 'app-home-field',
  imports: [RouterLink, TranslatePipe, LongDatePipe, CountUp, TeamBadge],
  templateUrl: './home-field.html',
  styleUrls: ['../../../shared/blue-field.scss', './home-field.scss'],
  host: { class: 'on-primary' },
})
export class HomeField {
  private readonly user = inject(AuthService).user;

  /** null = none in this league, undefined = not known yet. */
  readonly team = input<Pick<TeamInfo, 'name' | 'shortName' | 'logo'> | null>();
  readonly teamLink = input<string[]>([]);
  readonly league = input('');
  /** The team's row in the league table, once a round is published. */
  readonly score = input<StandingsRow>();
  readonly teamCount = input(0);
  /** A new round comes in: the numbers move to their new values. */
  readonly animate = input(false);
  /** Days until opening day, before the season. */
  readonly days = input<number | null>(null);
  readonly openingDay = input<number | null>(null);

  protected readonly greeting = computed(() => {
    const name = firstName(this.user()?.displayName);
    return name ? t('home.hello', { name }) : t('home.title');
  });
}
