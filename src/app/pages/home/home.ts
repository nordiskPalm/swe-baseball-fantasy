import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { LeagueService } from '../../core/league.service';
import { TranslatePipe } from '../../i18n/strings';
import { LanguageSwitch } from '../../shared/language-switch/language-switch';

@Component({
  selector: 'app-home',
  imports: [RouterLink, TranslatePipe, LanguageSwitch],
  template: `
    @if (auth.isLoggedIn()) {
      <h1>{{ 'home.title' | t }}</h1>
      <p>{{ 'home.intro' | t }}</p>
      <h2>{{ 'home.myLeagues' | t }}</h2>
      @if (leagues.myLeaguesError()) {
        <p class="error" role="alert">{{ 'home.leaguesError' | t }}</p>
      } @else if (leagues.myLeagues(); as list) {
        @if (list.length) {
          <ul class="leagues">
            @for (l of list; track l.id) {
              <li>
                <a class="link" [routerLink]="['/l', l.id, 'standings']">{{ l.name }}</a>
              </li>
            }
          </ul>
        } @else {
          <p class="muted">{{ 'home.noLeagues' | t }}</p>
        }
      } @else {
        <p class="muted" aria-live="polite">{{ 'home.loadingLeagues' | t }}</p>
      }
      <div class="actions">
        <a class="btn" routerLink="/join">{{ 'home.join' | t }}</a>
        <a class="btn btn-secondary" routerLink="/create">{{ 'home.create' | t }}</a>
      </div>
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
      padding-left: var(--space-6);
      margin-bottom: var(--space-4);
    }
  `,
})
export class Home {
  protected readonly auth = inject(AuthService);
  protected readonly leagues = inject(LeagueService);
}
