import { TestBed } from '@angular/core/testing';
import { Message } from './message';

describe('Message', () => {
  async function show(kind: 'loading' | 'empty' | 'error', canRetry = false) {
    const fixture = TestBed.createComponent(Message);
    fixture.componentRef.setInput('kind', kind);
    fixture.componentRef.setInput('text', 'teams.error');
    fixture.componentRef.setInput('canRetry', canRetry);
    await fixture.whenStable();
    return { fixture, page: fixture.nativeElement as HTMLElement };
  }

  it('reads out an error and can try again', async () => {
    const { fixture, page } = await show('error', true);
    const retried = vi.fn();
    fixture.componentInstance.retry.subscribe(retried);
    expect(page.querySelector('[role=alert]')?.textContent).toContain('Could not load the teams');
    const button = page.querySelector('button')!;
    expect(button.textContent?.trim()).toBe('Try again');
    button.click();
    expect(retried).toHaveBeenCalledOnce();
  });

  it('announces loading politely, without a button', async () => {
    const { page } = await show('loading');
    expect(page.querySelector('p')?.getAttribute('aria-live')).toBe('polite');
    expect(page.querySelector('[role=alert], button')).toBeNull();
  });

  it('is plain text when there is nothing to show', async () => {
    const { page } = await show('empty');
    expect(page.querySelector('p')?.textContent).toContain('Could not load the teams');
    expect(page.querySelector('[role=alert], [aria-live], button')).toBeNull();
  });
});
