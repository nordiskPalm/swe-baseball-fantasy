import { Injectable, signal } from '@angular/core';

/**
 * Motion started from code, for what CSS can't do: numbers that count and rows that change
 * places. Times in ms and curves follow the motion tokens in tokens.css.
 */
export const COUNT_MS = 700;
/** Before a new round is shown: the page has just come in, and the old points are read. */
const REVEAL_DELAY_MS = 500;
/** The splash's motion in index.html, on top of that when the app opens. */
const SPLASH_MS = 760;

const EASE_MOVE = 'cubic-bezier(0.2, 0, 0, 1)';
const EASE_POP = 'cubic-bezier(0.34, 1.4, 0.64, 1)';

/** The user prefers less motion, or the browser can't animate from code: show the end result. */
export function lessMotion(): boolean {
  return (
    typeof Element.prototype.animate !== 'function' ||
    typeof matchMedia !== 'function' ||
    matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/** How long to wait before a new round is shown. */
export function revealDelay(): number {
  const splash = document.getElementById('splash');
  const covered = !!splash && getComputedStyle(splash).display !== 'none';
  return REVEAL_DELAY_MS + (covered ? SPLASH_MS : 0);
}

/** Where each row is on the screen, before a change. */
export function rowTops(body: HTMLTableSectionElement): Map<Element, number> {
  return new Map([...body.rows].map((row) => [row, row.getBoundingClientRect().top]));
}

/**
 * After a change: the rows glide from where they were. Those on their way up have the class
 * `climbs` meanwhile, to pass in front of the others.
 */
export function glideRows(
  body: HTMLTableSectionElement,
  before: Map<Element, number>,
  { duration = 280, delay = 0 } = {},
): void {
  if (lessMotion()) return;
  // All are measured before any is moved.
  const moved = [...body.rows].map((row) => ({
    row,
    by: (before.get(row) ?? NaN) - row.getBoundingClientRect().top,
  }));
  for (const { row, by } of moved) {
    if (!by) continue; // Not moved (0), or new (NaN).
    const glide = row.animate([{ transform: `translateY(${by}px)` }, { transform: 'none' }], {
      ...{ duration, delay, easing: EASE_MOVE, fill: 'backwards' },
    });
    if (by < 0) continue;
    row.classList.add('climbs');
    glide.onfinish = glide.oncancel = () => row.classList.remove('climbs');
  }
}

/** The elements pop in, one after another. */
export function popIn(elements: Iterable<Element>, delay = 0): void {
  if (lessMotion()) return;
  [...elements].forEach((el, i) =>
    el.animate(
      [
        { opacity: 0, transform: 'scale(0.3)' },
        { opacity: 1, transform: 'none' },
      ],
      {
        ...{ duration: 200, delay: delay + i * 30, easing: EASE_POP, fill: 'backwards' },
      },
    ),
  );
}

const SEEN_KEY = 'seenRounds';

function readSeen(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(SEEN_KEY) ?? '{}') ?? {};
  } catch {
    return {};
  }
}

/** The latest round shown on this device, by place: a new round is revealed once in each. */
@Injectable({ providedIn: 'root' })
export class SeenRounds {
  private readonly seen = signal(readSeen());

  /** `place` says where, e.g. a league's table in a season. */
  isNew(place: string, round: number): boolean {
    return round > (this.seen()[place] ?? 0);
  }

  mark(place: string, round: number): void {
    // Read again: another tab may have saved since.
    const seen = { ...readSeen(), ...this.seen(), [place]: round };
    this.seen.set(seen);
    try {
      localStorage.setItem(SEEN_KEY, JSON.stringify(seen));
    } catch {
      // Storage can be blocked: the round is then only remembered until a reload.
    }
  }
}
