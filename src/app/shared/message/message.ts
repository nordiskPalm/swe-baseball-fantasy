import { Component, input, output } from '@angular/core';
import { StringKey, TranslatePipe } from '../../i18n/strings';
import { SlowLoading } from '../slow-loading/slow-loading';

/** What a page or section says instead of its content: loading, empty or failed. */
@Component({
  selector: 'app-message',
  imports: [TranslatePipe, SlowLoading],
  template: `
    @switch (kind()) {
      @case ('loading') {
        <p class="muted" aria-live="polite">{{ text() | t }}</p>
        <app-slow-loading />
      }
      @case ('empty') {
        <p class="muted">{{ text() | t }}</p>
      }
      @case ('error') {
        <p class="error" role="alert">{{ text() | t }}</p>
      }
    }
    @if (canRetry()) {
      <button type="button" class="btn btn-secondary" (click)="retry.emit()">
        {{ 'players.retry' | t }}
      </button>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--space-4);
      align-items: start;
    }

    p {
      margin: 0;
    }
  `,
})
export class Message {
  readonly kind = input.required<'loading' | 'empty' | 'error'>();
  readonly text = input.required<StringKey>();
  /** Shows "Try again", which emits `retry`. */
  readonly canRetry = input(false);
  readonly retry = output<void>();
}
