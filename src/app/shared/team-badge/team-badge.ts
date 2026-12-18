import { Component, input } from '@angular/core';

/** A fantasy team's round badge with its three letters. Decoration: show the name next to it. */
@Component({
  selector: 'app-team-badge',
  template: `{{ code() }}`,
  host: { 'aria-hidden': 'true', '[class.large]': 'large()' },
  styles: `
    :host {
      display: grid;
      flex: none;
      place-items: center;
      width: 44px;
      height: 44px;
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
  /** For the blue field. */
  readonly large = input(false);
}
