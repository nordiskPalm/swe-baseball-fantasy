import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../core/auth.service';
import { DEFAULT_LEAGUE_ID, DEFAULT_LEAGUE_NAME, MigrationPlan } from '../../../core/migration';
import { MigrationService } from '../../../core/migration.service';
import { randomJoinCode } from '../../../models/league';
import { StringKey, TranslatePipe } from '../../../i18n/strings';

/**
 * Platform admin, once: moves today's single-league data into "Pilot league"
 * (`leagues/default`). Preview first (reads only), then run. Safe to repeat.
 */
@Component({
  selector: 'app-migration',
  imports: [RouterLink, TranslatePipe],
  templateUrl: './migration.html',
  styleUrl: '../admin.scss',
})
export class Migration {
  private readonly auth = inject(AuthService);
  private readonly migration = inject(MigrationService);

  protected readonly leagueId = DEFAULT_LEAGUE_ID;
  protected readonly name = signal(DEFAULT_LEAGUE_NAME);
  protected readonly plan = signal<MigrationPlan | null>(null);
  protected readonly busy = signal(false);
  protected readonly done = signal<boolean | null>(null);
  protected readonly message = signal<{ key: StringKey; error: boolean } | null>(null);
  /** Kept between previews, so the code doesn't change under the admin. */
  private readonly code = randomJoinCode();

  constructor() {
    void this.migration.done(DEFAULT_LEAGUE_ID).then(
      (done) => this.done.set(done),
      () => this.done.set(false),
    );
  }

  protected joinCode(plan: MigrationPlan): string {
    return String(plan.first[0].data['joinCode']);
  }

  protected setName(name: string): void {
    this.name.set(name);
    this.plan.set(null);
  }

  protected preview(): Promise<void> {
    return this.run(async () => {
      const name = this.name().trim() || DEFAULT_LEAGUE_NAME;
      this.plan.set(await this.migration.preview(this.auth.user()!.uid, name, this.code));
    }, 'migration.error');
  }

  protected migrate(): Promise<void> {
    const plan = this.plan();
    if (!plan) return Promise.resolve();
    return this.run(async () => {
      await this.migration.run(plan);
      this.done.set(true);
      this.message.set({ key: 'migration.done', error: false });
    }, 'migration.error');
  }

  private async run(work: () => Promise<void>, errorKey: StringKey): Promise<void> {
    this.busy.set(true);
    this.message.set(null);
    try {
      await work();
    } catch (err) {
      console.error('Migration failed', err);
      this.message.set({ key: errorKey, error: true });
    } finally {
      this.busy.set(false);
    }
  }
}
