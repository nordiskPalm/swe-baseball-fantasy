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
      font-weight: var(--font-bold);
      background: var(--color-primary);
      border-radius: 50%;
    }

    :host(.large) {
      width: 72px;
      height: 72px;
      font-size: var(--text-xl);
    }
  `,
})
export class TeamBadge {
  readonly code = input.required<string>();
  readonly large = input(false);
}
