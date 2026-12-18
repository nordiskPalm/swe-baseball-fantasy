import { Component, computed, effect, inject, input, linkedSignal, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService, authErrorKey } from '../../core/auth.service';
import { StringKey, TranslatePipe } from '../../i18n/strings';
import { Message } from '../../shared/message/message';

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule, TranslatePipe, Message],
  templateUrl: './login.html',
  styleUrls: ['../../shared/narrow-form.scss', './login.scss'],
})
export class Login {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  /** Bound from the ?returnUrl= query param by withComponentInputBinding(). */
  readonly returnUrl = input<string>();

  /** `?signup=1` opens the page ready to create an account. */
  readonly signup = input<string>();

  /** Came from a shared link to a league: most likely without an account. */
  protected readonly toJoin = computed(() => !!this.returnUrl()?.startsWith('/join'));

  protected readonly signUp = linkedSignal(() => !!this.signup() || this.toJoin());
  protected readonly busy = signal(false);
  protected readonly error = signal<StringKey | null>(null);
  protected readonly info = signal<StringKey | null>(null);

  protected readonly form = inject(FormBuilder).nonNullable.group({
    name: [''],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(6)]],
  });

  constructor() {
    // Leave the login page as soon as a user is signed in, however it happened
    // (button click, a session restored in another tab, or opening /login while logged in).
    effect(() => {
      if (this.auth.isLoggedIn()) {
        void this.router.navigateByUrl(this.safeReturnUrl());
      }
    });
  }

  protected toggleMode(): void {
    this.signUp.update((v) => !v);
    this.form.markAsUntouched(); // Else the fields stay red, without the text that says why.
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
      await action(); // On success the effect above navigates away.
    } catch (err) {
      if (this.auth.isLoggedIn()) {
        // Signed in anyway (e.g. the popup reported a late error): not a failure for the user.
        console.warn('Sign-in reported an error but the user is signed in', err);
      } else {
        this.error.set(authErrorKey(err));
      }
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
