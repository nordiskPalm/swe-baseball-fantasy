import { Component, inject } from '@angular/core';
import { LeagueService } from '../../core/league.service';
import { TranslatePipe } from '../../i18n/strings';
import { Draft } from '../admin/draft/draft';
import { Season } from '../admin/season/season';
import { Transfers } from '../admin/transfers/transfers';
import { LeagueSettingsCard } from './settings/league-settings';

/** The league admin's page: the join code, league and season settings, draft and transfer window. */
@Component({
  selector: 'app-league-admin',
  imports: [TranslatePipe, Draft, Season, Transfers, LeagueSettingsCard],
  templateUrl: './league-admin.html',
  styleUrl: '../../shared/admin-card.scss',
})
export class LeagueAdmin {
  protected readonly leagues = inject(LeagueService);

  /** The full join link, to share (hash routing). */
  protected joinLink(code: string): string {
    const base = document.baseURI.replace(/#.*$/, '');
    return `${base}#/join/${code}`;
  }
}
