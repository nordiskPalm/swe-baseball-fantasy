import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { LeagueService } from '../../core/league.service';
import { LEAGUE_NAME_MAX, normalizeLeagueName } from '../../models/league';
import { StringKey, TranslatePipe } from '../../i18n/strings';
import { Message } from '../../shared/message/message';

/** Anyone signed in creates a league and becomes its admin, then invites with the code. */
@Component({
  selector: 'app-create-league',
  imports: [TranslatePipe, Message],
  templateUrl: './create-league.html',
  styleUrl: '../../shared/narrow-form.scss',
})
export class CreateLeague {
  private readonly auth = inject(AuthService);
  private readonly leagues = inject(LeagueService);
  private readonly router = inject(Router);

  protected readonly nameMax = LEAGUE_NAME_MAX;
  protected readonly name = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal<StringKey | null>(null);

  protected async create(event: Event): Promise<void> {
    event.preventDefault();
    const name = normalizeLeagueName(this.name());
    if (!name) {
      this.error.set('createLeague.error.name');
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    try {
      const id = await this.leagues.create(name, this.auth.user()!.uid);
      await this.router.navigate(['/l', id, 'admin']);
    } catch (err) {
      console.error('Creating the league failed', err);
      this.error.set('createLeague.error.failed');
    } finally {
      this.busy.set(false);
    }
  }
}
