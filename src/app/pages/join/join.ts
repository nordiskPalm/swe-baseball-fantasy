import { Component, effect, inject, input, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { FantasyTeamService, TeamSaveError } from '../../core/fantasy-team.service';
import { LeagueService } from '../../core/league.service';
import { LeagueCode, normalizeJoinCode } from '../../models/league';
import { TeamInfo } from '../../models/fantasy-team';
import { StringKey, TranslatePipe } from '../../i18n/strings';
import { TeamForm } from '../../shared/team-form/team-form';
import { Message } from '../../shared/message/message';

/** A league found by its code; `member` = the user already has a team there. */
interface Found extends LeagueCode {
  code: string;
  member: boolean;
}

/** Join a league with its code, by creating your team in it. */
@Component({
  selector: 'app-join',
  imports: [RouterLink, TranslatePipe, Message, TeamForm],
  templateUrl: './join.html',
  styleUrls: ['../../shared/narrow-form.scss', './join.scss'],
})
export class Join {
  private readonly auth = inject(AuthService);
  private readonly teams = inject(FantasyTeamService);
  private readonly leagues = inject(LeagueService);
  private readonly router = inject(Router);

  /** From `join/:code` (a shared link), bound by `withComponentInputBinding()`. */
  readonly code = input<string>();

  protected readonly codeText = signal('');
  protected readonly found = signal<Found | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal<StringKey | null>(null);

  constructor() {
    effect(() => {
      const code = this.code();
      untracked(() => {
        if (code) {
          this.codeText.set(code);
          void this.find();
        }
      });
    });
  }

  protected setCode(text: string): void {
    this.codeText.set(text);
    this.found.set(null);
    this.error.set(null);
  }

  protected async find(event?: Event): Promise<void> {
    event?.preventDefault();
    const code = normalizeJoinCode(this.codeText());
    this.found.set(null);
    this.error.set(null);
    if (!code) {
      this.error.set('join.error.format');
      return;
    }
    this.busy.set(true);
    try {
      const league = await this.leagues.lookupCode(code);
      if (!league) {
        this.error.set('join.error.notFound');
        return;
      }
      const member = await this.teams.hasTeam(league.leagueId, this.uid);
      this.found.set({ ...league, code, member });
    } catch (err) {
      console.error('Looking up the join code failed', err);
      this.error.set('join.error.generic');
    } finally {
      this.busy.set(false);
    }
  }

  protected async join(info: TeamInfo): Promise<void> {
    const league = this.found();
    if (!league) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.teams.join(league.leagueId, league.code, this.uid, info);
      this.leagues.addMine({ id: league.leagueId, name: league.name });
      await this.router.navigate(['/l', league.leagueId, 'team']);
    } catch (err) {
      this.error.set(err instanceof TeamSaveError ? err.key : 'join.error.generic');
    } finally {
      this.busy.set(false);
    }
  }

  private get uid(): string {
    return this.auth.user()!.uid; // authGuard guarantees a user.
  }
}
