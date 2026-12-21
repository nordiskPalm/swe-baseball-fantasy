import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SwUpdate, VersionEvent } from '@angular/service-worker';
import { Subject } from 'rxjs';
import { AppUpdate, PAGE_RELOAD, STARTUP_MS } from './app-update';
import { UnsavedChanges } from './unsaved-changes';

describe('app update', () => {
  let versions: Subject<VersionEvent>;
  let sw: { checkForUpdate: ReturnType<typeof vi.fn>; activateUpdate: ReturnType<typeof vi.fn> };
  let reload: ReturnType<typeof vi.fn>;
  const dirty = signal(false);

  const ready = () =>
    versions.next({
      type: 'VERSION_READY',
      currentVersion: { hash: 'a' },
      latestVersion: { hash: 'b' },
    });
  const setVisibility = (state: 'visible' | 'hidden') => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
    document.dispatchEvent(new Event('visibilitychange'));
  };
  /** Lets the restart's await run. */
  const settle = () => new Promise((r) => setTimeout(r));

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    versions = new Subject();
    reload = vi.fn();
    dirty.set(false);
    sw = { checkForUpdate: vi.fn(async () => false), activateUpdate: vi.fn(async () => true) };
    TestBed.configureTestingModule({
      providers: [
        {
          provide: SwUpdate,
          useValue: {
            isEnabled: true,
            versionUpdates: versions,
            unrecoverable: new Subject(),
            ...sw,
          },
        },
        { provide: PAGE_RELOAD, useValue: reload },
      ],
    });
    TestBed.runInInjectionContext(() => TestBed.inject(UnsavedChanges).track(() => dirty()));
  });

  afterEach(() => {
    vi.useRealTimers();
    setVisibility('visible');
  });

  async function startApp(): Promise<AppUpdate> {
    const update = TestBed.inject(AppUpdate);
    vi.useRealTimers();
    return update;
  }

  it('looks for a new version at the start and when the app comes back', async () => {
    await startApp();
    expect(sw.checkForUpdate).toHaveBeenCalledTimes(1);
    setVisibility('visible');
    expect(sw.checkForUpdate).toHaveBeenCalledTimes(2);
  });

  it('starts a new version found during the start at once, without a message', async () => {
    await startApp();
    ready();
    await settle();
    expect(sw.activateUpdate).toHaveBeenCalled();
    expect(reload).toHaveBeenCalledOnce();
  });

  it('waits until the app is left when the version comes while it is in use', async () => {
    const update = await startApp();
    document.dispatchEvent(new Event('pointerdown'));
    ready();
    await settle();
    expect(update.ready()).toBe(true);
    expect(reload).not.toHaveBeenCalled();
    setVisibility('hidden');
    await settle();
    expect(reload).toHaveBeenCalledOnce();
  });

  it('does not start a new version over unsaved changes', async () => {
    await startApp();
    dirty.set(true);
    ready();
    setVisibility('hidden');
    setVisibility('visible');
    await settle();
    expect(reload).not.toHaveBeenCalled();
    dirty.set(false);
    setVisibility('hidden');
    await settle();
    expect(reload).toHaveBeenCalledOnce();
  });

  it('counts the start as over after a moment, even without a tap', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    TestBed.inject(AppUpdate);
    vi.advanceTimersByTime(STARTUP_MS);
    vi.useRealTimers();
    ready();
    await settle();
    expect(reload).not.toHaveBeenCalled();
  });
});
