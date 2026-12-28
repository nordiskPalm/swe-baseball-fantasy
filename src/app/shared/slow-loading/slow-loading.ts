import { Component, DestroyRef, inject, signal } from '@angular/core';
import { PAGE_RELOAD } from '../../core/app-update';
import { UnsavedChanges } from '../../core/unsaved-changes';
import { TranslatePipe } from '../../i18n/strings';

/** Longer than a normal start on a slow phone. */
export const SLOW_MS = 8000;

/**
 * Part of what a page shows while it loads: after a while, a button to try again. It
 * restarts the page, since a read that hangs waits on a connection that new reads would use
 * too. Not while something is unsaved, which a restart would lose.
 */
@Component({
  selector: 'app-slow-loading',
  imports: [TranslatePipe],
  template: `
    <div role="status">
      @if (slow() && !unsaved.any()) {
        <p class="appear">{{ 'app.slow' | t }}</p>
      }
    </div>
    @if (slow() && !unsaved.any()) {
      <button type="button" class="btn btn-secondary appear" (click)="reload()">
        {{ 'players.retry' | t }}
      </button>
    }
  `,
  styles: `
    :host {
      display: block;
    }

    /* Nothing to show yet: takes no room, not even a gap in the page's column. */
    :host:not(:has(button)) {
      position: absolute;
    }

    p {
      margin: var(--space-4) 0;
    }
  `,
})
export class SlowLoading {
  protected readonly unsaved = inject(UnsavedChanges);
  protected readonly reload = inject(PAGE_RELOAD);
  protected readonly slow = signal(false);

  constructor() {
    const timer = setTimeout(() => this.slow.set(true), SLOW_MS);
    inject(DestroyRef).onDestroy(() => clearTimeout(timer));
  }
}
