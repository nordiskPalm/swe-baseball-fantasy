import { Component, input } from '@angular/core';
import { TranslatePipe } from '../../i18n/strings';
import { PlayerRoundPoints } from '../../models/scores';
import { PointsPipe } from '../../shared/points.pipe';

/**
 * The blue field at the top of a player's page, like a team's: the name, `about` under it,
 * and the points once there are any. Content (a back link) goes above the name.
 */
@Component({
  selector: 'app-player-field',
  imports: [TranslatePipe, PointsPipe],
  template: `
    <ng-content />
    <div class="inner">
      <div class="names">
        <h1>{{ name() }}</h1>
        <p>{{ about() }}</p>
      </div>
      @if (total(); as sum) {
        <dl>
          <div>
            <dt>{{ 'player.batting' | t }}</dt>
            <dd>{{ sum.batting | points }}</dd>
          </div>
          <div>
            <dt>{{ 'player.pitching' | t }}</dt>
            <dd>{{ sum.pitching | points }}</dd>
          </div>
          <div>
            <dt>{{ 'standings.games' | t }}</dt>
            <dd>{{ sum.games }}</dd>
          </div>
        </dl>
      }
    </div>
  `,
  styleUrl: '../../shared/team-field/team-field.scss',
  host: { class: 'on-primary' },
})
export class PlayerField {
  readonly name = input.required<string>();
  readonly about = input.required<string>();
  /** The season's points; undefined = none yet. */
  readonly total = input<PlayerRoundPoints>();
}
