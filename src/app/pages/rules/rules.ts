import { NgTemplateOutlet } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { PointsService } from '../../core/points.service';
import { StringKey, TranslatePipe, t } from '../../i18n/strings';
import { BATTING_STATS, DEFAULT_SCORING, PITCHING_STATS, Scoring } from '../../models/scoring';
import { Message } from '../../shared/message/message';
import { PointsPipe } from '../../shared/points.pipe';

interface Section {
  title: StringKey;
  items: StringKey[];
}

/** The rules of the game, the point values and common questions. Open to everyone. */
@Component({
  selector: 'app-rules',
  imports: [NgTemplateOutlet, TranslatePipe, Message, PointsPipe],
  templateUrl: './rules.html',
  styleUrls: ['../../shared/points-table.scss', './rules.scss'],
})
export class Rules {
  private readonly points = inject(PointsService);

  protected readonly sections: Section[] = [
    { title: 'rules.how.title', items: ['rules.how'] },
    { title: 'rules.team.title', items: ['rules.team.size', 'rules.team.role', 'rules.team.one'] },
    {
      title: 'rules.draft.title',
      items: ['rules.draft.before', 'rules.draft.admin', 'rules.draft.lock'],
    },
    {
      title: 'rules.rounds.title',
      items: ['rules.rounds.what', 'rules.rounds.when', 'rules.rounds.table'],
    },
    {
      title: 'rules.transfers.title',
      items: [
        'rules.transfers.window',
        'rules.transfers.reserve',
        'rules.transfers.open',
        'rules.transfers.from',
      ],
    },
  ];

  protected readonly questions: { question: StringKey; answer: StringKey }[] = [
    { question: 'faq.code', answer: 'faq.code.answer' },
    { question: 'faq.league', answer: 'faq.league.answer' },
    { question: 'faq.noPoints', answer: 'faq.noPoints.answer' },
    { question: 'faq.when', answer: 'faq.when.answer' },
    { question: 'faq.games', answer: 'faq.games.answer' },
    { question: 'faq.both', answer: 'faq.both.answer' },
    { question: 'faq.name', answer: 'faq.name.answer' },
    { question: 'faq.moved', answer: 'faq.moved.answer' },
  ];

  /** What is saved about people. Keep it true: see docs/remove-a-person.md. */
  protected readonly privacy: StringKey[] = [
    'privacy.what',
    'privacy.who',
    'privacy.where',
    'privacy.remove',
  ];

  /** The saved point values; null = none saved yet, so the defaults are shown as preliminary. */
  protected readonly saved = signal<Scoring | null | undefined>(undefined);
  protected readonly error = signal(false);

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.error.set(false);
    try {
      this.saved.set(await this.points.loadScoring());
    } catch (err) {
      console.error(err);
      this.error.set(true);
    }
  }

  protected tables(
    saved: Scoring | null,
  ): { title: StringKey; rows: { label: StringKey; points: number }[] }[] {
    const { batting, pitching } = saved ?? DEFAULT_SCORING;
    return [
      {
        title: 'platform.scoring.batting',
        rows: BATTING_STATS.map((s) => ({
          label: `platform.scoring.batting.${s}` as const,
          points: batting[s],
        })),
      },
      {
        title: 'platform.scoring.pitching',
        rows: PITCHING_STATS.map((s) => ({
          label: `platform.scoring.pitching.${s}` as const,
          points: pitching[s],
        })),
      },
    ];
  }

  protected capText(games: number): string {
    return t('rules.points.cap', { games });
  }

  /** A text in parts, where every other part is bold: `a **b** c`. */
  protected parts(key: StringKey): string[] {
    return t(key).split('**');
  }

  /** Not a link: the address after # is the route. */
  protected jump(heading: HTMLElement): void {
    heading.scrollIntoView();
    heading.focus({ preventScroll: true });
  }
}
