import { Component, HostListener, computed, inject, signal } from '@angular/core';
import { FantasyTeamService, TeamSaveError } from '../../../core/fantasy-team.service';
import { PlayerPoolService } from '../../../core/player-pool.service';
import { filterPlayers } from '../../../core/player-filter';
import {
  Drafts,
  SLOT_ROLES,
  Slots,
  TeamWithId,
  isChanged,
  ownedPlayers,
  rosterToSlots,
  slotsToRoster,
  validateRoster,
} from '../../../core/roster';
import { StringKey, TranslatePipe } from '../../../i18n/strings';

/** Most matches shown in the picker; the search narrows it down. */
const MAX_MATCHES = 30;

interface Cell {
  teamId: string;
  slot: number;
}

interface TeamState {
  team: TeamWithId;
  slots: Slots;
  changed: boolean;
  errors: StringKey[];
}

/**
 * Draft board: the admin enters every team's picks from the offline draft into `rosterV1`.
 * All rosters are shown side by side and unsaved picks are kept per team until "Save all".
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
  protected readonly drafts = signal<Drafts>({});
  protected readonly active = signal<Cell | null>(null);
  protected readonly loadError = signal(false);
  protected readonly search = signal('');
  protected readonly busy = signal(false);
  protected readonly message = signal<{ key: StringKey; count?: number; error: boolean } | null>(
    null,
  );

  protected readonly players = computed(
    () => new Map((this.poolService.pool()?.players ?? []).map((p) => [p.id, p])),
  );
  protected readonly clubNames = computed(
    () => new Map((this.poolService.pool()?.clubs ?? []).map((c) => [c.id, c.shortName])),
  );
  /** Every player on a roster, saved or not, with the team that has them. */
  protected readonly owned = computed(() => ownedPlayers(this.teams() ?? [], this.drafts()));

  protected readonly board = computed<TeamState[]>(() => {
    const teams = this.teams() ?? [];
    return teams.map((team) => {
      const slots = this.drafts()[team.id] ?? rosterToSlots(team.rosterV1);
      const others = ownedPlayers(teams, this.drafts(), team.id);
      return {
        team,
        slots,
        changed: isChanged(team, slots),
        errors: validateRoster(slots, this.players(), others),
      };
    });
  });
  protected readonly changed = computed(() => this.board().filter((s) => s.changed));
  /** Changed teams that can't be saved yet; any of them blocks "Save all". */
  protected readonly blocking = computed(() => this.changed().filter((s) => s.errors.length));

  protected readonly activeTeam = computed(
    () => this.teams()?.find((t) => t.id === this.active()?.teamId) ?? null,
  );
  protected readonly matches = computed(() =>
    filterPlayers(this.poolService.pool()?.players ?? [], {
      search: this.search(),
      clubId: '',
      position: '',
      showInactive: false,
    }).slice(0, MAX_MATCHES),
  );

  constructor() {
    void this.load();
  }

  @HostListener('window:beforeunload', ['$event'])
  protected warnUnsaved(event: BeforeUnloadEvent): void {
    if (this.changed().length) event.preventDefault();
  }

  protected async load(): Promise<void> {
    this.loadError.set(false);
    try {
      const [teams] = await Promise.all([this.teamService.loadAll(), this.poolService.load()]);
      this.teams.set(teams);
      this.drafts.set({});
    } catch (err) {
      console.error('Could not load the draft', err);
      this.loadError.set(true);
    }
  }

  protected isActive(teamId: string, slot: number): boolean {
    const a = this.active();
    return a?.teamId === teamId && a.slot === slot;
  }

  protected choose(teamId: string, slot: number): void {
    if (!this.editable()) return;
    this.active.set({ teamId, slot });
  }

  protected pick(playerId: string): void {
    const cell = this.active();
    if (!cell || this.owned().has(playerId)) return;
    const slots = this.setSlot(cell, playerId);
    const next = slots.indexOf(null);
    this.active.set(next >= 0 ? { teamId: cell.teamId, slot: next } : null);
    this.search.set('');
  }

  protected clear(teamId: string, slot: number): void {
    this.setSlot({ teamId, slot }, null);
    this.active.set({ teamId, slot });
  }

  protected undo(team: TeamWithId): void {
    this.drafts.update(({ [team.id]: _, ...rest }) => rest);
    if (this.active()?.teamId === team.id) this.active.set(null);
    this.message.set(null);
  }

  protected playerName(id: string): string {
    return this.players().get(id)?.name ?? id;
  }

  protected playerClub(id: string): string {
    const clubId = this.players().get(id)?.clubId ?? '';
    return this.clubNames().get(clubId) ?? clubId;
  }

  protected async saveAll(): Promise<void> {
    const changed = this.changed();
    if (!changed.length || this.blocking().length) return;
    const rosters = new Map(changed.map((s) => [s.team.id, slotsToRoster(s.slots)]));
    this.busy.set(true);
    this.message.set(null);
    try {
      await this.teamService.setRosters(rosters);
      this.teams.update((teams) =>
        (teams ?? []).map((t) => (rosters.has(t.id) ? { ...t, rosterV1: rosters.get(t.id)! } : t)),
      );
      this.drafts.set({});
      this.active.set(null);
      this.message.set({ key: 'admin.draft.saved', count: rosters.size, error: false });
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

  private setSlot(cell: Cell, playerId: string | null): Slots {
    const team = this.teams()?.find((t) => t.id === cell.teamId);
    const slots = [...(this.drafts()[cell.teamId] ?? rosterToSlots(team?.rosterV1 ?? null))];
    slots[cell.slot] = playerId;
    this.drafts.update((d) => ({ ...d, [cell.teamId]: slots }));
    this.message.set(null);
    return slots;
  }
}
