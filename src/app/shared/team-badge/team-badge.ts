import { Component, computed, input } from '@angular/core';
import { TeamLogo, isTeamLogo } from '../../core/team-logo';
import { TeamLogoImage } from '../team-logo/team-logo';

/**
 * A fantasy team's logo, or its three letters in a circle if it has none. Decoration: show the
 * name next to it.
 */
@Component({
  selector: 'app-team-badge',
  imports: [TeamLogoImage],
  template: `@if (shown(); as logo) {
      <app-team-logo [logo]="logo" />
    } @else {
      {{ code() }}
    }`,
  host: { 'aria-hidden': 'true', '[class.large]': 'large()', '[class.letters]': '!shown()' },
  styles: `
    :host {
      display: grid;
      flex: none;
      place-items: center;
      width: 44px;
      height: 44px;
    }

    app-team-logo {
      width: 100%;
    }

    :host(.letters) {
      color: var(--color-on-primary);
      /* Larger text would not fit the circle, and the name is next to it. */
      font-size: min(var(--text-sm), var(--space-4));
      font-weight: var(--font-bold);
      background: var(--color-primary);
      border-radius: 50%;
    }

    :host(.large) {
      width: 72px;
      height: 72px;
    }

    :host(.large.letters) {
      color: var(--color-primary);
      font-size: min(var(--text-xl), var(--space-6));
      letter-spacing: -0.02em;
      background: var(--color-background);
      border: 4px solid var(--color-accent);
    }
  `,
})
export class TeamBadge {
  readonly code = input.required<string>();
  readonly logo = input<TeamLogo | null>();
  /** For the blue field. */
  readonly large = input(false);
  /** Not a logo this version doesn't know. */
  protected readonly shown = computed(() => {
    const logo = this.logo();
    return isTeamLogo(logo) ? logo : null;
  });
}
