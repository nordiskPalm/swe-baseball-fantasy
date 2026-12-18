import { Component, computed } from '@angular/core';
import { language, setLanguage } from '../../i18n/strings';

/** Switches to the other language. Its name is written in that language. */
@Component({
  selector: 'app-language-switch',
  template: `
    <button type="button" class="link" [lang]="other().code" (click)="change()">
      {{ other().name }}
    </button>
  `,
  styles: `
    button {
      min-height: 44px;
    }
  `,
})
export class LanguageSwitch {
  protected readonly other = computed(() =>
    language() === 'sv'
      ? { code: 'en' as const, name: 'English' }
      : { code: 'sv' as const, name: 'Svenska' },
  );

  protected change(): void {
    setLanguage(this.other().code).catch((err) =>
      console.error('Could not change the language', err),
    );
  }
}
