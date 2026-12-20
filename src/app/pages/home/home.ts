import { Component, effect, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AccessService } from '../../core/access.service';
import { AuthService } from '../../core/auth.service';
import { LeagueService } from '../../core/league.service';
import { AccessState } from '../../models/access';
import { normalizeJoinCode } from '../../models/league';
import { TranslatePipe } from '../../i18n/strings';
import { AccessForm } from '../../shared/access-form/access-form';
import { Message } from '../../shared/message/message';
import { LanguageSwitch } from '../../shared/language-switch/language-switch';

@Component({
  selector: 'app-home',
  imports: [RouterLink, TranslatePipe, LanguageSwitch, Message, AccessForm],
  template: `
    @if (auth.isLoggedIn()) {
      <h1>{{ 'home.title' | t }}</h1>
      @if (leagues.myLeaguesError()) {
        <app-message kind="error" text="home.leaguesError" [canRetry]="true" (retry)="retry()" />
      } @else if (leagues.myLeagues(); as list) {
        @if (list.length) {
          <p>{{ 'home.intro' | t }}</p>
          <h2>{{ 'home.myLeagues' | t }}</h2>
          <ul class="leagues">
            @for (l of list; track l.id) {
              <li>
                <a [routerLink]="['/l', l.id, 'standings']">{{ l.name }}</a>
              </li>
            }
          </ul>
          <div class="actions">
            <a class="btn" routerLink="/join">{{ 'home.join' | t }}</a>
            <a class="btn btn-secondary" routerLink="/create">{{ 'home.create' | t }}</a>
          </div>
        } @else if (access() === 'no') {
          <!-- The first visit: the app code, once. -->
          <p class="lead">{{ 'access.intro' | t }}</p>
          <div class="first">
            <section class="choice" [attr.aria-label]="'access.title' | t">
              <app-access-form (done)="access.set('yes')" />
            </section>
          </div>
          <p class="rules">
            <a routerLink="/rules">{{ 'nav.rules' | t }}</a>
          </p>
        } @else if (access() === 'blocked') {
          <app-message kind="error" text="access.blocked" />
        } @else if (access() === undefined) {
          <app-message kind="loading" text="home.loadingLeagues" />
        } @else {
          <!-- Then two ways to start. -->
          <p class="lead">{{ 'home.lead' | t }}</p>
          <div class="first">
            <section class="choice" aria-labelledby="join">
              <h2 id="join">{{ 'home.join' | t }}</h2>
              <p class="muted">{{ 'join.intro' | t }}</p>
              <form (submit)="join($event, code)" novalidate>
                <label>
                  {{ 'join.code' | t }}
                  <input
                    #code
                    type="text"
                    class="code-input"
                    maxlength="10"
                    autocapitalize="characters"
                    autocomplete="off"
                    spellcheck="false"
                    [attr.aria-describedby]="codeError() ? 'code-error code-help' : 'code-help'"
                    [attr.aria-invalid]="codeError() || null"
                    (input)="codeError.set(false)"
                  />
                  <span id="code-help" class="muted">{{ 'join.codeHint' | t }}</span>
                </label>
                @if (codeError()) {
                  <app-message id="code-error" kind="error" text="join.error.format" />
                }
                <button type="submit" class="btn">{{ 'join.find' | t }}</button>
              </form>
            </section>
            <section class="choice" aria-labelledby="create">
              <h2 id="create">{{ 'home.create' | t }}</h2>
              <p class="muted">{{ 'home.createHelp' | t }}</p>
              <a class="btn btn-secondary" routerLink="/create">{{ 'home.create' | t }}</a>
            </section>
          </div>
          <p class="rules">
            <a routerLink="/rules">{{ 'nav.rules' | t }}</a>
          </p>
        }
      } @else {
        <app-message kind="loading" text="home.loadingLeagues" />
      }
    } @else if (auth.user() === null) {
      <div class="start">
        <div class="intro">
          <img class="mark" src="logo/mark.svg" alt="" width="132" height="132" />
          <h1 class="wordmark">fantasy<strong>baseboll</strong><span>.se</span></h1>
          <p class="tagline">{{ 'home.tagline' | t }}</p>
        </div>
        <div class="choices">
          <a class="btn" routerLink="/login" [queryParams]="{ signup: 1 }">{{
            'home.createTeam' | t
          }}</a>
          <a class="btn btn-secondary" routerLink="/login">{{ 'nav.login' | t }}</a>
          <div class="more">
            <a routerLink="/players">{{ 'home.players' | t }}</a>
            <a routerLink="/rules">{{ 'nav.rules' | t }}</a>
            <app-language-switch />
          </div>
        </div>
      </div>
    }
  `,
  styles: `
    /* The whole screen, with the buttons at the bottom on a phone. */
    .start {
      display: flex;
      flex-direction: column;
      gap: var(--space-12);
      justify-content: space-between;
      max-width: 24rem;
      min-height: calc(100svh - var(--space-6) - var(--space-12));
      margin: 0 auto;
      padding-top: min(14svh, 126px);
      text-align: center;
    }

    .intro,
    .choices {
      display: flex;
      flex-direction: column;
    }

    .intro {
      gap: var(--space-6);
      align-items: center;
    }

    .choices {
      gap: var(--space-3);
    }

    .wordmark {
      margin: 0;
      font-weight: var(--font-medium);
      white-space: nowrap;

      strong {
        font-weight: var(--font-bold);
      }

      /* The same colour as in the logo. */
      span {
        color: #4a6797;
      }
    }

    .tagline {
      max-width: 18rem;
      margin: 0;
      color: var(--color-text-muted);
      font-size: var(--text-lg);
      text-wrap: balance;
    }

    .more {
      display: flex;
      flex-wrap: wrap;
      gap: 0 var(--space-6);
      align-items: center;
      justify-content: center;

      a {
        align-content: center;
        min-height: 44px;
      }
    }

    @media (min-width: 48rem) {
      .start {
        justify-content: flex-start;
      }
    }

    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
    }

    .leagues {
      max-width: var(--column-width);
      margin: 0 0 var(--space-6);
      padding: 0;
      list-style: none;
      border-top: 1px solid var(--color-border);

      a {
        display: flex;
        align-items: center;
        min-height: 56px;
        font-weight: var(--font-bold);
        text-decoration: none;
        overflow-wrap: anywhere;
        border-bottom: 1px solid var(--color-border);

        &:hover {
          text-decoration: underline;
        }
      }
    }

    .lead {
      margin: 0 0 var(--space-6);
      color: var(--color-text-muted);
      font-size: var(--text-lg);
      text-wrap: balance;
    }

    .first {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 20rem), 1fr));
      gap: var(--space-4);
      max-width: 52rem;
    }

    .choice {
      display: flex;
      flex-direction: column;
      gap: var(--space-3);
      padding: var(--space-4);
      background: var(--color-surface);
      border-radius: var(--radius-control);

      h2,
      p {
        margin: 0;
      }

      form {
        display: flex;
        flex-direction: column;
        gap: var(--space-3);
      }
    }

    .rules a {
      display: inline-flex;
      align-items: center;
      min-height: 44px;
    }

    .code-input {
      font-weight: var(--font-bold);
      text-transform: uppercase;
      letter-spacing: 0.15em;
    }
  `,
})
export class Home {
  protected readonly auth = inject(AuthService);
  protected readonly leagues = inject(LeagueService);
  private readonly router = inject(Router);

  protected readonly codeError = signal(false);
  /** Only read for users without a league; undefined = not known yet. */
  protected readonly access = signal<AccessState | undefined>(undefined);
  private readonly accessService = inject(AccessService);

  constructor() {
    effect(() => {
      const uid = this.auth.user()?.uid;
      if (!uid || this.leagues.myLeagues()?.length !== 0) return;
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

  protected retry(): void {
    void this.leagues.ensureMyLeagues(this.auth.user()!.uid);
  }
}
