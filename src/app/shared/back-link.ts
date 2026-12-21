import { Location } from '@angular/common';
import { Directive, ElementRef, Injectable, inject } from '@angular/core';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { filter } from 'rxjs';

/** The page before the current one, as the router saw it. */
@Injectable({ providedIn: 'root' })
export class PreviousPage {
  private current = '';
  url = '';

  constructor() {
    inject(Router)
      .events.pipe(filter((e) => e instanceof NavigationEnd))
      .subscribe((e) => {
        this.url = this.current;
        this.current = e.urlAfterRedirects;
      });
  }
}

/**
 * On a link back to a list (`<a routerLink="/players" appBackLink>`): goes back in the
 * history when the list was the page before, so the list is where the user left it,
 * scrolled to the same place. An app on the iPhone's home screen has no back button.
 * Otherwise it is an ordinary link.
 */
@Directive({ selector: 'a[routerLink][appBackLink]' })
export class BackLink {
  private readonly link = inject(RouterLink);
  private readonly previous = inject(PreviousPage);
  private readonly location = inject(Location);

  constructor() {
    // Before RouterLink's own click handler, which would add a new page to the history.
    inject<ElementRef<HTMLAnchorElement>>(ElementRef).nativeElement.addEventListener(
      'click',
      (event) => {
        const target = this.link.urlTree?.toString();
        const plain = !event.ctrlKey && !event.metaKey && !event.shiftKey && event.button === 0;
        if (!plain || !target || this.previous.url !== target) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        this.location.back();
      },
      { capture: true },
    );
  }
}
