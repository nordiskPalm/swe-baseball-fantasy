import { Component } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { StringKey, TranslatePipe } from '../../i18n/strings';

/** The platform admin console: everything central and shared by all leagues. */
@Component({
  selector: 'app-platform',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, TranslatePipe],
  template: `
    <h1>{{ 'platform.title' | t }}</h1>
    <nav [attr.aria-label]="'platform.title' | t">
      @for (p of pages; track p.path) {
        <a [routerLink]="p.path" routerLinkActive="active" ariaCurrentWhenActive="page">{{
          p.label | t
        }}</a>
      }
    </nav>
    <router-outlet />
  `,
  styleUrl: './platform.scss',
})
export class Platform {
  protected readonly pages: { path: string; label: StringKey }[] = [
    { path: 'players', label: 'platform.nav.players' },
    { path: 'leagues', label: 'platform.nav.leagues' },
    { path: 'access', label: 'platform.nav.access' },
    { path: 'seasons', label: 'platform.nav.seasons' },
    { path: 'scoring', label: 'platform.nav.scoring' },
    { path: 'games', label: 'platform.nav.games' },
    { path: 'stats', label: 'platform.nav.stats' },
    { path: 'actions', label: 'platform.nav.actions' },
  ];
}
