import { DecimalPipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { environment } from '../../../../environments/environment';
import { ActionLog, ActionLogEntry } from '../../../core/action-log';
import { PlatformService } from '../../../core/platform.service';
import { PlayerPoolService } from '../../../core/player-pool.service';
import { FREE_QUOTA, Usage, UsageKind } from '../../../core/usage';
import { StringKey, TranslatePipe, t } from '../../../i18n/strings';
import { League } from '../../../models/league';
import { ActionLogCard } from '../../../shared/action-log/action-log';
import { Message } from '../../../shared/message/message';

type Result = Pick<ActionLogEntry, 'note' | 'counts'> & { error?: boolean };

interface Action {
  title: StringKey;
  help: StringKey;
  run: (leagueId: string) => Promise<Result>;
}

/** Platform admin: repairs of shared data and leagues, with a result log, and quota hints. */
@Component({
  selector: 'app-platform-actions',
  imports: [TranslatePipe, Message, DecimalPipe, ActionLogCard],
  templateUrl: './platform-actions.html',
  styleUrls: ['../../../shared/admin-card.scss', './platform-actions.scss'],
})
export class PlatformActions {
  private readonly platform = inject(PlatformService);
  private readonly pool = inject(PlayerPoolService);
  private readonly actionLog = inject(ActionLog);
  protected readonly usage = inject(Usage).counts;

  protected readonly quota = FREE_QUOTA;
  protected readonly usageKinds: { key: UsageKind; label: StringKey }[] = [
    { key: 'reads', label: 'platform.usage.reads' },
    { key: 'writes', label: 'platform.usage.writes' },
    { key: 'deletes', label: 'platform.usage.deletes' },
  ];
  protected readonly consoleUrl = `https://console.firebase.google.com/project/${environment.firebase.projectId}/usage`;

  protected readonly sharedActions: Action[] = [
    {
      title: 'platform.actions.pool',
      help: 'platform.actions.poolHelp',
      run: async () => {
        const pool = await this.pool.rebuild();
        return {
          note: null,
          counts: [
            { label: 'platform.actions.count.clubs', value: pool.clubs.length },
            { label: 'platform.actions.count.players', value: pool.players.length },
          ],
        };
      },
    },
  ];
  protected readonly leagueActions: Action[] = [
    {
      title: 'platform.actions.ownership',
      help: 'platform.actions.ownershipHelp',
      run: async (leagueId) => {
        const result = await this.platform.syncOwnership(leagueId);
        if (!result) return { note: 'platform.actions.windowOpen', counts: [], error: true };
        return {
          note: result.set + result.removed ? null : 'platform.actions.noChange',
          counts: [
            { label: 'platform.actions.count.set', value: result.set },
            { label: 'platform.actions.count.removed', value: result.removed },
          ],
        };
      },
    },
    {
      title: 'platform.actions.teamCount',
      help: 'platform.actions.teamCountHelp',
      run: async (leagueId) => {
        const { before, after } = await this.platform.repairTeamCount(leagueId);
        return {
          note: before === after ? 'platform.actions.noChange' : null,
          counts: [
            { label: 'platform.actions.count.before', value: before },
            { label: 'platform.actions.count.after', value: after },
          ],
        };
      },
    },
  ];

  /** null = not loaded. */
  protected readonly leagues = signal<League[] | null>(null);
  protected readonly leagueId = signal('');
  protected readonly busy = signal(false);
  protected readonly loadError = signal(false);

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.loadError.set(false);
    try {
      this.leagues.set(await this.platform.loadLeagues());
    } catch (err) {
      console.error('Could not load the leagues', err);
      this.loadError.set(true);
    }
  }

  protected async run(action: Action, leagueId = ''): Promise<void> {
    const target = this.leagues()?.find((l) => l.id === leagueId)?.name ?? null;
    const name = t(action.title) + (target ? ` (${target})` : '');
    if (!confirm(`${name}: ${t('platform.actions.confirm')}`)) return;
    this.busy.set(true);
    try {
      const { note, counts, error = false } = await action.run(leagueId);
      this.actionLog.add({ action: action.title, target, error, note, counts });
    } catch (err) {
      console.error('The action failed', err);
      this.actionLog.add({
        action: action.title,
        target,
        error: true,
        note: 'platform.actions.failed',
        counts: [],
      });
    } finally {
      this.busy.set(false);
    }
  }
}
