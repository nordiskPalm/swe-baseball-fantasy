import {
  Component,
  DestroyRef,
  ElementRef,
  afterRenderEffect,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  NavigationCancel,
  NavigationCancellationCode,
  NavigationEnd,
  NavigationError,
  NavigationSkipped,
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet,
  isActive,
} from '@angular/router';
import { filter, map, take } from 'rxjs';
import { AuthService } from './core/auth.service';
import { LeagueService } from './core/league.service';
import { AppUpdate } from './core/app-update';
import { MyLogo } from './core/my-logo';
import { PageTitle } from './core/page-title';
import { Splash } from './core/splash';
import { stretch } from './core/stretch';
import { TeamLogo } from './core/team-logo';
import { PreviousPage } from './shared/back-link';
import { StringKey, TranslatePipe } from './i18n/strings';
import { AccountMenu } from './shared/account-menu/account-menu';
import { LanguageSwitch } from './shared/language-switch/language-switch';
import { TeamLogoImage } from './shared/team-logo/team-logo';

interface NavItem {
  link: string[];
  label: StringKey;
  /** Path data of a line icon in a 24 x 24 box. */
  icon: string;
  /** The user's own logo, shown instead of the icon. */
  logo?: TeamLogo | null;
  /** Not in the top bar on wider screens, where the logo leads home. */
  phoneOnly?: boolean;
}

const ICONS = {
  home: 'M3.5 11 12 4l8.5 7M6 9.5V20h4.5v-5.5h3V20H18V9.5',
  standings: 'M3 20.5V13h6v7.5M9 20.5V4h6v16.5M15 20.5V9.5h6v11M2 20.5h20',
  team: 'M8.5 3.5 3 6.5l1.800 5L7.5 10.5V20.5h9V10.5l2.700 1L21 6.5l-5.5-3a3.5 3.5 0 0 1-7 0Z',
  teams:
    'M12.5 8a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0M2.5 20c0-4 2.900-6.5 6.5-6.5s6.5 2.5 6.5 6.5M15.5 4.800a3.5 3.5 0 0 1 0 6.400M18 14.200c2.200.9 3.5 3 3.5 5.800',
  players:
    'M6.5 8.5a5.5 5.5 0 0 1 11 0M5.5 8.5H21M7.5 8.5v1.5a4.5 4.5 0 0 0 9 0V8.5M4 21c0-3.600 3.400-5.5 8-5.5s8 1.900 8 5.5',
};

/** Fields the phone opens its keyboard (or picker) for. */
const NO_KEYBOARD = new Set([
  'button',
  'checkbox',
  'radio',
  'submit',
  'reset',
  'file',
  'range',
  'color',
]);

function opensKeyboard(el: EventTarget | null): boolean {
  if (el instanceof HTMLInputElement) return !NO_KEYBOARD.has(el.type);
  return el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement;
}

