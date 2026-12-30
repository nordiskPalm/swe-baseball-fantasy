import { Injectable, computed, effect, inject, untracked } from '@angular/core';
import { AuthService } from './auth.service';
import { FantasyTeamService } from './fantasy-team.service';
import { LeagueService } from './league.service';
import { TeamLogo, isTeamLogo } from './team-logo';

const KEY = 'teamLogo';

/** The logo seen last on this device: whose it is, and in which league. */
interface Remembered {
  uid: string;
  leagueId: string;
  logo: TeamLogo;
}

function read(): Remembered | null {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Remembered | null;
    return saved && isTeamLogo(saved.logo) ? saved : null;
  } catch {
    return null;
  }
}

/**
 * The user's logo in the current league, for the menu. Reads the team once per visit to a
 * league (shared with the pages), and shows the one from last time until then.
 */
@Injectable({ providedIn: 'root' })
export class MyLogo {
  private readonly auth = inject(AuthService);
  private readonly leagues = inject(LeagueService);
  private readonly teams = inject(FantasyTeamService);
  private readonly remembered = read();

  readonly logo = computed((): TeamLogo | null => {
    const team = this.leagues.id() ? this.teams.myTeam() : undefined;
    if (team !== undefined) return isTeamLogo(team?.logo) ? team.logo : null;
    const last = this.remembered;
    const same = last?.uid === this.auth.user()?.uid && last?.leagueId === this.leagues.currentId();
    return same ? (last?.logo ?? null) : null;
  });

  constructor() {
    effect(() => {
      const uid = this.auth.user()?.uid;
      this.leagues.session();
      const open = this.leagues.id();
      if (!uid || !open) return;
      untracked(() =>
        this.teams.loadMine(uid).catch((err) => console.error('Could not load the logo', err)),
      );
    });
    effect(() => {
      const uid = this.auth.user()?.uid;
      const leagueId = this.leagues.id();
      const team = this.teams.myTeam();
      if (!uid || !leagueId || team === undefined) return;
      try {
        if (isTeamLogo(team?.logo)) {
          localStorage.setItem(KEY, JSON.stringify({ uid, leagueId, logo: team.logo }));
        } else {
          localStorage.removeItem(KEY);
        }
      } catch {
        // Storage can be blocked: the shirt is then shown until the team is read.
      }
    });
  }
}
