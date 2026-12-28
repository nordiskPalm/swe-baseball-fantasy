import { Component, input } from '@angular/core';
import { StringKey, TranslatePipe } from '../../i18n/strings';
import { SlowLoading } from '../slow-loading/slow-loading';

/**
 * A list on its way: grey rows in the shape of what comes. Only after a moment, so that a
 * fast load doesn't flicker. Screen readers get the text.
 */
@Component({
  selector: 'app-list-loading',
  imports: [TranslatePipe, SlowLoading],
  template: `
    <p class="visually-hidden" aria-live="polite">{{ text() | t }}</p>
    <div class="rows" aria-hidden="true">
      @for (width of widths; track $index) {
        <div class="row">
          <span class="round"></span>
          <span [style.width.%]="width"></span>
          <span class="end"></span>
        </div>
      }
    </div>
    <app-slow-loading />
  `,
  styleUrl: './list-loading.scss',
})
export class ListLoading {
  readonly text = input.required<StringKey>();
  /** Of the names, in %: not all as long. */
  protected readonly widths = [46, 36, 52, 41, 48, 34, 44];
}
