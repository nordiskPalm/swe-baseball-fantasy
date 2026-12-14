import { Component, effect, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from './core/auth.service';
import { LeagueService } from './core/league.service';
import { TranslatePipe } from './i18n/strings';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, TranslatePipe],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  protected readonly auth = inject(AuthService);
  protected readonly leagues = inject(LeagueService);
  private readonly router = inject(Router);

  constructor() {
    // "My leagues" for the switcher and the start page: once per user.
    effect(() => {
      const uid = this.auth.user()?.uid;
      if (uid) this.leagues.ensureMyLeagues(uid);
    });
  }

  /** Opens another league on the same page (team or teams), from the header switcher. */
  protected switchLeague(id: string): void {
    const page = this.router.url.split('/')[3]?.split(/[?#]/)[0];
    const keep = page === 'teams' || page === 'admin' ? page : 'team';
    void this.router.navigate(['/l', id, keep]);
  }

  protected async logout(): Promise<void> {
    await this.auth.signOut();
    await this.router.navigateByUrl('/');
  }
}
