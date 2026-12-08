import { Component, computed, inject, signal } from '@angular/core';
import { FantasyTeamService, TeamSaveError } from '../../../core/fantasy-team.service';
import { PlayerPoolService } from '../../../core/player-pool.service';
import { filterPlayers } from '../../../core/player-filter';
import {
  SLOT_ROLES,
  Slots,
  TeamWithId,
  emptySlots,
  ownedPlayers,
  rosterToSlots,
  slotsToRoster,
  validateRoster,
} from '../../../core/roster';
import { StringKey, TranslatePipe } from '../../../i18n/strings';

/** Most matches shown in the picker; the search narrows it down. */
const MAX_MATCHES = 30;

/**
 * Admin enters each team's picks from the offline draft into `rosterV1`.
 * Reads the player pool doc (1 read) and every team (a few reads).
 */
@Component({
  selector: 'app-draft',
  imports: [TranslatePipe],
  templateUrl: './draft.html',
  styleUrl: './draft.scss',
})
export class Draft {
  private readonly teamService = inject(FantasyTeamService);
  private readonly poolService = inject(PlayerPoolService);

  protected readonly roles = SLOT_ROLES;
  protected readonly editable = this.teamService.editable;

  protected readonly teams = signal<TeamWithId[] | null>(null);
  protected readonly loadError = signal(false);
  protected readonly selectedId = signal<string | null>(null);
  protected readonly slots = signal<Slots>(emptySlots());
  /** The slot the next picked player goes into. */
  protected readonly activeSlot = signal(0);
  protected readonly search = signal('');
  protected readonly busy = signal(false);
  protected readonly message = signal<{ key: StringKey; error: boolean } | null>(null);

  protected readonly selected = computed(
    () => this.teams()?.find((t) => t.id === this.selectedId()) ?? null,
  );
  protected readonly players = computed(
    () => new Map((this.poolService.pool()?.players ?? []).map((p) => [p.id, p])),
  );
  protected readonly clubNames = computed(
    () => new Map((this.poolService.pool()?.clubs ?? []).map((c) => [c.id, c.shortName])),
  );
  /** Players on other teams, with the owner's short name. */
  protected readonly owned = computed(() => ownedPlayers(this.teams() ?? [], this.selectedId() ?? ''));
  protected readonly errors = computed(() =>
    validateRoster(this.slots(), this.players(), this.owned()),
  );
  protected readonly matches = computed(() =>
    filterPlayers(this.poolService.pool()?.players ?? [], {
      search: this.search(),
      clubId: '',
      position: '',
      showInactive: false,
    }).slice(0, MAX_MATCHES),
  );
  protected readonly dirty = computed(() => {
    const team = this.selected();
    return !!team && rosterToSlots(team.rosterV1).join() !== this.slots().join();
  });

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.loadError.set(false);
    try {
      const [teams] = await Promise.all([this.teamService.loadAll(), this.poolService.load()]);
      this.teams.set(teams);
    } catch (err) {
      console.error('Could not load the draft', err);
      this.loadError.set(true);
    }
  }

  protected select(team: TeamWithId): void {
    this.selectedId.set(team.id);
    this.slots.set(rosterToSlots(team.rosterV1));
    this.activeSlot.set(this.firstEmpty(this.slots()));
    this.search.set('');
    this.message.set(null);
  }

  protected picks(team: TeamWithId): number {
    return team.rosterV1?.length ?? 0;
  }

  protected pick(playerId: string): void {
    const slots = [...this.slots()];
    slots[this.activeSlot()] = playerId;
    this.slots.set(slots);
    this.activeSlot.set(this.firstEmpty(slots));
    this.search.set('');
    this.message.set(null);
  }

  protected clear(index: number): void {
    const slots = [...this.slots()];
    slots[index] = null;
    this.slots.set(slots);
    this.activeSlot.set(index);
    this.message.set(null);
  }

  /** Why a player can't be picked, or null if they can. */
  protected blocked(playerId: string): string | null {
    if (this.slots().includes(playerId)) return this.selected()?.shortName ?? '';
    return this.owned().get(playerId) ?? null;
  }

  protected playerName(id: string): string {
    const p = this.players().get(id);
    return p ? `${p.name} (${this.clubNames().get(p.clubId) ?? p.clubId})` : id;
  }

  protected async save(): Promise<void> {
    const team = this.selected();
    if (!team || this.errors().length) return;
    const roster = slotsToRoster(this.slots());
    this.busy.set(true);
    this.message.set(null);
    try {
      await this.teamService.setRosterV1(team.id, roster);
      this.teams.update((teams) =>
        (teams ?? []).map((t) => (t.id === team.id ? { ...t, rosterV1: roster } : t)),
      );
      this.message.set({ key: 'admin.draft.saved', error: false });
    } catch (err) {
      this.message.set({
        key: err instanceof TeamSaveError ? err.key : 'admin.draft.error.saveFailed',
        error: true,
      });
    } finally {
      this.busy.set(false);
    }
  }

  protected value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  private firstEmpty(slots: Slots): number {
    const i = slots.indexOf(null);
    return i >= 0 ? i : this.activeSlot();
  }
}
