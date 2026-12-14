import { Component, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { LeagueService } from '../../core/league.service';
import { TranslatePipe } from '../../i18n/strings';

@Component({
  selector: 'app-home',
  imports: [RouterLink, TranslatePipe],
  template: `
    <h1>{{ 'home.title' | t }}</h1>
    <p>{{ 'home.intro' | t }}</p>
    @if (auth.isLoggedIn()) {
      <h2>{{ 'home.myLeagues' | t }}</h2>
      @if (error()) {
        <p class="error" role="alert">{{ 'home.leaguesError' | t }}</p>
      } @else if (leagues.myLeagues(); as list) {
        @if (list.length) {
          <ul class="leagues">
            @for (l of list; track l.id) {
              <li>
                <a class="link" [routerLink]="['/l', l.id, 'team']">{{ l.name }}</a>
              </li>
            }
          </ul>
        } @else {
          <p class="muted">{{ 'home.noLeagues' | t }}</p>
        }
      } @else {
        <p class="muted" aria-live="polite">{{ 'home.loadingLeagues' | t }}</p>
      }
      <a class="btn" routerLink="/join">{{ 'home.join' | t }}</a>
    } @else if (auth.user() === null) {
      <a class="btn" routerLink="/login">{{ 'home.cta' | t }}</a>
    }
  `,
  styles: `
    .leagues {
      padding-left: 1.25rem;
      margin-bottom: 1rem;
    }
  `,
})
export class Home {
  protected readonly auth = inject(AuthService);
  protected readonly leagues = inject(LeagueService);
  protected readonly error = signal(false);

  constructor() {
    // "My leagues": 1 read plus 1 per league, once per user.
    effect(() => {
      const uid = this.auth.user()?.uid;
      if (uid && this.leagues.myLeagues() === null) {
        untracked(() =>
          this.leagues.loadMyLeagues(uid).catch((err) => {
            console.error('Could not load the leagues', err);
            this.error.set(true);
          }),
        );
      }
    });
  }
}
