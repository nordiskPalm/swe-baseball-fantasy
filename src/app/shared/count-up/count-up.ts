import { Component, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { COUNT_MS, lessMotion } from '../../core/motion';
import { PointsPipe } from '../points.pipe';

/**
 * A number that counts up (or down) to its new value when it changes while `animate` is on.
 * Screen readers get the new value at once.
 */
@Component({
  selector: 'app-count-up',
  imports: [PointsPipe],
  // `textContent`: no spaces around the number.
  template: `
    <span
      [attr.aria-hidden]="counting() === null ? null : 'true'"
      [textContent]="counting() ?? value() | points"
    ></span>
    @if (counting() !== null) {
      <span class="visually-hidden" [textContent]="value() | points"></span>
    }
  `,
})
export class CountUp {
  readonly value = input.required<number>();
  readonly animate = input(false);

  /** The number on the way; null = standing still. */
  protected readonly counting = signal<number | null>(null);
  private last: number | null = null;
  private frame = 0;

  constructor() {
    effect(() => {
      const to = this.value();
      const from = this.last;
      this.last = to;
      cancelAnimationFrame(this.frame);
      const run = from !== null && from !== to && untracked(this.animate) && !lessMotion();
      this.counting.set(run ? from : null);
      if (run) this.count(from, to);
    });
    inject(DestroyRef).onDestroy(() => cancelAnimationFrame(this.frame));
  }

  private count(from: number, to: number): void {
    let start: number | null = null;
    const step = (now: number) => {
      start ??= now;
      const part = Math.min(1, (now - start) / COUNT_MS);
      // Fast first, then slower towards the end.
      this.counting.set(part < 1 ? Math.round(from + (to - from) * (1 - (1 - part) ** 3)) : null);
      if (part < 1) this.frame = requestAnimationFrame(step);
    };
    this.frame = requestAnimationFrame(step);
  }
}
