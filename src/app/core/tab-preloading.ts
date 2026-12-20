import { Injectable } from '@angular/core';
import { PreloadingStrategy, Route } from '@angular/router';
import { Observable, EMPTY, switchMap, timer } from 'rxjs';

/**
 * Loads the code of the pages in the bottom bar (and their detail pages) in the background,
 * shortly after the app has started, so the first tap on a tab shows the page at once.
 * Only routes with `data: { preload: true }`: owners never need the admin pages.
 */
@Injectable({ providedIn: 'root' })
export class TabPreloading implements PreloadingStrategy {
  preload(route: Route, load: () => Observable<unknown>): Observable<unknown> {
    // After the first page's own code and data have had their turn.
    return route.data?.['preload'] ? timer(1500).pipe(switchMap(load)) : EMPTY;
  }
}
