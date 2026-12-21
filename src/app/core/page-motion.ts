import { ActivatedRouteSnapshot, ViewTransitionInfo } from '@angular/router';

/** How a page change moves; the styles are in styles.scss, "Page changes". */
export type PageMotion = 'tab' | 'forward' | 'back';

/** Detail pages and the list each one belongs to. */
const DETAILS: Record<string, string> = { 'players/:id': 'players', 'teams/:id': 'teams' };

/**
 * From a list to one of its players or teams moves forward, and back to the list moves back
 * (also when the bar's tab is tapped on the detail page). Everything else is a tab change.
 */
export function pageMotion(from: string, to: string): PageMotion {
  if (DETAILS[to] === from) return 'forward';
  if (DETAILS[from] === to) return 'back';
  return 'tab';
}

/** The route path of the page shown, e.g. 'players/:id'. */
function pagePath(route: ActivatedRouteSnapshot): string {
  let page = route;
  while (page.firstChild) page = page.firstChild;
  return page.routeConfig?.path ?? '';
}

// iPhone draws its own animation when the user swipes back from the edge: ours would play
// a second time after it.
let browserAnimates = false;
if (typeof window !== 'undefined') {
  window.addEventListener('popstate', (e) => {
    browserAnimates = !!(e as PopStateEvent & { hasUAVisualTransition?: boolean })
      .hasUAVisualTransition;
  });
}

/** For `withViewTransitions`: says how the page moves, or skips it. */
export function onViewTransitionCreated({ transition, from, to }: ViewTransitionInfo): void {
  const skip = browserAnimates;
  browserAnimates = false;
  if (skip) return transition.skipTransition();
  const root = document.documentElement;
  root.dataset['vt'] = pageMotion(pagePath(from), pagePath(to));
  transition.finished.finally(() => delete root.dataset['vt']);
}
