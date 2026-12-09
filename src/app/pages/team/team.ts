import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { AuthService } from '../../core/auth.service';
import { FantasyTeamService, TeamSaveError } from '../../core/fantasy-team.service';
import { TEAM_NAME_MAX, TEAM_SLOGAN_MAX, normalizeTeamInfo } from '../../core/fantasy-team';
import { StringKey, TranslatePipe } from '../../i18n/strings';
import { Roster } from './roster/roster';
import { TeamTransfers } from './transfers/transfers';

@Component({
  selector: 'app-team',
  imports: [ReactiveFormsModule, TranslatePipe, DatePipe, Roster, TeamTransfers],
  templateUrl: './team.html',
  styleUrl: './team.scss',
})
export class Team {
  private readonly auth = inject(AuthService);
  protected readonly teams = inject(FantasyTeamService);

  protected readonly nameMax = TEAM_NAME_MAX;
  protected readonly sloganMax = TEAM_SLOGAN_MAX;

  protected readonly team = this.teams.myTeam;
  protected readonly loadError = signal(false);
  protected readonly editing = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<StringKey | null>(null);
  protected readonly saved = signal(false);
  protected readonly codeTaken = signal(false);

  /** The form shows when there is no team yet, or while editing. */
  protected readonly showForm = computed(() => this.team() === null || this.editing());

  protected readonly form = inject(FormBuilder).nonNullable.group({
    name: [''],
    shortName: [''],
    slogan: [''],
  });

  constructor() {
    void this.load();
  }

  protected get uid(): string {
    return this.auth.user()!.uid; // authGuard guarantees a user.
  }

  protected async load(): Promise<void> {
    this.loadError.set(false);
    try {
      await this.teams.loadMine(this.uid, true);
    } catch (err) {
      console.error('Could not load the team', err);
      this.loadError.set(true);
    }
  }

  protected startEdit(): void {
    const t = this.team();
    if (!t) return;
    this.form.setValue({ name: t.name, shortName: t.shortName, slogan: t.slogan });
    this.reset();
    this.editing.set(true);
  }

  protected cancelEdit(): void {
    this.editing.set(false);
    this.reset();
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
    if (shortName.length !== 3 || shortName === this.team()?.shortName) return;
    try {
      this.codeTaken.set(await this.teams.isCodeTaken(shortName, this.uid));
    } catch {
      // Not critical: saving checks again.
    }
  }

  protected async submit(): Promise<void> {
    this.reset();
    this.busy.set(true);
    try {
      const input = this.form.getRawValue();
      if (this.team()) {
        await this.teams.update(this.uid, input);
      } else {
        await this.teams.create(this.uid, input);
      }
      this.editing.set(false);
      this.saved.set(true);
    } catch (err) {
      const key = err instanceof TeamSaveError ? err.key : 'team.error.generic';
      this.error.set(key);
      this.codeTaken.set(key === 'team.error.codeTaken');
    } finally {
      this.busy.set(false);
    }
  }

  private reset(): void {
    this.error.set(null);
    this.saved.set(false);
    this.codeTaken.set(false);
  }
}
