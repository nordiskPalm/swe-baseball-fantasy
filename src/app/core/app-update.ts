import { DestroyRef, Injectable, InjectionToken, inject, signal } from '@angular/core';
import { SwUpdate } from '@angular/service-worker';
import { UnsavedChanges } from './unsaved-changes';

/** Restarts the page; a token so tests can see it happen. */
export const PAGE_RELOAD = new InjectionToken<() => void>('PAGE_RELOAD', {
  providedIn: 'root',
  factory: () => () => location.reload(),
});

/** Right after the start, while the logo shows, a new version may start without asking. */
export const STARTUP_MS = 3000;

/**
 * New versions of the app on the phone. The service worker keeps the app's files, so it
 * opens at once, and fetches a new version in the background. The app looks for one when it
 * starts and each time it comes back to the screen, and starts the new version by itself:
 * at once if it is found during the start, before the user does anything, otherwise the next
 * time the user leaves the app, so it never restarts in the middle of something. Never while
 * a page has unsaved changes. The "Update" message lets people start it at once.
 * Only the app's own files: the data from Firestore never goes through the service worker.
 */
@Injectable({ providedIn: 'root' })
export class AppUpdate {
  /** Missing where the app is set up without it (some tests). */
  private readonly sw = inject(SwUpdate, { optional: true });
  private readonly unsaved = inject(UnsavedChanges);
  private readonly reload = inject(PAGE_RELOAD);

  /** A new version is downloaded and starts with a reload. */
  readonly ready = signal(false);

  /** Still starting: no tap or key yet, and only a moment since the start. */
  private starting = true;
  private restarting = false;

  constructor() {
    const sw = this.sw;
    if (!sw?.isEnabled) return;
    const check = () => void sw.checkForUpdate().catch(() => {});
    const sub = sw.versionUpdates.subscribe((e) => {
      if (e.type !== 'VERSION_READY') return;
      this.ready.set(true);
      if (this.starting) this.apply();
    });
    // The files of the running version are gone from the phone: only a reload helps.
    const broken = sw.unrecoverable.subscribe(() => this.reload());

    const started = () => (this.starting = false);
    const timer = setTimeout(started, STARTUP_MS);
    document.addEventListener('pointerdown', started, { once: true });
    document.addEventListener('keydown', started, { once: true });

    // An app on the home screen can stay open for days: leaving it is the moment to change
    // version, and coming back the moment to look for the next one.
    const visibility = () => {
      if (document.visibilityState === 'hidden') this.apply();
      else {
        this.apply(); // In case the phone did not run it while the app was away.
        check();
      }
    };
    document.addEventListener('visibilitychange', visibility);
    check();

    inject(DestroyRef).onDestroy(() => {
      sub.unsubscribe();
      broken.unsubscribe();
      clearTimeout(timer);
      document.removeEventListener('pointerdown', started);
      document.removeEventListener('keydown', started);
      document.removeEventListener('visibilitychange', visibility);
    });
  }

  /** Restarts the app in the new version: the "Update" button. */
  async restart(): Promise<void> {
    await this.sw?.activateUpdate().catch(() => {});
    this.reload();
  }

  /** Starts the new version if there is one and nothing unsaved would be lost. */
  private apply(): void {
    if (!this.ready() || this.restarting || this.unsaved.any()) return;
    this.restarting = true;
    void this.restart();
  }
}
