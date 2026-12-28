import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { PAGE_RELOAD } from '../../core/app-update';
import { UnsavedChanges } from '../../core/unsaved-changes';
import { ListLoading } from '../list-loading/list-loading';
import { Message } from '../message/message';
import { SLOW_MS } from './slow-loading';

describe('SlowLoading', () => {
  const reload = vi.fn();
  const unsaved = signal(false);

  beforeEach(() => {
    vi.useFakeTimers();
    reload.mockClear();
    unsaved.set(false);
    TestBed.configureTestingModule({
      providers: [
        { provide: PAGE_RELOAD, useValue: reload },
        { provide: UnsavedChanges, useValue: { any: unsaved } },
      ],
    });
  });
  afterEach(() => vi.useRealTimers());

  function show(component: typeof Message | typeof ListLoading) {
    const fixture = TestBed.createComponent<Message | ListLoading>(component);
    fixture.componentRef.setInput('text', 'teams.loading');
    if (component === Message) fixture.componentRef.setInput('kind', 'loading');
    const after = (ms: number) => {
      vi.advanceTimersByTime(ms);
      fixture.detectChanges();
      return (fixture.nativeElement as HTMLElement).querySelector('button');
    };
    return { fixture, after };
  }

  for (const component of [Message, ListLoading]) {
    it(`offers to try again after a while in ${component.name}`, () => {
      const { fixture, after } = show(component);
      expect(after(0)).toBeNull();
      expect(after(SLOW_MS - 1)).toBeNull();
      const button = after(1)!;
      expect(button.textContent?.trim()).toBe('Try again');
      expect(fixture.nativeElement.querySelector('[role=status]').textContent).toContain(
        'longer than usual',
      );
      button.click();
      expect(reload).toHaveBeenCalledOnce();
    });
  }

  it('never offers a restart that would lose unsaved changes', () => {
    unsaved.set(true);
    const { after } = show(Message);
    expect(after(SLOW_MS)).toBeNull();
  });

  it('is only for loading', () => {
    const { fixture, after } = show(Message);
    fixture.componentRef.setInput('kind', 'empty');
    expect(after(SLOW_MS)).toBeNull();
  });
});
