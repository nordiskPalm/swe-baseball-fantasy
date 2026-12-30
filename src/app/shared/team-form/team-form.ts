import {
  Component,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { AuthService } from '../../core/auth.service';
import { FantasyTeamService } from '../../core/fantasy-team.service';
import {
  TEAM_NAME_MAX,
  TEAM_SLOGAN_MAX,
  normalizeTeamInfo,
  validateTeamInfo,
} from '../../core/fantasy-team';
import { LOGO_IDS, LogoChoice, NO_LOGO, isTeamLogo } from '../../core/team-logo';
import { TeamInfo } from '../../models/fantasy-team';
import { StringKey, TranslatePipe, t } from '../../i18n/strings';
import { LogoPicker } from '../logo-picker/logo-picker';

/**
 * Team name, short name (checked for availability in the league when leaving the field),
 * slogan and logo (taken ones can't be chosen). Used to join a league and to edit a team; the
 * page does the saving.
 */
@Component({
  selector: 'app-team-form',
  imports: [ReactiveFormsModule, TranslatePipe, LogoPicker],
  templateUrl: './team-form.html',
  styleUrl: './team-form.scss',
})
export class TeamForm {
  private readonly auth = inject(AuthService);
  private readonly teams = inject(FantasyTeamService);
  private readonly injector = inject(Injector);
  private readonly picker = viewChild.required(LogoPicker);

  /** The league the short name and the logo must be unique in. */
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
  protected readonly logo = signal<LogoChoice>(NO_LOGO);
  /** The logos other teams have. */
  protected readonly taken = signal<ReadonlySet<string>>(new Set());
  protected readonly logoError = signal<string | null>(null);
  /** At the button; a problem with the logo is shown at the logos instead. */
  protected readonly formError = computed(() =>
    this.error() === 'team.error.logoTaken' ? null : this.error(),
  );

  protected readonly form = inject(FormBuilder).nonNullable.group({
    name: [''],
    shortName: [''],
    slogan: [''],
  });

  constructor() {
    effect(() => {
      const team = this.initial();
      untracked(() => {
        if (team) {
          const { name, shortName, slogan, logo } = team;
          this.form.setValue({ name, shortName, slogan });
          this.logo.set(isTeamLogo(logo) ? logo : NO_LOGO);
        }
        this.codeTaken.set(false);
      });
    });
    effect(() => {
      if (this.error() === 'team.error.codeTaken') untracked(() => this.codeTaken.set(true));
      if (this.error() === 'team.error.logoTaken') untracked(() => this.loseLogo());
    });
    effect(() => {
      const leagueId = this.leagueId();
      untracked(() => void this.loadTaken(leagueId));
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
    const { id, ...colours } = this.logo();
    const info: TeamInfo = { ...this.form.getRawValue(), logo: id && { id, ...colours } };
    const [first] = validateTeamInfo(normalizeTeamInfo(info));
    if (first === 'team.error.logoRequired') {
      this.logoError.set(t(first));
      this.picker().focusLogos();
      return;
    }
    this.save.emit(info);
  }

  /** Someone else took the logo first: it is marked, and another one must be chosen. */
  private loseLogo(): void {
    const { id } = this.logo();
    if (!id) return;
    this.taken.update((all) => new Set(all).add(id));
    this.logo.update((c) => ({ ...c, id: null }));
    this.logoError.set(t('logo.justTaken', { logo: t(`logo.${id}`) }));
    afterNextRender(() => this.picker().focusLogos(), { injector: this.injector });
    void this.loadTaken(this.leagueId()); // Others may have gone too.
  }

  private async loadTaken(leagueId: string): Promise<void> {
    const uid = this.auth.user()?.uid;
    if (!uid) return;
    try {
      const taken = await this.teams.loadTakenLogos(leagueId, uid);
      if (leagueId !== this.leagueId()) return;
      this.taken.set(taken);
      if (taken.size >= LOGO_IDS.length) this.logoError.set(t('logo.allTaken'));
    } catch (err) {
      console.error('Could not load the taken logos', err); // Saving checks again.
    }
  }
}
