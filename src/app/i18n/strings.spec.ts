import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { en } from './en';
import { LongDatePipe, TranslatePipe, language, restoreLanguage, setLanguage, t } from './strings';
import { sv } from './sv';

@Component({
  imports: [TranslatePipe, LongDatePipe],
  template: `{{ 'nav.team' | t }}: {{ day | longDate }}`,
})
class Page {
  protected readonly day = new Date(2027, 3, 24).getTime();
}

describe('languages', () => {
  afterEach(() => setLanguage('en'));

  it('starts in Swedish', async () => {
    vi.resetModules();
    localStorage.clear();
    const fresh = await import('./strings');
    await fresh.restoreLanguage();
    expect(fresh.language()).toBe('sv');
    expect(fresh.t('nav.team')).toBe('Mitt lag');
  });

  it('changes the page at once, with its dates and the language of the document', async () => {
    const fixture = TestBed.createComponent(Page);
    const shown = () => (fixture.nativeElement as HTMLElement).textContent;
    await fixture.whenStable();
    expect(shown()).toBe('My team: April 24, 2027');
    await setLanguage('sv');
    await fixture.whenStable();
    expect(shown()).toBe('Mitt lag: 24 april 2027');
    expect(document.documentElement.lang).toBe('sv');
  });

  it('remembers the choice on the device', async () => {
    await setLanguage('sv');
    localStorage.setItem('language', 'en');
    await restoreLanguage();
    expect(language()).toBe('en');
    await setLanguage('sv');
    expect(localStorage.getItem('language')).toBe('sv');
  });

  it('fills in values', () => {
    expect(t('import.duplicateLine', { name: 'Anna', line: 3 })).toBe('Anna is already on line 3.');
  });

  it('has the same values to fill in, and no empty texts, in both languages', () => {
    const values = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();
    for (const key of Object.keys(sv) as (keyof typeof sv)[]) {
      expect(sv[key].trim(), key).not.toBe('');
      expect(en[key].trim(), key).not.toBe('');
      expect(values(en[key]), key).toEqual(values(sv[key]));
    }
  });

  it('keeps Free agent, Hitting, Pitching and the pitching stats in both languages', () => {
    for (const key of ['players.freeAgent', 'player.batting', 'player.pitching'] as const) {
      expect(sv[key]).toBe(en[key]);
    }
    for (const key of Object.keys(sv) as (keyof typeof sv)[]) {
      if (key.startsWith('platform.scoring.pitching')) expect(sv[key]).toBe(en[key]);
    }
    expect(Object.values(sv).join(' ')).not.toMatch(/slagm[aä]n|ledig spelare|\bbatting\b/i);
    expect(Object.values(en).join(' ')).not.toMatch(/\bbatting\b/i);
  });
});
