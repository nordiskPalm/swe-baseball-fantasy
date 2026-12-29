import { Component, effect, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AccessService } from '../../../core/access.service';
import { AuthService } from '../../../core/auth.service';
import { TranslatePipe } from '../../../i18n/strings';
import { AccessState } from '../../../models/access';
import { normalizeJoinCode } from '../../../models/league';
import { AccessForm } from '../../../shared/access-form/access-form';
import { Message } from '../../../shared/message/message';
import { HomeField } from '../home-field/home-field';

/** The start page for users without a league: the app code once, then two ways to start. */
@Component({
  selector: 'app-first-steps',
  imports: [RouterLink, TranslatePipe, Message, AccessForm, HomeField],
  templateUrl: './first-steps.html',
  styleUrl: './first-steps.scss',
})
export class FirstSteps {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly codeError = signal(false);
  /** undefined = not known yet. */
  protected readonly access = signal<AccessState | undefined>(undefined);
  private readonly accessService = inject(AccessService);

  constructor() {
    effect(() => {
      const uid = this.auth.user()?.uid;
      if (!uid) return;
      if (this.auth.isAdmin()) return this.access.set('yes');
      // If it can't be read, show the choices: the rules protect the rest.
      this.accessService.check(uid).then(
        (state) => this.access.set(state),
        () => this.access.set('yes'),
      );
    });
  }

  /** The join page finds the league and creates the team. */
  protected join(event: Event, input: HTMLInputElement): void {
    event.preventDefault();
    const code = normalizeJoinCode(input.value);
    this.codeError.set(!code);
    if (code) void this.router.navigate(['/join', code]);
    else input.focus();
  }
}
