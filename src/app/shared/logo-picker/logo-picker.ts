import { Component, ElementRef, computed, inject, input, model, signal } from '@angular/core';
import {
  LOGO_IDS,
  LogoChoice,
  LogoId,
  MAIN_COLOURS,
  MainColour,
  SECONDARY_COLOURS,
  SecondaryColour,
  coloursMatch,
} from '../../core/team-logo';
import { TranslatePipe, t } from '../../i18n/strings';
import { TeamLogoImage } from '../team-logo/team-logo';

/** Choose a team's logo and its two colours, with the result in view all the time. */
@Component({
  selector: 'app-logo-picker',
  imports: [TranslatePipe, TeamLogoImage],
  templateUrl: './logo-picker.html',
  styleUrl: './logo-picker.scss',
})
export class LogoPicker {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly choice = model.required<LogoChoice>();
  /** The logos other teams in the league have. */
  readonly taken = input<ReadonlySet<string>>(new Set());
  /** Shown above the logos, e.g. that someone else just took one. */
  readonly error = input<string | null>(null);

  protected readonly logos = LOGO_IDS;
  protected readonly mains = MAIN_COLOURS;
  protected readonly secondaries = SECONDARY_COLOURS;
  protected readonly coloursMatch = coloursMatch;
  /** The colour that was changed to white, as it was hard to see on the new main colour. */
  private readonly replaced = signal<SecondaryColour | null>(null);
  protected readonly note = computed(() => {
    const colour = this.replaced();
    if (!colour) return null;
    const main = t(`colour.${this.choice().main}`).toLowerCase();
    return t('logo.colourChanged', { colour: t(`colour.${colour}`), main });
  });

  protected setLogo(id: LogoId): void {
    this.choice.update((c) => ({ ...c, id }));
  }

  protected setMain(main: MainColour): void {
    const { secondary } = this.choice();
    const fits = coloursMatch(main, secondary);
    this.replaced.set(fits ? null : secondary);
    this.choice.update((c) => ({ ...c, main, secondary: fits ? secondary : 'white' }));
  }

  protected setSecondary(secondary: SecondaryColour): void {
    this.replaced.set(null);
    this.choice.update((c) => ({ ...c, secondary }));
  }

  /** To the first logo that is free, with the message above it, when one must be chosen. */
  focusLogos(): void {
    const first = this.host.nativeElement.querySelector<HTMLInputElement>(
      'input[name=logo]:not(:disabled)',
    );
    first?.focus({ preventScroll: true });
    first?.closest('fieldset')?.scrollIntoView?.({ block: 'start' });
  }
}
