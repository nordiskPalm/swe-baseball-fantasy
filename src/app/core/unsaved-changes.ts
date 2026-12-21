import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';

/**
 * Pages with changes that are not saved yet (roles, a transfer, a draft, stats). The app
 * does not restart into a new version while there are any (core/app-update.ts).
 */
@Injectable({ providedIn: 'root' })
export class UnsavedChanges {
  private readonly checks = signal<readonly (() => boolean)[]>([]);

  /** True while any open page has unsaved changes. */
  readonly any = computed(() => this.checks().some((dirty) => dirty()));

  /** Call in a component's constructor; it stops counting when the component goes. */
  track(dirty: () => boolean): void {
    this.checks.update((list) => [...list, dirty]);
    inject(DestroyRef).onDestroy(() =>
      this.checks.update((list) => list.filter((d) => d !== dirty)),
    );
  }
}
