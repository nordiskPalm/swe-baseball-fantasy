import { Component, inject } from '@angular/core';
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
      <a class="btn" routerLink="/login">{{ 'home.cta' | t }}</a>
    }
  `,
  styles: `
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
    }

    .leagues {
      padding-left: 1.25rem;
      margin-bottom: 1rem;
    }
  `,
})
export class Home {
  protected readonly auth = inject(AuthService);
  protected readonly leagues = inject(LeagueService);
}
