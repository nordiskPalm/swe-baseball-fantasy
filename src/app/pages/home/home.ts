import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { LeagueService } from '../../core/league.service';
import { TranslatePipe } from '../../i18n/strings';
import { LanguageSwitch } from '../../shared/language-switch/language-switch';
import { Message } from '../../shared/message/message';
import { FirstSteps } from './first-steps/first-steps';
import { HomeField } from './home-field/home-field';
import { LeagueHome } from './league-home/league-home';

/** The start page: the current league, the first steps without one, or the way to log in. */
@Component({
  selector: 'app-home',
  imports: [
    NgTemplateOutlet,
    RouterLink,
    TranslatePipe,
    LanguageSwitch,
    Message,
    FirstSteps,
    HomeField,
    LeagueHome,
  ],
  templateUrl: './home.html',
  styleUrl: './home.scss',
})
export class Home {
  protected readonly auth = inject(AuthService);
  protected readonly leagues = inject(LeagueService);

  /** The current league could not be opened: the list of leagues is still there. */
  protected readonly openError = signal(false);
  /** The user's leagues except the open one, which is shown in full. */
  protected readonly others = computed(() =>
    (this.leagues.myLeagues() ?? []).filter((l) => l.id !== this.leagues.id()),
  );

  constructor() {
    effect(() => {
      const id = this.leagues.currentId();
      if (this.auth.isLoggedIn() && id && !this.leagues.id()) {
        untracked(() => void this.open(id));
      }
    });
  }

  /** Shared with the header, which opens the current league too: read once. */
  protected async open(id: string): Promise<void> {
    this.openError.set(false);
    try {
      this.openError.set(!(await this.leagues.open(id)));
    } catch (err) {
      console.error('Could not open the league', err);
      this.openError.set(true);
    }
  }

  protected retry(): void {
    void this.leagues.ensureMyLeagues(this.auth.user()!.uid);
  }
}
