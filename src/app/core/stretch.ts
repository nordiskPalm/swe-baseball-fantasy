import { lessMotion } from './less-motion';

// Not in motion.ts, which is only loaded with the pages that need it: this is in the menu.

/** The element gets wider on its way to a new place `steps` away, and then normal again. */
export function stretch(el: Element, steps: number, duration = 280): void {
  if (lessMotion() || !steps) return;
  // From the width it has now, if it was on its way already.
  const from = getComputedStyle(el).transform;
  for (const running of el.getAnimations()) running.cancel();
  el.animate(
    [
      { transform: from === 'none' ? 'scaleX(1)' : from },
      { transform: `scaleX(${1.2 + 0.1 * steps})`, offset: 0.4 },
      { transform: 'scaleX(1)' },
    ],
    { duration, easing: 'ease-out' },
  );
}
