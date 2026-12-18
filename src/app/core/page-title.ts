import { Injectable, effect, signal } from '@angular/core';
import { RouterStateSnapshot, TitleStrategy } from '@angular/router';
import { StringKey, t } from '../i18n/strings';

/**
 * The browser title, "Standings · fantasybaseboll.se", from the `title` in the routes: a text
 * key, so it follows the language.
 */
@Injectable({ providedIn: 'root' })
export class PageTitle extends TitleStrategy {
  /** From index.html (or "TEST: …" in test mode). */
  private readonly app = document.title;
  private readonly key = signal<StringKey | undefined>(undefined);

  constructor() {
    super();
    effect(() => {
      document.title = [this.text(), this.app].filter(Boolean).join(' · ');
    });
  }

  /** The open page's title; '' on the start page. */
  text(): string {
    const key = this.key();
    return key ? t(key) : '';
  }

  override updateTitle(snapshot: RouterStateSnapshot): void {
    this.key.set(this.buildTitle(snapshot) as StringKey | undefined);
  }
}
