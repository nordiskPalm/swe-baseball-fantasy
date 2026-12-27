import { Injectable } from '@angular/core';

/** At most this long after the start, the splash goes even if the page is still loading. */
const LONGEST_MS = 1000;

/** Longer than the whole motion in index.html (760 ms), if its end is never reported. */
const REMOVE_MS = 1100;

/**
 * The splash of the app on the home screen (`#splash` in index.html): the same picture as
 * iPhone's launch image, so the start does not blink. The logo slides up and the white fades
 * when the first page has what it shows, at the latest one second after the start.
 */
@Injectable({ providedIn: 'root' })
export class Splash {
  private gone = false;

  constructor() {
    setTimeout(() => this.done(), Math.max(0, LONGEST_MS - performance.now()));
  }

  /** The first page is ready. Called again later, it does nothing. */
  done(): void {
    if (this.gone) return;
    this.gone = true;
    const el = document.getElementById('splash');
    if (!el) return;
    // The logo's slide ends first, and its event comes here too: wait for the white.
    el.addEventListener('transitionend', (e) => {
      if (e.target === el) el.remove();
    });
    setTimeout(() => el.remove(), REMOVE_MS); // If no transition runs (reduced motion, hidden tab).
    el.classList.add('out');
  }
}
