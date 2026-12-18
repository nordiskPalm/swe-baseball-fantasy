import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PlatformService } from '../../../core/platform.service';
import { TeamWithId } from '../../../core/roster';
import { StringKey, TranslatePipe, t } from '../../../i18n/strings';
import { League, normalizeUid } from '../../../models/league';
import { Message } from '../../../shared/message/message';

/** Platform admin: every league with its admins; add or remove admins, archive and restore. */
@Component({
  selector: 'app-platform-leagues',
  imports: [TranslatePipe, Message, RouterLink],
  templateUrl: './platform-leagues.html',
  styleUrls: ['../../../shared/admin-card.scss', './platform-leagues.scss'],
})
export class PlatformLeagues {
  private readonly platform = inject(PlatformService);

  /** null = not loaded. */
  protected readonly leagues = signal<League[] | null>(null);
  /** League id → its teams, loaded when the league is opened in the list. */
  protected readonly teams = signal<Record<string, TeamWithId[]>>({});
  protected readonly busy = signal(false);
  protected readonly message = signal<{ key: StringKey; error: boolean } | null>(null);

  constructor() {
    void this.load();
  }

  protected load(): Promise<void> {
    return this.run(
      async () => this.leagues.set(await this.platform.loadLeagues()),
      'platform.leagues.loadError',
    );
  }

  protected async toggled(event: Event, league: League): Promise<void> {
    if (!(event.target as HTMLDetailsElement).open || this.teams()[league.id]) return;
    await this.run(async () => {
      const teams = await this.platform.loadTeams(league.id);
      this.teams.update((all) => ({ ...all, [league.id]: teams }));
    }, 'platform.leagues.teamsError');
  }

  /** The admin's team in the league, to show a name instead of an ID. */
  protected teamOf(league: League, uid: string): TeamWithId | undefined {
    return this.teams()[league.id]?.find((team) => team.id === uid);
  }

  /** Teams whose owner is not an admin yet. */
  protected candidates(league: League): TeamWithId[] {
    return (this.teams()[league.id] ?? []).filter((team) => !league.adminUids.includes(team.id));
  }

  /** The ID to add, or '' if it can't be one or is already an admin. */
  protected uidToAdd(league: League, text: string): string {
    const uid = normalizeUid(text);
    return league.adminUids.includes(uid) ? '' : uid;
  }

  protected async add(event: Event, league: League, input: HTMLInputElement | HTMLSelectElement) {
    event.preventDefault();
    const uid = this.uidToAdd(league, input.value);
    if (!uid) return;
    await this.run(async () => {
      const team = this.teamOf(league, uid);
      const known = !!team || (await this.platform.isKnownUser(uid));
      const question = t(known ? 'platform.leagues.confirmAdd' : 'platform.leagues.confirmUnknown');
      if (!confirm(`${team?.name ?? uid}: ${question}`)) return;
      await this.platform.addAdmin(league, uid);
      input.value = '';
      this.saved(league.id, { adminUids: [...league.adminUids, uid] });
    }, 'platform.leagues.saveError');
  }

  protected async remove(league: League, uid: string): Promise<void> {
    const name = this.teamOf(league, uid)?.name ?? uid;
    if (!confirm(`${name}: ${t('platform.leagues.confirmRemove')}`)) return;
    await this.run(async () => {
      await this.platform.removeAdmin(league, uid);
      this.saved(league.id, { adminUids: league.adminUids.filter((id) => id !== uid) });
    }, 'platform.leagues.saveError');
  }

  protected async setArchived(league: League, archived: boolean): Promise<void> {
    const question = t(
      archived ? 'platform.leagues.confirmArchive' : 'platform.leagues.confirmRestore',
    );
    if (!confirm(`${league.name}: ${question}`)) return;
    await this.run(async () => {
      await this.platform.setArchived(league, archived);
      this.saved(league.id, { archived });
    }, 'platform.leagues.saveError');
  }

  private saved(id: string, patch: Partial<League>): void {
    this.leagues.update((list) => list?.map((l) => (l.id === id ? { ...l, ...patch } : l)) ?? null);
    this.message.set({ key: 'platform.leagues.saved', error: false });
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