@Component({
  selector: 'app-root',
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    TranslatePipe,
    AccountMenu,
    LanguageSwitch,
    TeamLogoImage,
  ],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  protected readonly auth = inject(AuthService);
  protected readonly leagues = inject(LeagueService);
  private readonly router = inject(Router);
  protected readonly title = inject(PageTitle);
  protected readonly update = inject(AppUpdate);
  private readonly myLogo = inject(MyLogo).logo;

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: '' },
  );
  /** The logged-out start screen has the logo and buttons of its own, and no header. */
  protected readonly startScreen = computed(() => this.url() === '/' && this.auth.user() === null);
  /** The login page needs no link to itself, which would also lose its `returnUrl`. */
  protected readonly onLogin = computed(() => this.url().startsWith('/login'));
  /** On the start page until the user is known: keeps the header's place without showing it. */
  protected readonly headerPending = computed(
    () => ['', '/'].includes(this.url()) && this.auth.user() === undefined,
  );

  /** The user's leagues, plus an open one they aren't in (the platform admin can open any). */
  protected readonly choices = computed(() => {
    const mine = this.leagues.myLeagues();
    const open = this.leagues.league();
    if (!mine) return [];
    return open && !mine.some((l) => l.id === open.id) ? [open, ...mine] : mine;
  });
  /** In one league only, and no other open: "My league" instead of a switcher. */
  protected readonly onlyMine = computed(
    () => this.choices().length === 1 && this.leagues.myLeagues()?.length === 1,
  );

  /**
   * The main menu, only for people who are logged in (visitors have the start page and the
   * login button); empty until it is known if the user has a league.
   */
  protected readonly nav = computed((): NavItem[] => {
    const user = this.auth.user();
    if (!user) return [];
    const id = this.leagues.currentId();
    const players: NavItem = { link: ['/players'], label: 'nav.players', icon: ICONS.players };
    const home: NavItem = { link: ['/'], label: 'nav.home', icon: ICONS.home };
    if (id) {
      return [
        { ...home, phoneOnly: true },
        { link: ['/l', id, 'standings'], label: 'nav.standings', icon: ICONS.standings },
        {
          link: ['/l', id, 'team'],
          label: 'nav.team',
          icon: ICONS.team,
          logo: this.myLogo(),
        },
        { link: ['/l', id, 'teams'], label: 'nav.teams', icon: ICONS.teams },
        players,
      ];
    }
    const known = this.leagues.myLeagues() || this.leagues.myLeaguesError();
    return known ? [home, players] : [];
  });

  /**
   * The tab just tapped, shown as chosen at once, before its page is ready; null = none.
   * The router's own state takes over when the navigation ends.
   */
  protected readonly tapped = signal<StringKey | null>(null);

  /** The open page's place in the menu; -1 = not in it. */
  private readonly openTab = computed(() => {
    const active = this.nav().map(({ link, label }) => {
      const match = label === 'nav.home' ? 'exact' : 'subset';
      return isActive(this.router.createUrlTree(link), this.router, {
        ...{ paths: match, queryParams: match },
      });
    });
    return this.url() ? active.findIndex((isOpen) => isOpen()) : -1;
  });
  /** The tab shown as chosen, where the yellow bubble is; -1 = none. */
  protected readonly chosen = computed(() => {
    const tapped = this.nav().findIndex((item) => item.label === this.tapped());
    return tapped >= 0 ? tapped : this.openTab();
  });

  /** A text field is in use: the keyboard is open, and the bottom bar steps aside. */
  protected readonly typing = signal(false);

  /** False while the phone has no connection: pages then show what they read before. */
  protected readonly online = signal(navigator.onLine);

  /** The bubble moves to the tapped tab at once, before the page changes. */
  protected tap(label: StringKey): void {
    this.tapped.set(label);
  }

  private readonly bubble = viewChild<ElementRef<HTMLElement>>('bubble');
  private readonly switcher = viewChild<ElementRef<HTMLSelectElement>>('switcher');

  private readonly page = viewChild.required<ElementRef<HTMLElement>>('page');

  constructor() {
    inject(PreviousPage); // Follows every navigation from the start, for the back links.
    // The table takes the splash away itself, when it has its data; other pages at once.
    const splash = inject(Splash);
    this.router.events
      .pipe(
        filter((e) => e instanceof NavigationEnd),
        take(1),
      )
      .subscribe((e) => {
        if (!e.urlAfterRedirects.endsWith('/standings')) splash.done();
      });
    this.router.events
      .pipe(
        filter(
          (e) =>
            e instanceof NavigationEnd ||
            // Another tab was tapped meanwhile: that one stays chosen.
            (e instanceof NavigationCancel &&
              e.code !== NavigationCancellationCode.SupersededByNewNavigation) ||
            e instanceof NavigationError ||
            e instanceof NavigationSkipped,
        ),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.tapped.set(null));
    // Moving from one field to the next keeps the keyboard open: no blink of the bar.
    const focusIn = (e: FocusEvent) => this.typing.set(opensKeyboard(e.target));
    const focusOut = (e: FocusEvent) => this.typing.set(opensKeyboard(e.relatedTarget));
    document.addEventListener('focusin', focusIn);
    document.addEventListener('focusout', focusOut);
    const online = () => this.online.set(navigator.onLine);
    window.addEventListener('online', online);
    window.addEventListener('offline', online);
    inject(DestroyRef).onDestroy(() => {
      document.removeEventListener('focusin', focusIn);
      document.removeEventListener('focusout', focusOut);
      window.removeEventListener('online', online);
      window.removeEventListener('offline', online);
    });
    // iPhone shows :active (the pressed look) only when the page listens to touches.
    document.addEventListener('touchstart', () => undefined, { passive: true });
    // A new page gets the focus, so screen readers say its title and Tab starts in it.
    let before = '';
    effect(() => {
      const path = this.url().split('?')[0];
      const moved = before && path !== before;
      // Stay in the platform's menu, and in the league switcher (arrow keys pick there).
      const inMenu = before.startsWith('/platform') && path.startsWith('/platform');
      before = path;
      if (!moved || inMenu || document.activeElement === this.switcher()?.nativeElement) return;
      this.focusPage();
    });
    // The bubble gets wider on its way to another tab, more for a longer way.
    let last = -1;
    afterRenderEffect(() => {
      const chosen = this.chosen();
      const bubble = this.bubble()?.nativeElement;
      if (bubble && last >= 0 && chosen >= 0) stretch(bubble, Math.abs(chosen - last));
      last = chosen;
    });
    // Set on the select once its options are rendered.
    afterRenderEffect(() => {
      this.choices();
      const id = this.leagues.currentId();
      const select = this.switcher()?.nativeElement;
      if (select && id) select.value = id;
    });
    // "My leagues" for the header and the start page: once per user.
    effect(() => {
      const uid = this.auth.user()?.uid;
      if (uid) void this.leagues.ensureMyLeagues(uid);
    });
    // Outside a league, keep the current one open: the account menu shows if you are its admin.
    effect(() => {
      const uid = this.auth.user()?.uid;
      const url = this.url();
      if (uid && url && !url.startsWith('/l/') && !this.leagues.id()) {
        void this.leagues.restore(uid);
      }
    });
  }

  protected focusPage(): void {
    this.page().nativeElement.focus({ preventScroll: true });
  }

  /**
   * Opens the picked league, on the same page if a league page or the start page is open,
   * else its standings.
   */
  protected async switchLeague(select: HTMLSelectElement): Promise<void> {
    if (this.url() === '/') {
      try {
        await this.leagues.open(select.value);
      } catch (err) {
        console.error('Could not open the league', err);
      }
      select.value = this.leagues.currentId() ?? '';
      return;
    }
    const page = this.router.url.split('/')[3]?.split(/[?#]/)[0];
    const keep = page && ['teams', 'team', 'admin'].includes(page) ? page : 'standings';
    await this.router.navigate(['/l', select.value, keep]);
    // If the league could not be opened, show the one that still is.
    select.value = this.leagues.currentId() ?? '';
  }
}
