import { Component, computed, inject, signal } from '@angular/core';
import { PlatformService } from '../../../core/platform.service';
import {
  ScoringForm,
  fillDefaults,
  parseGamesCap,
  parsePoints,
  parseScoringForm,
  toScoringForm,
} from '../../../core/scoring';
import { StringKey, TranslatePipe } from '../../../i18n/strings';
import { BATTING_STATS, DEFAULT_SCORING, PITCHING_STATS } from '../../../models/scoring';
import { Message } from '../../../shared/message/message';

type Group = 'batting' | 'pitching';

/** Platform admin: the points per stat, shared by all leagues. */
@Component({
  selector: 'app-platform-scoring',
  imports: [TranslatePipe, Message],
  templateUrl: './platform-scoring.html',
  styleUrls: ['../../../shared/admin-card.scss', './platform-scoring.scss'],
})
export class PlatformScoring {
  private readonly platform = inject(PlatformService);

  protected readonly groups: {
    key: Group;
    title: StringKey;
    stats: { key: string; label: StringKey; suggested: number }[];
  }[] = [
    {
      key: 'batting',
      title: 'platform.scoring.batting',
      stats: BATTING_STATS.map((s) => ({
        key: s,
        label: `platform.scoring.batting.${s}`,
        suggested: DEFAULT_SCORING.batting[s],
      })),
    },
    {
      key: 'pitching',
      title: 'platform.scoring.pitching',
      stats: PITCHING_STATS.map((s) => ({
        key: s,
        label: `platform.scoring.pitching.${s}`,
        suggested: DEFAULT_SCORING.pitching[s],
      })),
    },
  ];

  /** null = not loaded. */
  protected readonly form = signal<ScoringForm | null>(null);
  protected readonly busy = signal(false);
  protected readonly message = signal<{ key: StringKey; error: boolean } | null>(null);
  /** The values to save; null while the form is incomplete. */
  protected readonly parsed = computed(() => {
    const form = this.form();
    return form && parseScoringForm(form);
  });

  constructor() {
    void this.load();
  }

  protected load(): Promise<void> {
    return this.run(
      async () => this.form.set(toScoringForm(await this.platform.loadScoring())),
      'platform.scoring.loadError',
    );
  }

  protected setPoints(group: Group, stat: string, text: string): void {
    this.form.update((f) => f && { ...f, [group]: { ...f[group], [stat]: text } });
  }

  protected setCap(gamesCapPerRound: string): void {
    this.form.update((f) => f && { ...f, gamesCapPerRound });
  }

  /** Fills in the form only; nothing is saved until Save. */
  protected useDefaults(): void {
    this.form.update((f) => f && fillDefaults(f));
    this.message.set(null);
  }

  /** Empty fields are only missing, not wrong. */
  protected pointsInvalid(text: string): boolean {
    return text.trim() !== '' && parsePoints(text) === null;
  }

  protected capInvalid(text: string): boolean {
    return parseGamesCap(text) === undefined;
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    const scoring = this.parsed();
    if (!scoring) return;
    await this.run(async () => {
      await this.platform.saveScoring(scoring);
      this.message.set({ key: 'platform.scoring.saved', error: false });
    }, 'platform.scoring.saveError');
  }

  protected value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  private async run(work: () => Promise<void>, errorKey: StringKey): Promise<void> {
    this.busy.set(true);
    this.message.set(null);
    try {
      await work();
    } catch (err) {
      console.error(err);
      this.message.set({ key: errorKey, error: true });
    } finally {
      this.busy.set(false);
    }
  }
}
