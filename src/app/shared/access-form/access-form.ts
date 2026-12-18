import {
  Component,
  ElementRef,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { AccessError, AccessProblem, AccessService } from '../../core/access.service';
import { AuthService } from '../../core/auth.service';
import { StringKey, TranslatePipe } from '../../i18n/strings';
import { normalizeJoinCode } from '../../models/league';
import { Message } from '../message/message';

const ERRORS: Record<AccessProblem, StringKey> = {
  notFound: 'access.error.notFound',
  off: 'access.error.off',
  full: 'access.error.full',
  failed: 'access.error.failed',
};

/** The field for the app code. A code from a link (`code`) is used at once. */
@Component({
  selector: 'app-access-form',
  imports: [TranslatePipe, Message],
  template: `
    <form (submit)="submit($event)" novalidate>
      <label>
        {{ 'access.code' | t }}
        <input
          #field
          type="text"
          class="code-input"
          maxlength="12"
          autocapitalize="characters"
          autocomplete="off"
          spellcheck="false"
          [value]="text()"
          [attr.aria-describedby]="error() ? 'access-error access-help' : 'access-help'"
          [attr.aria-invalid]="!!error() || null"
          (input)="text.set(field.value); error.set(null)"
        />
        <span id="access-help" class="muted">{{ 'access.hint' | t }}</span>
      </label>
      @if (error(); as e) {
        <app-message id="access-error" kind="error" [text]="e" />
      }
      <button type="submit" class="btn" [disabled]="busy()">
        {{ (busy() ? 'access.checking' : 'join.find') | t }}
      </button>
    </form>
  `,
  styles: `
    form {
      display: flex;
      flex-direction: column;
      gap: var(--space-3);
    }

    .btn {
      width: 100%;
    }

    .code-input {
      font-weight: var(--font-bold);
      text-transform: uppercase;
      letter-spacing: 0.15em;
    }
  `,
})
export class AccessForm {
  private readonly access = inject(AccessService);
  private readonly auth = inject(AuthService);

  readonly code = input<string>();
  /** The user has access now. */
  readonly done = output<void>();

  protected readonly text = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal<StringKey | null>(null);
  private readonly field = viewChild.required<ElementRef<HTMLInputElement>>('field');

  constructor() {
    effect(() => {
      const code = this.code();
      if (!code) return;
      untracked(() => {
        this.text.set(code);
        void this.submit();
      });
    });
  }

  protected async submit(event?: Event): Promise<void> {
    event?.preventDefault();
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      const code = normalizeJoinCode(this.text());
      if (!code) throw new AccessError('notFound');
      await this.access.redeem(code, this.auth.user()!.uid, this.auth.displayName());
      this.done.emit();
    } catch (err) {
      this.error.set(ERRORS[err instanceof AccessError ? err.problem : 'failed']);
      this.field().nativeElement.focus();
    } finally {
      this.busy.set(false);
    }
  }
}
