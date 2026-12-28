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

const EASE_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)';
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

/** The element slides in from where another one was, `by` px to the side. */
export function slideFrom(el: Element, by: number, duration = 200): void {
  if (lessMotion() || !by) return;
  el.animate([{ transform: `translateX(${by}px)` }, { transform: 'none' }], {
    ...{ duration, easing: EASE_MOVE },
  });
}

/** A check mark draws itself. Its path needs `pathLength="1"`. */
export function drawCheck(path: Element | null | undefined, delay = 80): void {
  if (lessMotion() || !path) return;
  path.animate(
    [
      { strokeDasharray: '1 1', strokeDashoffset: 1 },
      { strokeDasharray: '1 1', strokeDashoffset: 0 },
    ],
    { duration: 200, delay, easing: EASE_OUT, fill: 'backwards' },
  );
}

/** A step is done: its check draws itself in a yellow ring, and the next step lights up. */
export function stepDone(step: Element, next: Element | null): void {
  if (lessMotion()) return;
  drawCheck(step.querySelector('path'));
  step.querySelector('.ring')?.animate(
    [
      { opacity: 1, transform: 'none' },
      { opacity: 0, transform: 'scale(1.9)' },
    ],
    { duration: 600, delay: 80, easing: EASE_OUT },
  );
  next?.animate([{ opacity: 0.3 }, { opacity: 1 }], {
    ...{ duration: 280, delay: 350, easing: EASE_OUT, fill: 'backwards' },
  });
}

/** A new player in a row: the name slides in, and the row is yellow for a moment. */
export function newInRow(row: Element, name: Element | null): void {
  if (lessMotion()) return;
  const colour = (c: string) => ({
    ...{ backgroundColor: c, boxShadow: `12px 0 0 ${c}, -12px 0 0 ${c}` },
  });
  row.animate([colour('rgb(255 199 44 / 75%)'), colour('rgb(255 199 44 / 0%)')], {
    ...{ duration: 700, easing: EASE_OUT },
  });
  name?.animate(
    [
      { opacity: 0, transform: 'translateX(24px)' },
      { opacity: 1, transform: 'none' },
    ],
    {
      ...{ duration: 280, easing: EASE_OUT },
    },
  );
}

/** How long the ball flies, and when it is far enough for the numbers to change. */
export const BALL_MS = 1000;
export const BALL_LANDS_MS = 600;

/** The ball flies in an arc over its parent, from the left to the right. */
export function flyBall(ball: HTMLElement): void {
  const sky = ball.parentElement;
  if (lessMotion() || !sky) return;
  const { clientWidth: width, clientHeight: height } = sky;
  const steps = 24;
  const frames = Array.from({ length: steps + 1 }, (_, i) => {
    const part = i / steps;
    const x = -40 + (width + 80) * part;
    const y = height * 0.8 - Math.sin(part * Math.PI * 0.62) * height * 0.74;
    return {
      transform: `translate(${x}px, ${y}px) rotate(${part * 540}deg) scale(${1.25 - part * 0.45})`,
      // Wide screens: the blue goes on outside, so it fades there instead of being cut off.
      opacity: Math.min(1, part * 8, (1 - part) * 8),
    };
  });
  ball.animate(frames, { duration: BALL_MS, easing: 'cubic-bezier(0.2, 0.5, 0.6, 1)' });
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
