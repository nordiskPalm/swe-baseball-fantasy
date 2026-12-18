import { DatePipe } from '@angular/common';
import { Component, inject } from '@angular/core';
import { ActionLog } from '../../core/action-log';
import { TranslatePipe } from '../../i18n/strings';
import { Message } from '../message/message';

/** The results of central actions and publishing, newest first. */
@Component({
  selector: 'app-action-log',
  imports: [TranslatePipe, DatePipe, Message],
  template: `
    <section class="card">
      <h2>{{ 'platform.actions.log' | t }}</h2>
      <p class="muted">{{ 'platform.actions.logHelp' | t }}</p>
      <ul aria-live="polite">
        @for (e of log(); track e) {
          <li [class.error]="e.error">
            {{ e.at | date: 'HH:mm:ss' }}
            <strong>{{ e.action | t }}</strong>
            @if (e.target) {
              ({{ e.target }})
            }
            @if (e.note) {
              · {{ e.note | t }}
            }
            @for (c of e.counts; track c.label) {
              · {{ c.value }} {{ c.label | t }}
            }
          </li>
        } @empty {
          <li><app-message kind="empty" text="platform.actions.logEmpty" /></li>
        }
      </ul>
    </section>
  `,
  styleUrl: '../admin-card.scss',
  styles: `
    ul {
      margin: 0;
      padding: 0;
      list-style: none;
    }
  `,
})
export class ActionLogCard {
  protected readonly log = inject(ActionLog).entries;
}
