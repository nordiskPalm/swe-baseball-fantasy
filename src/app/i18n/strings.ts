import { Pipe, PipeTransform, computed, signal } from '@angular/core';
import { StringKey, sv } from './sv';

export type { StringKey } from './sv';

/**
 * All UI texts: Swedish in `sv.ts` (the default) and English in `en.ts`, with the same keys.
 * Use `{{ 'key' | t }}` in templates or `t('key')` in code.
 */
export type Language = 'sv' | 'en';
type Texts = Record<StringKey, string>;

const STORAGE_KEY = 'language';

const current = signal<{ language: Language; texts: Texts }>({ language: 'sv', texts: sv });

export const language = computed(() => current().language);

/** Switches the whole app at once. English is loaded the first time it is needed. */
export async function setLanguage(language: Language): Promise<void> {
  const texts: Texts = language === 'en' ? (await import('./en')).en : sv;
  current.set({ language, texts });
  document.documentElement.lang = language;
  try {
    localStorage.setItem(STORAGE_KEY, language);
  } catch {
    // Storage can be blocked: the choice then lasts until the page is closed.
  }
}

/** The language chosen on this device earlier. Runs before the app starts. */
export async function restoreLanguage(): Promise<void> {
  try {
    if (localStorage.getItem(STORAGE_KEY) === 'en') await setLanguage('en');
  } catch (err) {
    console.warn('Could not restore the language', err); // Start in Swedish instead.
  }
}

/** The text for a key, with each `{name}` replaced by that param. */
export function t(key: StringKey, params?: Record<string, string | number>): string {
  const text = current().texts[key] ?? key;
  return params ? text.replace(/\{(\w+)\}/g, (all, name) => String(params[name] ?? all)) : text;
}

/** Not pure, so the text also changes when the language does. */
@Pipe({ name: 't', pure: false })
export class TranslatePipe implements PipeTransform {
  transform(key: StringKey): string {
    return t(key);
  }
}

/** A date such as "24 april 2027" or "April 24, 2027", from milliseconds. */
@Pipe({ name: 'longDate', pure: false })
export class LongDatePipe implements PipeTransform {
  transform(ms: number): string {
    const locale = language() === 'sv' ? 'sv-SE' : 'en-US';
    return new Intl.DateTimeFormat(locale, { dateStyle: 'long' }).format(ms);
  }
}
