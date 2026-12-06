import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { TranslatePipe } from '../../i18n/strings';

@Component({
  selector: 'app-home',
  imports: [RouterLink, TranslatePipe],
  template: `
    <h1>{{ 'home.title' | t }}</h1>
    <p>{{ 'home.intro' | t }}</p>
    @if (auth.isLoggedIn()) {
      <a class="btn" routerLink="/team">{{ 'home.ctaLoggedIn' | t }}</a>
    } @else if (auth.user() === null) {
      <a class="btn" routerLink="/login">{{ 'home.cta' | t }}</a>
    }
  `,
})
export class Home {
  protected readonly auth = inject(AuthService);
}
