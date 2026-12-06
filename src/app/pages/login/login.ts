import { Component, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService, authErrorKey } from '../../core/auth.service';
import { StringKey, TranslatePipe } from '../../i18n/strings';

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule, TranslatePipe],
  templateUrl: './login.html',
  styleUrl: './login.scss',
})
export class Login {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  /** Bound from the ?returnUrl= query param by withComponentInputBinding(). */
  readonly returnUrl = input<string>();

  protected readonly signUp = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<StringKey | null>(null);
  protected readonly info = signal<StringKey | null>(null);

  protected readonly form = inject(FormBuilder).nonNullable.group({
    name: [''],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(6)]],
  });

  protected toggleMode(): void {
    this.signUp.update((v) => !v);
    this.error.set(null);
    this.info.set(null);
  }

  protected google(): Promise<void> {
    return this.run(() => this.auth.signInWithGoogle());
  }

  protected submit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.error.set('login.invalidForm');
      return Promise.resolve();
    }
    const { name, email, password } = this.form.getRawValue();
    return this.run(() =>
      this.signUp()
        ? this.auth.signUpWithEmail(email, password, name.trim())
        : this.auth.signInWithEmail(email, password),
    );
  }

  protected async forgot(): Promise<void> {
    const email = this.form.controls.email;
    this.error.set(null);
    this.info.set(null);
    if (email.invalid) {
      this.error.set('login.resetNeedsEmail');
      return;
    }
    try {
      await this.auth.sendPasswordReset(email.value);
    } catch {
      // Ignore: don't reveal whether the account exists.
    }
    this.info.set('login.resetSent');
  }

  private async run(action: () => Promise<unknown>): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    this.info.set(null);
    try {
      await action();
      await this.router.navigateByUrl(this.safeReturnUrl());
    } catch (err) {
      this.error.set(authErrorKey(err));
    } finally {
      this.busy.set(false);
    }
  }

  /** Only allow in-app paths, never an external URL. */
  private safeReturnUrl(): string {
    const url = this.returnUrl();
    return url && url.startsWith('/') && !url.startsWith('//') ? url : '/team';
  }
}
