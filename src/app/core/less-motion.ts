/** The user prefers less motion, or the browser can't animate from code: show the end result. */
export function lessMotion(): boolean {
  return (
    typeof Element.prototype.animate !== 'function' ||
    typeof matchMedia !== 'function' ||
    matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}
