import { TestBed } from '@angular/core/testing';
import { Splash } from './splash';

describe('Splash', () => {
  let el: HTMLElement;
  const ended = (target: Element) =>
    target.dispatchEvent(new Event('transitionend', { bubbles: true }));

  beforeEach(() => {
    vi.useFakeTimers();
    el = document.createElement('div');
    el.id = 'splash';
    el.innerHTML = '<svg></svg>';
    document.body.append(el);
  });

  afterEach(() => {
    vi.useRealTimers();
    el.remove();
  });

  it('stays while the logo slides away, and goes when the white has faded', () => {
    TestBed.inject(Splash).done();
    expect(el.classList).toContain('out');
    ended(el.querySelector('svg')!);
    expect(el.isConnected).toBe(true);
    ended(el);
    expect(el.isConnected).toBe(false);
  });

  it('goes even if no transition runs, but not before the motion is over', () => {
    TestBed.inject(Splash).done();
    vi.advanceTimersByTime(760);
    expect(el.isConnected).toBe(true);
    vi.advanceTimersByTime(400);
    expect(el.isConnected).toBe(false);
  });

  it('leaves by itself one second after the start at the latest', () => {
    TestBed.inject(Splash);
    vi.advanceTimersByTime(1000);
    expect(el.classList).toContain('out');
  });
});
