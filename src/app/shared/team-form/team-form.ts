import { Component, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { AuthService } from '../../core/auth.service';
import { FantasyTeamService } from '../../core/fantasy-team.service';
import { TEAM_NAME_MAX, TEAM_SLOGAN_MAX, normalizeTeamInfo } from '../../core/fantasy-team';
import { TeamInfo } from '../../models/fantasy-team';
import { StringKey, TranslatePipe } from '../../i18n/strings';

/**
 * Team name, short name (checked for availability in the league when leaving the field)
 * and slogan. Used to join a league and to edit a team; the page does the saving.
 */
@Component({
  selector: 'app-team-form',
  imports: [ReactiveFormsModule, TranslatePipe],
  templateUrl: './team-form.html',
  styleUrl: './team-form.scss',
})
export class TeamForm {
  private readonly auth = inject(AuthService);
  private readonly teams = inject(FantasyTeamService);

  /** The league the short name must be unique in. */
  readonly leagueId = input.required<string>();
  /** The saved values, when editing. */
  readonly initial = input<TeamInfo | null>(null);
  readonly submitKey = input.required<StringKey>();
  readonly cancellable = input(false);
  readonly busy = input(false);
  readonly error = input<StringKey | null>(null);
  readonly save = output<TeamInfo>();
  readonly cancelled = output<void>();

  protected readonly nameMax = TEAM_NAME_MAX;
  protected readonly sloganMax = TEAM_SLOGAN_MAX;
  protected readonly codeTaken = signal(false);

  protected readonly form = inject(FormBuilder).nonNullable.group({
    name: [''],
    shortName: [''],
    slogan: [''],
  });

  constructor() {
    effect(() => {
      const t = this.initial();
      untracked(() => {
        if (t) this.form.setValue({ name: t.name, shortName: t.shortName, slogan: t.slogan });
        this.codeTaken.set(false);
      });
    });
    effect(() => {
      if (this.error() === 'team.error.codeTaken') untracked(() => this.codeTaken.set(true));
    });
  }

  /** Uppercases the short name while typing. */
  protected upperShortName(): void {
    const c = this.form.controls.shortName;
    const upper = c.value.toLocaleUpperCase('sv');
    if (upper !== c.value) c.setValue(upper, { emitEvent: false });
    this.codeTaken.set(false);
  }

  /** Checks availability when leaving the field, so the user knows before saving. */
  protected async checkShortName(): Promise<void> {
    const { shortName } = normalizeTeamInfo(this.form.getRawValue());
    const uid = this.auth.user()?.uid;
    if (!uid || shortName.length !== 3 || shortName === this.initial()?.shortName) return;
    try {
      this.codeTaken.set(await this.teams.isCodeTaken(shortName, uid, this.leagueId()));
    } catch {
      // Not critical: saving checks again.
    }
  }

  protected submit(): void {
    this.codeTaken.set(false);
    this.save.emit(this.form.getRawValue());
  }
}
