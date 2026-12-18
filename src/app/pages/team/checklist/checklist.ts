import { Component, computed, input } from '@angular/core';
import { rolesComplete } from '../../../core/roster';
import { LongDatePipe, StringKey, TranslatePipe } from '../../../i18n/strings';
import { FantasyTeam } from '../../../models/fantasy-team';

interface Step {
  label: StringKey;
  help: StringKey;
  done: boolean;
}

/** On My team before the season: what is done, and what comes next. No reads of its own. */
@Component({
  selector: 'app-checklist',
  imports: [TranslatePipe, LongDatePipe],
  template: `
    <h2>{{ 'checklist.title' | t }}</h2>
    <ol>
      @for (s of steps(); track s.label; let i = $index) {
        @let state = s.done ? 'done' : i === next() ? 'next' : 'later';
        <li [class]="state" [attr.aria-current]="state === 'next' ? 'step' : null">
          <span class="mark" aria-hidden="true">
            @if (s.done) {
              <svg class="icon" viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
            } @else {
              {{ i + 1 }}
            }
          </span>
          <div>
            <strong>{{ s.label | t }}</strong>&ngsp;
            <span class="visually-hidden">{{ stateText[state] | t }}</span>
            @if (s.label === 'checklist.start') {
              <p>
                @if (openingDay(); as day) {
                  {{ day | longDate }}
                } @else {
                  {{ 'checklist.noDate' | t }}
                }
              </p>
            }
            @if (state === 'next') {
              <p>{{ s.help | t }}</p>
            }
          </div>
        </li>
      }
    </ol>
  `,
  styleUrl: './checklist.scss',
})
export class Checklist {
  readonly team = input.required<FantasyTeam>();
  /** null = not set. */
  readonly openingDay = input.required<number | null>();
  /** False when the admin has locked the rosters. */
  readonly rolesOpen = input.required<boolean>();

  protected readonly stateText = {
    done: 'checklist.done',
    next: 'checklist.next',
    later: 'checklist.later',
  } as const;

  protected readonly steps = computed((): Step[] => {
    const roster = this.team().rosterV1;
    return [
      { label: 'checklist.team', help: 'checklist.team', done: true },
      { label: 'checklist.draft', help: 'checklist.draftHelp', done: !!roster?.length },
      {
        label: 'checklist.roles',
        help: this.rolesOpen() ? 'checklist.rolesHelp' : 'checklist.rolesLocked',
        done: rolesComplete(roster),
      },
      { label: 'checklist.start', help: 'checklist.startHelp', done: false },
    ];
  });
  protected readonly next = computed(() => this.steps().findIndex((s) => !s.done));
}
