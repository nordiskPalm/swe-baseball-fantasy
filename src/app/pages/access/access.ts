import { Component, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AccessService } from '../../core/access.service';
import { safeUrl } from '../../core/app-link';
import { AuthService } from '../../core/auth.service';
import { TranslatePipe } from '../../i18n/strings';
import { AccessState } from '../../models/access';
import { AccessForm } from '../../shared/access-form/access-form';
import { Message } from '../../shared/message/message';

/** Asks for the app code, then goes on to where the user was heading (`returnUrl`). */
@Component({
  selector: 'app-access',
  imports: [TranslatePipe, AccessForm, Message],
  template: `
    <h1>{{ 'access.title' | t }}</h1>
    @switch (state()) {
      @case ('no') {
        <p class="muted">{{ 'access.intro' | t }}</p>
        <app-access-form [code]="code()" (done)="goOn()" />
      }
      @case ('blocked') {
        <app-message kind="error" text="access.blocked" />
      }
      @default {
        <app-message kind="loading" text="access.checking" />
      }
    }
  `,
  styleUrl: '../../shared/narrow-form.scss',
})
export class Access {
  private readonly access = inject(AccessService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  /** From `access/:code` (a shared link), bound by `withComponentInputBinding()`. */
  readonly code = input<string>();
  readonly returnUrl = input<string>();

  protected readonly state = signal<AccessState | undefined>(undefined);

  constructor() {
    void this.check();
  }

  private async check(): Promise<void> {
    const uid = this.auth.user()!.uid; // authGuard guarantees a user.
    // If it can't be read, ask for the code: using it says what is wrong.
    const state = this.auth.isAdmin()
      ? 'yes'
      : await this.access.check(uid).catch(() => 'no' as const);
    if (state === 'yes') await this.goOn();
    else this.state.set(state);
  }

  protected async goOn(): Promise<void> {
    await this.router.navigateByUrl(safeUrl(this.returnUrl(), '/'), { replaceUrl: true });
  }
}
