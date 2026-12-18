import { Component, ElementRef, HostListener, inject, signal, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { LeagueService } from '../../core/league.service';
import { TranslatePipe } from '../../i18n/strings';
import { LanguageSwitch } from '../language-switch/language-switch';

/** The logged-in user's menu in the header: leagues, admin pages, language and log out. */
@Component({
  selector: 'app-account-menu',
  imports: [RouterLink, TranslatePipe, LanguageSwitch],
  templateUrl: './account-menu.html',
  styleUrl: './account-menu.scss',
})
export class AccountMenu {
  protected readonly auth = inject(AuthService);
  protected readonly leagues = inject(LeagueService);
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly button = viewChild.required<ElementRef<HTMLButtonElement>>('button');

  protected readonly open = signal(false);

  @HostListener('keydown.escape')
  protected close(): void {
    if (!this.open()) return;
    this.button().nativeElement.focus(); // Not lost with the hidden menu.
    this.open.set(false);
  }

  @HostListener('document:pointerdown', ['$event.target'])
  protected outside(target: EventTarget | null): void {
    if (!this.host.nativeElement.contains(target as Node | null)) this.open.set(false);
  }

  /** Closes when Tab leaves the menu; null = the window lost focus, or a click on nothing. */
  @HostListener('focusout', ['$event.relatedTarget'])
  protected left(to: EventTarget | null): void {
    if (to) this.outside(to);
  }

  protected async logout(): Promise<void> {
    this.open.set(false);
    await this.auth.signOut();
    await this.router.navigateByUrl('/');
  }
}
