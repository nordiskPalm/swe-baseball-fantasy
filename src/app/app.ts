import {
  Component,
  ElementRef,
  afterRenderEffect,
  computed,
  effect,
  inject,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { AuthService } from './core/auth.service';
import { LeagueService } from './core/league.service';
import { TranslatePipe } from './i18n/strings';
import { LanguageSwitch } from './shared/language-switch/language-switch';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, TranslatePipe, LanguageSwitch],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  protected readonly auth = inject(AuthService);
  protected readonly leagues = inject(LeagueService);
  private readonly router = inject(Router);

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: '' },
  );
  private readonly onLeaguePage = computed(() => this.url().startsWith('/l/'));
  /** The logged-out start screen has the logo and buttons of its own, and no header. */
  protected readonly startScreen = computed(() => this.url() === '/' && this.auth.user() === null);
  /** On the start page until the user is known: keeps the header's place without showing it. */
  protected readonly headerPending = computed(
    () => ['', '/'].includes(this.url()) && this.auth.user() === undefined,
  );
  /** An open league the user isn't in (the platform admin can open any league). */
  protected readonly visiting = computed(() => {
    const id = this.leagues.id();
    const mine = this.leagues.myLeagues();
    return !!id && !!mine && !mine.some((l) => l.id === id);
  });
  /**
   * The league selected in the switcher; '' shows "My leagues". A league stays open on
   * other pages, but is only selected on its own, so it can be picked again from there.
   */
  protected readonly currentId = computed(() =>
    this.onLeaguePage() && !this.visiting() ? (this.leagues.id() ?? '') : '',
  );

  private readonly switcher = viewChild<ElementRef<HTMLSelectElement>>('switcher');

  constructor() {
    // Set on the select once its options are rendered: browsers skip a disabled option
    // ("My leagues") when the selected one is only deselected.
    afterRenderEffect(() => {
      this.leagues.myLeagues();
      const id = this.currentId();
      const select = this.switcher()?.nativeElement;
      if (select) select.value = id;
    });
    // "My leagues" for the switcher and the start page: once per user.
    effect(() => {
      const uid = this.auth.user()?.uid;
      if (uid) this.leagues.ensureMyLeagues(uid);
    });
  }

  /** Opens the picked league, on the same page if a league page is open, else its standings. */
  protected async switchLeague(select: HTMLSelectElement): Promise<void> {
    const page = this.router.url.split('/')[3]?.split(/[?#]/)[0];
    const keep = page && ['teams', 'team', 'admin'].includes(page) ? page : 'standings';
    await this.router.navigate(['/l', select.value, keep]);
    // If the league could not be opened, show the one that still is.
    select.value = this.currentId();
  }

  protected async logout(): Promise<void> {
    await this.auth.signOut();
    await this.router.navigateByUrl('/');
  }
}
