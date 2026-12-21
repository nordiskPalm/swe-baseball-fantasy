import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { SwUpdate } from '@angular/service-worker';

/**
 * New versions of the app on the phone. The service worker keeps the app's files, so it
 * opens at once; it fetches a new version in the background, and the user chooses when to
 * restart into it. Only the app's own files: the data from Firestore never goes through it.
 */
@Injectable({ providedIn: 'root' })
export class AppUpdate {
  /** Missing where the app is set up without it (some tests). */
  private readonly sw = inject(SwUpdate, { optional: true });

  /** A new version is downloaded and starts with a reload. */
  readonly ready = signal(false);

  constructor() {
    const sw = this.sw;
    if (!sw?.isEnabled) return;
    const sub = sw.versionUpdates.subscribe((e) => {
      if (e.type === 'VERSION_READY') this.ready.set(true);
    });
    // The files of the running version are gone from the phone: only a reload helps.
    const broken = sw.unrecoverable.subscribe(() => location.reload());
    // An app on the home screen can stay open for days: look again when it comes back.
    const check = () => {
      if (document.visibilityState === 'visible') void sw.checkForUpdate().catch(() => {});
    };
    document.addEventListener('visibilitychange', check);
    inject(DestroyRef).onDestroy(() => {
      sub.unsubscribe();
      broken.unsubscribe();
      document.removeEventListener('visibilitychange', check);
    });
  }

  /** Restarts the app in the new version. */
  async restart(): Promise<void> {
    await this.sw?.activateUpdate().catch(() => {});
    location.reload();
  }
}
