import { TestBed } from '@angular/core/testing';
import { CountUp } from './count-up';

describe('CountUp', () => {
  let frames: Map<number, FrameRequestCallback>;
  let id = 0;
  const frame = (now: number) => {
    const due = [...frames.values()];
    frames.clear();
    due.forEach((f) => f(now));
  };

  beforeEach(() => {
    frames = new Map();
    vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => {
      frames.set(++id, f);
      return id;
    });
    vi.stubGlobal('cancelAnimationFrame', (n: number) => frames.delete(n));
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    Element.prototype.animate = vi.fn();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    delete (Element.prototype as Partial<Element>).animate;
  });

  function create(animate: boolean) {
    const f = TestBed.createComponent(CountUp);
    const set = (value: number) => {
      f.componentRef.setInput('value', value);
      f.detectChanges();
    };
    f.componentRef.setInput('animate', animate);
    set(10);
    const el = f.nativeElement as HTMLElement;
    const seen = () => {
      f.detectChanges();
      return el.querySelector('span')!.textContent;
    };
    return { set, seen, read: () => el.querySelector('.visually-hidden')?.textContent };
  }

  it('counts to the new value, which is read out at once', () => {
    const { set, seen, read } = create(true);
    expect(seen()).toBe('10'); // The first value stands still.
    set(20.5);
    expect(seen()).toBe('10');
    expect(read()).toBe('20.5');
    frame(0);
    frame(350);
    expect(Number(seen())).toBeGreaterThan(10);
    expect(Number(seen())).toBeLessThan(20.5);
    frame(700);
    expect(seen()).toBe('20.5');
  });

  it('changes at once when it is not animated, or with less motion', () => {
    const still = create(false);
    still.set(20);
    expect(still.seen()).toBe('20');
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const less = create(true);
    less.set(-3);
    expect(less.seen()).toBe('\u22123');
  });
});
